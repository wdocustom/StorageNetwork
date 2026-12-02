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
import { encodeToteSerial } from "@/lib/tote-codes";
import { TOTES_ADDON_PRICE_CENTS, subscriptionAllowsLive } from "@/lib/tote-business";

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
}

const MAX_ADD = 200;
const MAX_TOTES = 5000;

async function myBusiness(): Promise<{ id: string; totes_addon_status: string; stripe_customer_id: string | null; contact_email: string | null } | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, totes_addon_status, stripe_customer_id, contact_email")
    .eq("owner_id", user.id)
    .maybeSingle();
  return (data as { id: string; totes_addon_status: string; stripe_customer_id: string | null; contact_email: string | null }) ?? null;
}

async function requireAddon(): Promise<{ id: string } | string> {
  const biz = await myBusiness();
  if (!biz) return "Sign in to your rental business account.";
  if (!subscriptionAllowsLive(biz.totes_addon_status)) return "Turn on the tote manager to manage totes.";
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
    .select("id, code, label, notes, status, booking_id, created_at, tote_business_bookings ( customer_name ), tote_move_totes ( released_at )")
    .eq("business_id", biz.id)
    .order("created_at", { ascending: true })
    .limit(MAX_TOTES);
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
  }));
  return { addonActive: subscriptionAllowsLive(biz.totes_addon_status), totes };
}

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
export async function addTotes(input: { count: number; label?: string }): Promise<Result<{ added: number }>> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const rl = await limited("tote-manager-add");
  if (rl) return { ok: false, error: rl };
  const count = Math.round(Number(input.count));
  if (!(count >= 1 && count <= MAX_ADD)) return { ok: false, error: `Add 1–${MAX_ADD} totes at a time.` };
  const { count: existing } = await db().from("totes").select("id", { count: "exact", head: true }).eq("business_id", biz.id);
  if ((existing ?? 0) + count > MAX_TOTES) return { ok: false, error: `Up to ${MAX_TOTES.toLocaleString()} totes per business.` };

  const label = (input.label ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || null;
  try {
    const codes = await allocateCodes(count);
    const { error } = await db()
      .from("totes")
      .insert(codes.map(({ serial, code }) => ({ business_id: biz.id, serial, code, label })));
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("[ToteManager] add failed:", err);
    return { ok: false, error: "Couldn't add totes. Please try again." };
  }
  return { ok: true, added: count };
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

/** Retire a tote for good. Its code is never issued again. */
export async function retireTote(id: string): Promise<Result> {
  const biz = await requireAddon();
  if (typeof biz === "string") return { ok: false, error: biz };
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("totes")
    .update({ status: "retired", booking_id: null, retired_at: now, updated_at: now })
    .eq("id", id)
    .eq("business_id", biz.id)
    .neq("status", "retired")
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't retire this tote." };
  await releaseFromMove(id);
  return { ok: true };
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
  return (data ?? []).map((b) => ({ id: b.id as string, label: `${b.customer_name} · ${b.delivery_date}` }));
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
  if (subscriptionAllowsLive(biz.totes_addon_status)) return { ok: false, error: "The tote manager is already on." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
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
