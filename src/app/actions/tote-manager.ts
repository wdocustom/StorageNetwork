"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Tote manager — the rental business's own totes, each with a platform-wide
// unique code and QR label (migration 173, src/lib/tote-codes.ts). A $25/mo
// add-on on top of the plan.
// ═══════════════════════════════════════════════════════════════════════════

import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { codeFromScan, encodeToteSerial, formatToteCode } from "@/lib/tote-codes";
import { TOTES_ADDON_PRICE_CENTS, toteManagerOn } from "@/lib/tote-business";
import { cancelDamageCharge, damageCandidate, recordDamage, type DamageCandidate } from "@/lib/server/tote-damage";
import { bookingPhotos, compareCheckIn, photosById, saveTotePhoto, type TotePhoto } from "@/lib/server/tote-photos";

const db = () => getServiceClient();
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface ManagedTote {
  id: string;
  code: string;
  label: string | null;
  notes: string | null;
  status: "available" | "out" | "retired";
  booking_id: string | null;
  /** Who has it, from its booking */
  booking_customer: string | null;
  /** A customer is inventorying it for their move */
  in_move: boolean;
  created_at: string;
  /** Retired as damaged: the charge to the last customer, if any */
  damage?: ToteDamage | null;
  /** Checked in looking damaged (AI compared the photos): for the owner to review */
  flag?: { photoId: string; note: string | null } | null;
}

export interface ToteDamage {
  id: string;
  status: "scheduled" | "charged" | "not_charged" | "cancelled" | "failed";
  amount_cents: number;
  charge_after: string | null;
  customer_name: string | null;
  failure_reason: string | null;
}

const MAX_ADD = 200;
const MAX_TOTES = 5000;

type AddonBusiness = { id: string; totes_addon_status: string; network_id: string | null; stripe_customer_id: string | null; contact_email: string | null; intro_ends_at: string | null };
async function myBusiness(): Promise<AddonBusiness | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, totes_addon_status, network_id, stripe_customer_id, contact_email, intro_ends_at")
    .eq("owner_id", user.id)
    .maybeSingle();
  return (data as AddonBusiness) ?? null;
}

async function requireAddon(): Promise<{ id: string } | string> {
  const biz = await myBusiness();
  if (!biz) return "Sign in to your rental business account.";
  if (!toteManagerOn(biz)) return "Turn on the tote manager to manage totes.";
  return { id: biz.id };
}

async function limited(action: string): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: 60, window: "10 m", identify: "user-or-ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

export async function listMyTotes(): Promise<{ addonActive: boolean; totes: ManagedTote[] }> {
  const biz = await myBusiness();
  if (!biz) return { addonActive: false, totes: [] };
  const { data } = await db()
    .from("totes")
    .select("id, code, label, notes, status, booking_id, created_at, tote_business_bookings!totes_booking_id_fkey ( customer_name ), tote_move_totes ( released_at ), tote_damage_charges ( id, status, amount_cents, charge_after, customer_name, failure_reason )")
    .eq("business_id", biz.id)
    .order("created_at", { ascending: true })
    .order("serial", { ascending: true })
    .limit(MAX_TOTES);
  // Check-ins that looked damaged, not yet reviewed
  const { data: flagged } = await db()
    .from("tote_photos")
    .select("id, tote_id, ai_note")
    .eq("business_id", biz.id)
    .eq("ai_status", "damage")
    .is("cleared_at", null)
    .order("created_at", { ascending: false })
    .limit(500);
  const flags = new Map<string, { photoId: string; note: string | null }>();
  for (const f of flagged ?? []) if (!flags.has(f.tote_id as string)) flags.set(f.tote_id as string, { photoId: f.id as string, note: (f.ai_note as string | null) ?? null });
  const totes = (data ?? []).map((t) => ({
    id: t.id as string,
    code: t.code as string,
    label: (t.label as string | null) ?? null,
    notes: (t.notes as string | null) ?? null,
    status: t.status as ManagedTote["status"],
    booking_id: (t.booking_id as string | null) ?? null,
    booking_customer: (t.tote_business_bookings as unknown as { customer_name: string } | null)?.customer_name ?? null,
    in_move: ((t.tote_move_totes as unknown as { released_at: string | null }[] | null) ?? []).some((m) => !m.released_at),
    created_at: t.created_at as string,
    damage: oneOf(t.tote_damage_charges as unknown as ToteDamage | ToteDamage[] | null),
    flag: flags.get(t.id as string) ?? null,
  }));
  return { addonActive: toteManagerOn(biz), totes };
}

/** A to-one embed comes back as an object or a one-row array. */
const oneOf = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** Allocate serials from the platform-wide sequence and encode them. */
async function allocateCodes(n: number): Promise<{ serial: number; code: string }[]> {
  const { data, error } = await db().rpc("allocate_tote_serials", { n });
  if (error || !Array.isArray(data) || data.length !== n) throw new Error(error?.message ?? "serial allocation failed");
  return (data as (number | string | { allocate_tote_serials: number })[]).map((row) => {
    const serial = Number(typeof row === "object" ? row.allocate_tote_serials : row);
    return { serial, code: encodeToteSerial(serial) };
  });
}

/** Add `count` new totes; each gets its own platform-unique code. */
export async function addTotes(input: { count: number; label?: string }): Promise<Result<{ added: number; /** Shared by the totes added together, to print just their labels */ batch: string }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const rl = await limited("tote-manager-add");
  if (rl) return { ok: false, error: rl };
  const count = Math.round(Number(input.count));
  if (!(count >= 1 && count <= MAX_ADD)) return { ok: false, error: `Add 1–${MAX_ADD} totes at a time.` };
  const { count: existing } = await db().from("totes").select("id", { count: "exact", head: true }).eq("business_id", biz.id);
  if ((existing ?? 0) + count > MAX_TOTES) return { ok: false, error: `Up to ${MAX_TOTES.toLocaleString()} totes per business.` };

  const label = (input.label ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || null;
  let batch = "";
  try {
    const codes = await allocateCodes(count);
    const { data, error } = await db()
      .from("totes")
      .insert(codes.map(({ serial, code }) => ({ business_id: biz.id, serial, code, label })))
      .select("created_at");
    if (error) throw new Error(error.message);
    batch = (data?.[0]?.created_at as string | undefined) ?? "";
  } catch (err) {
    console.error("[ToteManager] add failed:", err);
    return { ok: false, error: "Couldn't add totes. Please try again." };
  }
  return { ok: true, added: count, batch };
}

export async function updateTote(input: {
  id: string;
  label?: string;
  notes?: string;
  status?: "available" | "out";
  bookingId?: string | null;
}): Promise<Result> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const { data: tote } = await db().from("totes").select("id, status").eq("id", input.id).eq("business_id", biz.id).maybeSingle();
  if (!tote) return { ok: false, error: "Tote not found." };
  if (tote.status === "retired") return { ok: false, error: "This tote is retired." };

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.label !== undefined) patch.label = input.label.replace(/\s+/g, " ").trim().slice(0, 40) || null;
  if (input.notes !== undefined) patch.notes = input.notes.trim().slice(0, 300) || null;
  if (input.bookingId !== undefined) {
    if (input.bookingId) {
      const { data: booking } = await db().from("tote_business_bookings").select("id").eq("id", input.bookingId).eq("business_id", biz.id).maybeSingle();
      if (!booking) return { ok: false, error: "Booking not found." };
      patch.booking_id = booking.id;
      patch.status = "out";
    } else patch.booking_id = null;
  }
  if (input.status) {
    patch.status = input.status;
    if (input.status === "available") patch.booking_id = null;
  }
  const { error } = await db().from("totes").update(patch).eq("id", tote.id);
  if (error) return { ok: false, error: "Couldn't save the tote." };
  // Back on the shelf: the last customer's move no longer holds it (their
  // list stays theirs; the tote is free for the next customer).
  if (patch.status === "available") await releaseFromMove(tote.id as string);
  return { ok: true };
}

async function releaseFromMove(toteId: string) {
  await db().from("tote_move_totes").update({ released_at: new Date().toISOString() }).eq("tote_id", toteId).is("released_at", null);
}

/**
 * Before retiring: who had this tote last, and what a damage charge to them
 * would be (the damaged-tote fee in the agreement they signed).
 */
export async function retireCheck(id: string): Promise<Result<{ last: DamageCandidate | null; photos: { out: TotePhoto | null; in: TotePhoto | null } }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const last = await damageCandidate(biz.id, id);
  return { ok: true, last, photos: await bookingPhotos(id, last?.bookingId ?? null) };
}

/** A photo of the damage, taken while retiring a tote. */
export async function uploadDamagePhoto(toteId: string, image: string): Promise<Result<{ photo: TotePhoto }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const rl = await limited("tote-damage-photo");
  if (rl) return { ok: false, error: rl };
  const { data: tote } = await db().from("totes").select("id, last_booking_id").eq("id", toteId).eq("business_id", biz.id).maybeSingle();
  if (!tote) return { ok: false, error: "Tote not found." };
  const saved = await saveTotePhoto({ businessId: biz.id, toteId, bookingId: (tote.last_booking_id as string | null) ?? null, kind: "damage", image });
  if (!saved) return { ok: false, error: "That photo didn't upload. Try again." };
  const [photo] = await photosById(biz.id, toteId, [saved.id]);
  return photo ? { ok: true, photo } : { ok: false, error: "That photo didn't upload. Try again." };
}

/**
 * Retire a tote for good. Its code is never issued again. damaged: it came
 * back damaged; charge: schedule the damaged-tote fee to the last customer's
 * card on file (they're emailed notice first).
 */
export async function retireTote(id: string, opts: { damaged?: boolean; charge?: boolean; photoIds?: string[] } = {}): Promise<Result<{ damage: { status: "scheduled" | "not_charged"; chargeAfter: string | null; customerName: string | null } | null }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  // A damaged tote needs a photo of the damage: it's the customer's proof.
  const photoIds = opts.damaged ? (await photosById(biz.id, id, (opts.photoIds ?? []).slice(0, 6), 60)).map((p) => p.id) : [];
  if (opts.damaged && !photoIds.length) return { ok: false, error: "Add a photo of the damage first." };
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("totes")
    .update({ status: "retired", booking_id: null, retired_at: now, updated_at: now })
    .eq("id", id)
    .eq("business_id", biz.id)
    .neq("status", "retired")
    .select("id, code")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't retire this tote." };
  await releaseFromMove(id);
  if (!opts.damaged) return { ok: true, damage: null };
  try {
    const damage = await recordDamage(biz.id, id, data.code as string, !!opts.charge, photoIds);
    // Reviewed: the check-in flag is settled.
    await db().from("tote_photos").update({ cleared_at: now }).eq("tote_id", id).eq("ai_status", "damage").is("cleared_at", null);
    return { ok: true, damage };
  } catch (err) {
    console.error("[ToteManager] damage record failed:", err);
    return { ok: false, error: "The tote is retired, but the damage charge couldn't be set up. Try charging the customer from Stripe." };
  }
}

/** Call off a damage charge that hasn't run yet. */
export async function cancelToteDamageCharge(chargeId: string): Promise<Result> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  return (await cancelDamageCharge(biz.id, chargeId)) ? { ok: true } : { ok: false, error: "That charge already ran or was called off." };
}

/**
 * Give a tote a new code (its label was damaged or lost). The old code is
 * retired for good: scanning it says so. Contents and bookings stay with
 * the tote.
 */
export async function swapToteCode(id: string): Promise<Result<{ code: string }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const rl = await limited("tote-manager-swap");
  if (rl) return { ok: false, error: rl };
  const { data: tote } = await db().from("totes").select("id, code, serial, status").eq("id", id).eq("business_id", biz.id).maybeSingle();
  if (!tote) return { ok: false, error: "Tote not found." };
  if (tote.status === "retired") return { ok: false, error: "This tote is retired." };
  try {
    const [next] = await allocateCodes(1);
    const { error: histErr } = await db().from("tote_code_history").insert({ code: tote.code, serial: tote.serial, tote_id: tote.id });
    if (histErr) throw new Error(histErr.message);
    const { error } = await db()
      .from("totes")
      .update({ code: next.code, serial: next.serial, updated_at: new Date().toISOString() })
      .eq("id", tote.id)
      .eq("code", tote.code);
    if (error) throw new Error(error.message);
    return { ok: true, code: next.code };
  } catch (err) {
    console.error("[ToteManager] swap failed:", err);
    return { ok: false, error: "Couldn't swap the code. Please try again." };
  }
}

/** Bookings a tote can be assigned to (open ones). */
export async function listAssignableBookings(): Promise<{ id: string; label: string }[]> {
  const biz = await myBusiness();
  if (!biz) return [];
  const { data } = await db()
    .from("tote_business_bookings")
    .select("id, customer_name, delivery_date")
    .eq("business_id", biz.id)
    .in("status", ["requested", "confirmed", "delivered"])
    .neq("payment_status", "pending")
    .order("delivery_date")
    .limit(200);
  return (data ?? []).map((b) => ({ id: b.id as string, label: `${b.customer_name} · ${b.delivery_date ?? "dates to come"}` }));
}

// ── The $25/mo add-on ────────────────────────────────────────────────────

let _stripe: Stripe | null = null;
function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

export async function startTotesAddon(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  const biz = await myBusiness();
  if (!user || !biz) return { ok: false, error: "Sign in to your rental business account." };
  if (toteManagerOn(biz)) return { ok: false, error: "The tote manager is already on." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const { introCoupon } = await import("@/lib/server/tote-business-billing");
  const coupon = await introCoupon(stripe, biz.intro_ends_at);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(coupon ? { discounts: [{ coupon }] } : {}),
    ...(biz.stripe_customer_id ? { customer: biz.stripe_customer_id } : { customer_email: biz.contact_email || user.email }),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: TOTES_ADDON_PRICE_CENTS,
          recurring: { interval: "month" },
          product_data: { name: "Storage Network — Tote manager", description: "QR codes for every tote, tote tracking, and customer move inventory" },
        },
      },
    ],
    metadata: { type: "tote_business_subscription", toteBusinessId: biz.id, addon: "totes" },
    subscription_data: { metadata: { toteBusinessId: biz.id, addon: "totes" } },
    success_url: `${base}/rentals/dashboard?tab=totes&billing=success`,
    cancel_url: `${base}/rentals/dashboard?tab=totes`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout." };
  return { ok: true, url: session.url };
}

// ── Loading an order: scan each tote out ─────────────────────────────────

export interface OrderTotes {
  required: number;
  scanned: { id: string; code: string; label: string | null }[];
}

async function orderFor(businessId: string, bookingId: string) {
  const { data } = await db()
    .from("tote_business_bookings")
    .select("id, tote_count, customer_name, status")
    .eq("id", bookingId)
    .eq("business_id", businessId)
    .maybeSingle();
  return data;
}

async function scannedFor(bookingId: string) {
  const { data } = await db().from("totes").select("id, code, label").eq("booking_id", bookingId).neq("status", "retired").order("updated_at");
  return (data ?? []) as OrderTotes["scanned"];
}

/** The add-on's status and how many totes each open order has scanned. */
/** addonActive: scanning out applies (tote manager on AND some totes have QR labels). */
export async function getOrderScanCounts(): Promise<{ addonActive: boolean; counts: Record<string, number> }> {
  const biz = await myBusiness();
  if (!biz || !toteManagerOn(biz)) return { addonActive: false, counts: {} };
  const { count: labeled } = await db().from("totes").select("id", { count: "exact", head: true }).eq("business_id", biz.id).neq("status", "retired").eq("is_seed", false);
  if (!labeled) return { addonActive: false, counts: {} };
  const { data } = await db().from("totes").select("booking_id").eq("business_id", biz.id).not("booking_id", "is", null).neq("status", "retired");
  const counts: Record<string, number> = {};
  for (const r of data ?? []) counts[r.booking_id as string] = (counts[r.booking_id as string] ?? 0) + 1;
  return { addonActive: true, counts };
}

export async function getOrderTotes(bookingId: string): Promise<Result<OrderTotes>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const order = await orderFor(biz.id, bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  return { ok: true, required: order.tote_count as number, scanned: await scannedFor(bookingId) };
}

/** A scanned QR (its URL or the code itself) → that tote goes out on this order. */
export async function scanToteOut(bookingId: string, scanned: string): Promise<Result<OrderTotes & { code: string; toteId?: string; already?: boolean }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const order = await orderFor(biz.id, bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  if (!["requested", "confirmed"].includes(order.status as string)) return { ok: false, error: "Totes are scanned out before delivery." };

  // A QR holds https://…/q/<code>; people may also type the code.
  const code = codeFromScan(scanned);
  if (!code) return { ok: false, error: "That isn't a tote label." };

  const { data: tote } = await db()
    .from("totes")
    .select("id, code, label, status, booking_id, tote_business_bookings!totes_booking_id_fkey ( customer_name )")
    .eq("code", code)
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!tote) return { ok: false, error: `${formatToteCode(code)} isn't one of your totes.` };
  if (tote.status === "retired") return { ok: false, error: `${formatToteCode(code)} is retired.` };
  if (tote.booking_id === bookingId) return { ok: true, code, already: true, required: order.tote_count as number, scanned: await scannedFor(bookingId) };
  if (tote.booking_id) {
    const who = (tote.tote_business_bookings as unknown as { customer_name: string } | null)?.customer_name;
    return { ok: false, error: `${formatToteCode(code)} is already out${who ? ` with ${who}` : ""}. Put it back on the shelf first.` };
  }
  const before = await scannedFor(bookingId);
  if (before.length >= (order.tote_count as number)) return { ok: false, error: `This order already has all ${order.tote_count} totes.` };

  const { error } = await db()
    .from("totes")
    .update({ booking_id: bookingId, status: "out", updated_at: new Date().toISOString() })
    .eq("id", tote.id)
    .is("booking_id", null);
  if (error) return { ok: false, error: "Couldn't add the tote. Try again." };
  // A tote leaving for a new customer can't still belong to the last one's move.
  await releaseFromMove(tote.id as string);
  return { ok: true, code, toteId: tote.id as string, required: order.tote_count as number, scanned: await scannedFor(bookingId) };
}

/** Take a tote off an order (scanned by mistake): back on the shelf. */
export async function removeToteFromOrder(bookingId: string, toteId: string): Promise<Result<OrderTotes>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const order = await orderFor(biz.id, bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  await db()
    .from("totes")
    .update({ booking_id: null, status: "available", updated_at: new Date().toISOString() })
    .eq("id", toteId)
    .eq("business_id", biz.id)
    .eq("booking_id", bookingId);
  return { ok: true, required: order.tote_count as number, scanned: await scannedFor(bookingId) };
}

// ── Condition photos and checking totes back in ──────────────────────────

/**
 * The frame the scanner read a tote's label from: "out" when it was loaded
 * onto the order, "in" when it was checked back in. An "in" photo is compared
 * with the "out" one by AI; the answer comes back for the scanner to show.
 */
export async function saveScanPhoto(input: {
  toteId: string;
  bookingId: string;
  kind: "out" | "in";
  image: string;
}): Promise<Result<{ photoId: string; check: { status: "ok" | "damage" | "unclear"; note: string | null } | null }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const rl = await limited("tote-scan-photo");
  if (rl) return { ok: false, error: rl };
  const order = await orderFor(biz.id, input.bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  const { data: tote } = await db().from("totes").select("id, booking_id, last_booking_id").eq("id", input.toteId).eq("business_id", biz.id).maybeSingle();
  // Only a tote that went out on this order
  if (!tote || (tote.booking_id !== input.bookingId && tote.last_booking_id !== input.bookingId)) return { ok: false, error: "Tote not found." };
  const saved = await saveTotePhoto({ businessId: biz.id, toteId: input.toteId, bookingId: input.bookingId, kind: input.kind === "in" ? "in" : "out", image: input.image });
  if (!saved) return { ok: false, error: "The photo didn't save." };
  const check = input.kind === "in" ? await compareCheckIn(saved.id) : null;
  return { ok: true, photoId: saved.id, check };
}

export interface CheckIn {
  required: number;
  /** Still out with the customer */
  out: { id: string; code: string; label: string | null }[];
  /** Back on the shelf, with what the photo check found */
  back: { id: string; code: string; label: string | null; aiStatus: "ok" | "damage" | "unclear" | null; aiNote: string | null }[];
}

async function checkInFor(bookingId: string, required: number): Promise<CheckIn> {
  const [{ data: out }, { data: inPhotos }] = await Promise.all([
    db().from("totes").select("id, code, label").eq("booking_id", bookingId).neq("status", "retired").order("updated_at"),
    db().from("tote_photos").select("tote_id, ai_status, ai_note, created_at, totes ( code, label )").eq("booking_id", bookingId).eq("kind", "in").order("created_at"),
  ]);
  const back = new Map<string, CheckIn["back"][number]>();
  for (const p of inPhotos ?? []) {
    const t = oneOf(p.totes as unknown as { code: string; label: string | null } | { code: string; label: string | null }[] | null);
    back.set(p.tote_id as string, {
      id: p.tote_id as string,
      code: t?.code ?? "",
      label: t?.label ?? null,
      aiStatus: (p.ai_status as CheckIn["back"][number]["aiStatus"]) ?? null,
      aiNote: (p.ai_note as string | null) ?? null,
    });
  }
  return { required, out: ((out ?? []) as CheckIn["out"]).filter((t) => !back.has(t.id)), back: [...back.values()] };
}

export async function getCheckIn(bookingId: string): Promise<Result<CheckIn>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const order = await orderFor(biz.id, bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  return { ok: true, ...(await checkInFor(bookingId, order.tote_count as number)) };
}

/**
 * A scanned tote is back from this order: on the shelf again, out of the
 * customer's move inventory. Works before or after the booking is marked
 * picked up (picking up puts every tote back on the shelf at once).
 */
export async function scanToteIn(bookingId: string, scanned: string): Promise<Result<CheckIn & { code: string; toteId: string; already?: boolean }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const order = await orderFor(biz.id, bookingId);
  if (!order) return { ok: false, error: "Order not found." };
  if (!["confirmed", "delivered", "returned"].includes(order.status as string)) return { ok: false, error: "Totes are checked in at pickup." };
  const code = codeFromScan(scanned);
  if (!code) return { ok: false, error: "That isn't a tote label." };
  const { data: tote } = await db()
    .from("totes")
    .select("id, code, status, booking_id, last_booking_id")
    .eq("code", code)
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!tote) return { ok: false, error: `${formatToteCode(code)} isn't one of your totes.` };
  if (tote.status === "retired") return { ok: false, error: `${formatToteCode(code)} is retired.` };
  const onThis = tote.booking_id === bookingId || (!tote.booking_id && tote.last_booking_id === bookingId);
  if (!onThis) return { ok: false, error: `${formatToteCode(code)} didn't go out on this order.` };
  const { count } = await db().from("tote_photos").select("id", { count: "exact", head: true }).eq("tote_id", tote.id).eq("booking_id", bookingId).eq("kind", "in");
  const state = async () => checkInFor(bookingId, order.tote_count as number);
  if ((count ?? 0) > 0) return { ok: true, code, toteId: tote.id as string, already: true, ...(await state()) };
  if (tote.booking_id) {
    await db().from("totes").update({ booking_id: null, status: "available", updated_at: new Date().toISOString() }).eq("id", tote.id).eq("booking_id", bookingId);
    await releaseFromMove(tote.id as string);
  }
  return { ok: true, code, toteId: tote.id as string, ...(await state()) };
}

/** The owner looked at a flagged check-in and the tote is fine. */
export async function clearToteFlag(photoId: string): Promise<Result> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const { data } = await db().from("tote_photos").update({ cleared_at: new Date().toISOString() }).eq("id", photoId).eq("business_id", biz.id).select("id").maybeSingle();
  return data ? { ok: true } : { ok: false, error: "Couldn't update that tote." };
}

/** A flagged check-in, with its photos, for the owner to review. */
export async function getToteFlag(toteId: string): Promise<Result<{ photoId: string; note: string | null; photos: { out: TotePhoto | null; in: TotePhoto | null } }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const { data: p } = await db()
    .from("tote_photos")
    .select("id, ai_note, booking_id")
    .eq("tote_id", toteId)
    .eq("business_id", biz.id)
    .eq("ai_status", "damage")
    .is("cleared_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!p) return { ok: false, error: "Nothing to review on this tote." };
  return { ok: true, photoId: p.id as string, note: (p.ai_note as string | null) ?? null, photos: await bookingPhotos(toteId, (p.booking_id as string | null) ?? null) };
}
