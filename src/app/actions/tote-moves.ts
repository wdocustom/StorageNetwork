"use server";

// ═══════════════════════════════════════════════════════════════════════════
// What a tote's QR code shows, and the customer's packing list (free).
// See src/lib/server/tote-moves.ts for how access works.
// ═══════════════════════════════════════════════════════════════════════════

import { cookies } from "next/headers";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import { GEMINI_MODEL, describeAIError } from "@/lib/ai-provider";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { codeFromScan, normalizeToteCode } from "@/lib/tote-codes";
import { cleanRoom, roomsOf, sameRoom, type Room } from "@/lib/tote-rooms";
import { packingOpen, usToday, type RentalDates } from "@/lib/tote-changes";
import { displayName, storefrontUrl, titleCase, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  SESSION_COOKIE,
  SIGNIN_LINK_TTL_MS,
  emailMoveAccess,
  emailMoveSignIn,
  MOVE_COOKIE,
  MOVE_COOKIE_MAX_AGE,
  hashMoveToken,
  isMoveToken,
  newMoveToken,
  rentalMove,
  rentalMoveToken,
} from "@/lib/server/tote-moves";

const db = () => getServiceClient();
const RENTAL_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface ScanBrand {
  name: string;
  plan: ToteBusinessPlan;
  city: string;
  logoUrl: string | null;
  color: string;
  phone: string | null;
  bookingUrl: string;
}

export interface MoveItem {
  id: string;
  name: string;
  quantity: number;
  category: string | null;
}

export type ToteScan =
  | { kind: "invalid" }
  | { kind: "retired"; code: string; brand: ScanBrand }
  /** Not in a list yet. hasMove: this visitor has a list it belongs in */
  | { kind: "open"; code: string; brand: ScanBrand; hasMove: boolean }
  | { kind: "private"; code: string; brand: ScanBrand }
  | { kind: "mine"; code: string; brand: ScanBrand; moveToteId: string; nickname: string | null; room: string | null; items: MoveItem[]; rooms: Room[] };

async function limit(action: string, n = 30): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window: "10 m", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

/**
 * Who is looking: the move this device holds (its private-link cookie) and
 * the email they signed in with (sign-in link), either or both.
 */
async function viewer(rental?: string): Promise<{ moveId: string | null; email: string | null }> {
  // On their rental page: its private link is the key, whatever this device holds
  if (rental !== undefined) {
    if (!RENTAL_RE.test(rental)) return { moveId: null, email: null };
    const { data } = await db().from("tote_moves").select("id, paid_at").eq("access_token_hash", hashMoveToken(rentalMoveToken(rental))).maybeSingle();
    return { moveId: data?.paid_at ? (data.id as string) : null, email: null };
  }
  const jar = await cookies();
  const moveToken = jar.get(MOVE_COOKIE)?.value;
  const sessionToken = jar.get(SESSION_COOKIE)?.value;
  const [move, session] = await Promise.all([
    isMoveToken(moveToken)
      ? db().from("tote_moves").select("id, paid_at").eq("access_token_hash", hashMoveToken(moveToken)).maybeSingle()
      : Promise.resolve({ data: null }),
    isMoveToken(sessionToken)
      ? db().from("tote_customer_sessions").select("email, expires_at, used_at").eq("token_hash", hashMoveToken(sessionToken)).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const live = session.data && session.data.used_at && new Date(session.data.expires_at as string) > new Date();
  return {
    moveId: move.data?.paid_at ? (move.data.id as string) : null,
    email: live ? (session.data!.email as string) : null,
  };
}

/** Can this visitor see (and edit) this move? Its private link, or the email it was paid with. */
async function canAccessMove(moveId: string, v?: { moveId: string | null; email: string | null }): Promise<boolean> {
  const who = v ?? (await viewer());
  if (who.moveId === moveId) return true;
  if (!who.email) return false;
  const { data } = await db().from("tote_moves").select("email, paid_at").eq("id", moveId).maybeSingle();
  return !!data?.paid_at && (data.email as string) === who.email;
}

/** The move new totes go into: this device's, else the signed-in customer's latest. */
async function myMove(): Promise<Move | null> {
  const v = await viewer();
  const q = db().from("tote_moves").select(MOVE_COLS);
  const { data } = v.moveId
    ? await q.eq("id", v.moveId).maybeSingle()
    : v.email
      ? await q.eq("email", v.email).not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(1).maybeSingle()
      : { data: null };
  return (data as unknown as Move | null) ?? null;
}

const MOVE_COLS = "id, business_id, booking_id, tote_business_bookings ( status )";
type Move = { id: string; business_id: string | null; booking_id: string | null; tote_business_bookings: { status: string } | null };
type ToteRow = { id: string; status: string; business_id: string; booking_id: string | null };

/** Does this tote go in this list? The same business's, not out on someone else's rental, and the rental still on. */
function belongsIn(t: ToteRow, m: Move): boolean {
  if (t.status === "retired" || (m.business_id && t.business_id !== m.business_id)) return false;
  if (m.booking_id && ["returned", "cancelled"].includes(m.tote_business_bookings?.status ?? "")) return false;
  return !t.booking_id || !m.booking_id || t.booking_id === m.booking_id;
}

const LIST_TOTE = "id, move_id, nickname, room, released_at, totes ( code ), tote_move_items ( id, name, quantity, category )";
const asMoveTote = (t: Record<string, unknown>): MoveTote => ({
  moveToteId: t.id as string,
  code: (t.totes as { code: string }).code,
  nickname: (t.nickname as string | null) ?? null,
  room: (t.room as string | null) ?? null,
  items: (t.tote_move_items ?? []) as MoveItem[],
  returned: !!t.released_at,
});

/** Put a scanned tote in a list, or open it if it's there already */
async function claimTote(toteId: string, moveId: string): Promise<MoveTote | "taken" | null> {
  const find = async () => (await db().from("tote_move_totes").select(LIST_TOTE).eq("tote_id", toteId).is("released_at", null).maybeSingle()).data as unknown as Record<string, unknown> | null;
  let row = await find();
  if (!row) {
    // Two scans at once: one insert loses to the other, and both find it
    await db().from("tote_move_totes").insert({ move_id: moveId, tote_id: toteId });
    row = await find();
  }
  if (!row) return null;
  return row.move_id === moveId ? asMoveTote(row) : "taken";
}

function brandOf(b: Record<string, unknown>): ScanBrand {
  const plan = b.plan as ToteBusinessPlan;
  return {
    name: displayName({ plan, name: b.name as string, city: b.city as string | null }),
    plan,
    city: b.city ? titleCase(b.city as string) : "",
    logoUrl: plan === "own_brand" ? ((b.logo_url as string | null) ?? null) : null,
    color: b.brand_color as string,
    phone: (b.contact_phone as string | null) ?? null,
    bookingUrl: storefrontUrl(b.slug as string, b.custom_domain as string | null | undefined),
  };
}

const BIZ_COLS = "plan, name, city, slug, logo_url, custom_domain, brand_color, contact_phone";

/** What scanning a tote shows this visitor. Contents only to the move that holds it. */
export async function getToteScan(rawCode: string): Promise<ToteScan> {
  const code = normalizeToteCode(rawCode);
  if (!code) return { kind: "invalid" };
  const { data: tote } = await db()
    .from("totes")
    .select(`id, code, status, business_id, booking_id, tote_businesses ( ${BIZ_COLS} )`)
    .eq("code", code)
    .maybeSingle();
  if (!tote) {
    // A code swapped off a tote: still say whose it was.
    const { data: old } = await db()
      .from("tote_code_history")
      .select(`code, totes ( tote_businesses ( ${BIZ_COLS} ) )`)
      .eq("code", code)
      .maybeSingle();
    const biz = (old?.totes as unknown as { tote_businesses: Record<string, unknown> } | null)?.tote_businesses;
    return biz ? { kind: "retired", code, brand: brandOf(biz) } : { kind: "invalid" };
  }
  const brand = brandOf(tote.tote_businesses as unknown as Record<string, unknown>);
  if (tote.status === "retired") return { kind: "retired", code, brand };

  const { data: link } = await db().from("tote_move_totes").select("id, move_id, nickname, room").eq("tote_id", tote.id).is("released_at", null).maybeSingle();
  if (!link) {
    const mine = await myMove();
    return { kind: "open", code, brand, hasMove: !!mine && belongsIn(tote as unknown as ToteRow, mine) };
  }
  if (!(await canAccessMove(link.move_id as string))) return { kind: "private", code, brand };
  const { data: items } = await db()
    .from("tote_move_items")
    .select("id, name, quantity, category")
    .eq("move_tote_id", link.id)
    .order("created_at");
  return {
    kind: "mine",
    code,
    brand,
    moveToteId: link.id as string,
    nickname: (link.nickname as string | null) ?? null,
    room: (link.room as string | null) ?? null,
    items: (items ?? []) as MoveItem[],
    rooms: await roomsIn(link.move_id as string),
  };
}

/** Rooms on the totes in a list */
async function roomsIn(moveId: string): Promise<Room[]> {
  const { data } = await db().from("tote_move_totes").select("room").eq("move_id", moveId).is("released_at", null).order("claimed_at");
  return roomsOf((data ?? []) as { room: string | null }[]);
}

/**
 * Start a packing list from a tote's label. The access token is set on this
 * device (cookie) and emailed for their others. A tote that's out on a rental
 * opens that rental's list, and only by the link emailed to whoever booked it.
 */
export async function startToteMove(rawCode: string, emailIn: string): Promise<Result<{ emailed: boolean }>> {
  const rl = await limit("tote-move-start", 10);
  if (rl) return { ok: false, error: rl };
  const code = normalizeToteCode(rawCode);
  const email = (emailIn ?? "").trim().toLowerCase();
  if (!code) return { ok: false, error: "That tote code isn't valid." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter your email: we send your private link there." };
  const { data: tote } = await db().from("totes").select("id, status, business_id, booking_id").eq("code", code).maybeSingle();
  if (!tote || tote.status === "retired") return { ok: false, error: "This tote can't be used." };
  const { data: taken } = await db().from("tote_move_totes").select("id").eq("tote_id", tote.id).is("released_at", null).maybeSingle();
  if (taken) return { ok: false, error: "This tote is already in someone's packing list." };

  if (tote.booking_id) {
    const { data: b } = await db().from("tote_business_bookings").select("id, business_id, customer_email, access_token").eq("id", tote.booking_id).maybeSingle();
    if (b && (b.customer_email as string).trim().toLowerCase() === email && (await rentalMove(b as unknown as Parameters<typeof rentalMove>[0])))
      await emailMoveAccess(email, rentalMoveToken(b.access_token as string), code).catch((err: unknown) => console.error("[ToteMoves] access email failed:", err));
    return { ok: true, emailed: true };
  }
  const token = newMoveToken();
  const { data: move } = await db()
    .from("tote_moves")
    .insert({ email, access_token_hash: hashMoveToken(token), business_id: tote.business_id, paid_at: new Date().toISOString() })
    .select("id")
    .single();
  if (!move) return { ok: false, error: "Couldn't start. Please try again." };
  await db().from("tote_move_totes").insert({ move_id: move.id, tote_id: tote.id });
  await emailMoveAccess(email, token).catch((err: unknown) => console.error("[ToteMoves] access email failed:", err));
  (await cookies()).set(MOVE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MOVE_COOKIE_MAX_AGE,
  });
  return { ok: true, emailed: false };
}

/** Put a scanned tote into this device's list. */
export async function addToteToMove(rawCode: string): Promise<Result> {
  const rl = await limit("tote-scan", 120);
  if (rl) return { ok: false, error: rl };
  const move = await myMove();
  if (!move) return { ok: false, error: "Start your packing list first." };
  const code = normalizeToteCode(rawCode);
  if (!code) return { ok: false, error: "That tote code isn't valid." };
  const { data: tote } = await db().from("totes").select("id, status, business_id, booking_id").eq("code", code).maybeSingle();
  if (!tote || !belongsIn(tote as unknown as ToteRow, move)) return { ok: false, error: "This tote isn't part of your rental." };
  const row = await claimTote(tote.id as string, move.id);
  if (row === "taken") return { ok: false, error: "This tote is already in someone's packing list." };
  return row ? { ok: true } : { ok: false, error: "Couldn't add the tote. Try again." };
}

export interface RentalList {
  totes: MoveTote[];
  /** Lets this phone's own camera open their totes too (labels point at the main site) */
  accessUrl: string;
}

/** The packing list on a rental's page; null until they scan their first tote */
export async function getRentalList(rental: string): Promise<RentalList | null> {
  const { moveId } = await viewer(rental);
  if (!moveId) return null;
  const { getAppUrl } = await import("@/lib/url-helper");
  return { totes: await totesIn(moveId), accessUrl: `${getAppUrl()}/q/access?t=${rentalMoveToken(rental)}` };
}

/** A tote scanned from the rental page: into their list the first time, open again after that */
export async function scanRentalTote(slug: string, rental: string, scanned: string): Promise<Result<{ list: RentalList; open: string }>> {
  const rl = await limit("tote-scan", 120);
  if (rl) return { ok: false, error: rl };
  const lost = { ok: false as const, error: "We couldn't find this rental." };
  if (!RENTAL_RE.test(rental ?? "")) return lost;
  const code = codeFromScan(String(scanned ?? "").slice(0, 300));
  if (!code) return { ok: false, error: "That isn't a tote label. Look for the QR code on the side of the tote." };
  const [{ data: b }, { data: tote }] = await Promise.all([
    db()
      .from("tote_business_bookings")
      .select("id, business_id, customer_email, access_token, status, payment_status, delivery_date, pickup_date, pickup_requested_at, tote_businesses!inner ( slug )")
      .eq("access_token", rental)
      .maybeSingle(),
    db().from("totes").select("id, status, business_id, booking_id").eq("code", code).maybeSingle(),
  ]);
  if (!b || b.payment_status === "pending" || (b.tote_businesses as unknown as { slug: string }).slug !== (slug ?? "").toLowerCase()) return lost;
  if (!packingOpen(b as unknown as RentalDates, usToday())) return { ok: false, error: "Your packing list opens a few days before your drop-off." };
  if (!tote || tote.status === "retired") return { ok: false, error: "We don't recognize that label. Check that it's on one of your rental totes." };
  if (tote.business_id !== b.business_id || (tote.booking_id && tote.booking_id !== b.id)) return { ok: false, error: "That tote isn't part of your rental." };
  const moveId = await rentalMove(b as unknown as Parameters<typeof rentalMove>[0]);
  const row = moveId ? await claimTote(tote.id as string, moveId) : null;
  if (row === "taken") return { ok: false, error: "That tote is in someone else's packing list." };
  const list = row && (await getRentalList(rental));
  return list ? { ok: true, list, open: row.moveToteId } : { ok: false, error: "That didn't work. Try again." };
}

/** A tote still out in one of this visitor's moves (returned totes are read-only). */
async function ownedMoveTote(moveToteId: string, rental?: string): Promise<boolean> {
  const { data } = await db().from("tote_move_totes").select("move_id").eq("id", moveToteId).is("released_at", null).maybeSingle();
  return !!data && (await canAccessMove(data.move_id as string, await viewer(rental)));
}

export async function updateMoveTote(moveToteId: string, input: { nickname?: string; room?: string }, rental?: string): Promise<Result> {
  if (!(await ownedMoveTote(moveToteId, rental))) return { ok: false, error: "This tote isn't in your list." };
  const patch: Record<string, unknown> = {};
  if (input.nickname !== undefined) patch.nickname = input.nickname.replace(/\s+/g, " ").trim().slice(0, 40) || null;
  if (input.room !== undefined) patch.room = cleanRoom(input.room) || null;
  if (!Object.keys(patch).length) return { ok: true };
  await db().from("tote_move_totes").update(patch).eq("id", moveToteId);
  return { ok: true };
}

/** A tote as it is now: someone else may be packing it from another phone. Null: not theirs, or gone back. */
export async function getMoveTote(moveToteId: string, rental?: string): Promise<{ tote: MoveTote; rooms: Room[] } | null> {
  const { data } = await db().from("tote_move_totes").select(LIST_TOTE).eq("id", moveToteId).is("released_at", null).maybeSingle();
  const row = data as unknown as Record<string, unknown> | null;
  if (!row || !(await canAccessMove(row.move_id as string, await viewer(rental)))) return null;
  return { tote: asMoveTote(row), rooms: await roomsIn(row.move_id as string) };
}

/** Rename a room on every tote going to it ("Bedroom" becomes "Emma's room"). moveToteId: any tote in the list */
export async function renameRoom(moveToteId: string, from: string, toIn: string, rental?: string): Promise<Result> {
  const rl = await limit("tote-move-items", 120);
  if (rl) return { ok: false, error: rl };
  const to = cleanRoom(String(toIn ?? ""));
  if (!to || !from) return { ok: false, error: "Type a name for the room." };
  const { data: link } = await db().from("tote_move_totes").select("move_id").eq("id", moveToteId).is("released_at", null).maybeSingle();
  if (!link || !(await canAccessMove(link.move_id as string, await viewer(rental)))) return { ok: false, error: "This tote isn't in your list." };
  // Two rooms under one name can't be told apart again
  const taken = (await roomsIn(link.move_id as string)).find((r) => r.name !== from && sameRoom(r.name, to));
  if (taken) return { ok: false, error: `You already have a room called ${taken.name}. Pick another name.` };
  const { error } = await db().from("tote_move_totes").update({ room: to }).eq("move_id", link.move_id).eq("room", from).is("released_at", null);
  return error ? { ok: false, error: "That didn't save. Try again." } : { ok: true };
}

export async function addMoveItems(moveToteId: string, items: { name: string; quantity?: number; category?: string }[], rental?: string): Promise<Result<{ items: MoveItem[] }>> {
  const rl = await limit("tote-move-items", 120);
  if (rl) return { ok: false, error: rl };
  if (!(await ownedMoveTote(moveToteId, rental))) return { ok: false, error: "This tote isn't in your list." };
  const rows = (Array.isArray(items) ? items : [])
    .slice(0, 100)
    .map((i) => ({
      move_tote_id: moveToteId,
      name: (i.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
      quantity: Math.min(999, Math.max(1, Math.round(Number(i.quantity) || 1))),
      category: (i.category ?? "").trim().slice(0, 30) || null,
    }))
    .filter((r) => r.name);
  if (!rows.length) return { ok: false, error: "Add at least one item." };
  const { data, error } = await db().from("tote_move_items").insert(rows).select("id, name, quantity, category");
  if (error) return { ok: false, error: "Couldn't save the items." };
  return { ok: true, items: (data ?? []) as MoveItem[] };
}

export async function deleteMoveItem(itemId: string, rental?: string): Promise<Result> {
  const { data: item } = await db().from("tote_move_items").select("id, move_tote_id, tote_move_totes!inner ( move_id, released_at )").eq("id", itemId).maybeSingle();
  const link = item?.tote_move_totes as unknown as { move_id: string; released_at: string | null } | null;
  if (!item || !link || link.released_at || !(await canAccessMove(link.move_id, await viewer(rental)))) return { ok: false, error: "Item not found." };
  await db().from("tote_move_items").delete().eq("id", itemId);
  return { ok: true };
}

export interface MoveTote {
  moveToteId: string;
  code: string;
  nickname: string | null;
  room: string | null;
  items: MoveItem[];
  /** Back with the rental business: the list is kept, read-only */
  returned: boolean;
}

export interface MoveSummary {
  id: string;
  startedAt: string;
  totes: number;
  /** Totes still out with the customer */
  active: number;
}

/**
 * The moves this visitor can open: every move under their signed-in
 * email, plus the one on this device. Newest first.
 */
export async function listMyMoves(): Promise<{ signedIn: boolean; email: string | null; moves: MoveSummary[] }> {
  const v = await viewer();
  const ids = new Set<string>();
  if (v.moveId) ids.add(v.moveId);
  if (v.email) {
    const { data } = await db().from("tote_moves").select("id").eq("email", v.email).not("paid_at", "is", null).limit(200);
    for (const m of data ?? []) ids.add(m.id as string);
  }
  if (!ids.size) return { signedIn: !!v.email, email: v.email, moves: [] };
  const { data } = await db()
    .from("tote_moves")
    .select("id, paid_at, tote_move_totes ( released_at )")
    .in("id", [...ids])
    .order("paid_at", { ascending: false });
  return {
    signedIn: !!v.email,
    email: v.email,
    moves: (data ?? []).map((m) => {
      const links = (m.tote_move_totes as unknown as { released_at: string | null }[]) ?? [];
      return { id: m.id as string, startedAt: m.paid_at as string, totes: links.length, active: links.filter((l) => !l.released_at).length };
    }),
  };
}

/** Every tote in a list: ones they have now, then returned ones */
async function totesIn(moveId: string): Promise<MoveTote[]> {
  const { data } = await db().from("tote_move_totes").select(LIST_TOTE).eq("move_id", moveId).order("claimed_at");
  const totes = ((data ?? []) as unknown as Record<string, unknown>[]).map(asMoveTote);
  return [...totes.filter((t) => !t.returned), ...totes.filter((t) => t.returned)];
}

/** Everything in one move (this device's when no id is given). */
export async function getMyMove(moveId?: string): Promise<{ id: string; totes: MoveTote[] } | null> {
  const v = await viewer();
  const id = moveId ?? v.moveId ?? (await myMove())?.id;
  if (!id || !(await canAccessMove(id, v))) return null;
  return { id, totes: await totesIn(id) };
}

/**
 * Email a sign-in link that opens every move under this email. Says
 * the same thing either way, so it can't be used to find out who moved.
 */
export async function requestMoveSignIn(emailIn: string): Promise<Result> {
  const rl = await limit("tote-move-signin", 5);
  if (rl) return { ok: false, error: rl };
  const email = (emailIn ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter the email you used for your move." };
  const { count } = await db().from("tote_moves").select("id", { count: "exact", head: true }).eq("email", email).not("paid_at", "is", null);
  if (count) {
    const token = newMoveToken();
    await db()
      .from("tote_customer_sessions")
      .insert({ token_hash: hashMoveToken(token), email, expires_at: new Date(Date.now() + SIGNIN_LINK_TTL_MS).toISOString() });
    await emailMoveSignIn(email, token).catch((err: unknown) => console.error("[ToteMoves] sign-in email failed:", err));
  }
  return { ok: true };
}

export async function signOutOfMoves(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(MOVE_COOKIE);
}

// ── Photo scan (adapted from the rack inventory scan, /api/inventory/scan) ──

const ScanSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().describe("Short, specific name people would search for later (2–4 words), e.g. 'cordless drill', 'red Christmas ornaments'"),
        quantity: z.number().int().min(1).describe("Estimated count visible"),
        category: z.string().describe("1–3 word category in Title Case, fitted to the room/owner given, e.g. Toys, Kids Clothing, Baking, Bedding"),
      }),
    )
    .describe("Every identifiable item visible"),
  toteName: z.string().describe("A short label a person would write on this tote, e.g. 'Emma's toys', 'Baking supplies'"),
  room: z.string().describe("The room these items most likely belong in, e.g. Kitchen, Kids Bedroom, Garage. Use the room given if one was given."),
});

/**
 * Photo of a tote's contents → its items, saved straight to the tote.
 * The room / tote name the customer gave steer the categories (a tote for
 * "Emma's room" gets Toys, Kids Clothing…); categories already used in the
 * move are reused so search and sorting stay consistent. Fills in the
 * tote's name and room when they're empty.
 */
export async function scanToteContents(
  moveToteId: string,
  imageBase64: string,
  rental?: string,
): Promise<Result<{ items: MoveItem[]; nickname: string | null; room: string | null }>> {
  const rl = await limit("tote-move-ai-scan", 40);
  if (rl) return { ok: false, error: rl };
  const { data: link } = await db()
    .from("tote_move_totes")
    .select("id, move_id, nickname, room")
    .eq("id", moveToteId)
    .is("released_at", null)
    .maybeSingle();
  if (!link || !(await canAccessMove(link.move_id as string, await viewer(rental)))) return { ok: false, error: "This tote isn't in your list." };
  const move = { id: link.move_id as string };
  if (typeof imageBase64 !== "string" || imageBase64.length < 100 || imageBase64.length > 8_000_000) return { ok: false, error: "That photo didn't come through. Try again." };
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return { ok: false, error: "Photo scanning isn't available right now. Add items by typing them." };

  // Categories already in this move, so the AI reuses them.
  const { data: used } = await db()
    .from("tote_move_items")
    .select("category, tote_move_totes!inner ( move_id )")
    .eq("tote_move_totes.move_id", move.id)
    .not("category", "is", null)
    .limit(500);
  const known = Array.from(new Set((used ?? []).map((r) => r.category as string))).slice(0, 40);
  const rooms = (await roomsIn(move.id)).map((r) => r.name).slice(0, 30);
  const room = (link.room as string | null)?.trim() || "";
  const name = (link.nickname as string | null)?.trim() || "";

  let result: z.infer<typeof ScanSchema>;
  try {
    const google = createGoogleGenerativeAI({ apiKey });
    ({ object: result } = await generateObject({
      model: google(GEMINI_MODEL),
      schema: ScanSchema,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", image: imageBase64 },
            {
              type: "text",
              text: `You are a moving inventory assistant. This photo shows the inside of a moving tote. List every item you can see so the family can find things after the move without unpacking everything.
${room ? `This tote is for: ${room}.` : ""}${name ? ` The family calls it: "${name}".` : ""}
Rules:
- List EVERY visible item, even partly visible ones. Estimate quantities.
- Use specific, everyday names people would search for (2–4 words): "kids rain boots", not "footwear".
- Categories: 1–3 words, Title Case, chosen for ${room ? `the room/person above (e.g. a child's bedroom → Toys, Kids Clothing, Books, Bedding)` : "where these items are used"}.${known.length ? ` Reuse one of these existing categories whenever it fits: ${known.join(", ")}.` : ""}
- toteName: a short label for this tote. room: ${room ? `"${room}"` : `the room these items most likely belong in${rooms.length ? `. Rooms this family already uses: ${rooms.join(", ")}. Use one of those, spelled the same, when it clearly fits; if two people's rooms could both fit, use the general one (Bedroom)` : ""}`}.
- If the photo is blurry, still do your best.`,
            },
          ],
        },
      ],
    }));
  } catch (err) {
    console.error("[ToteMoves] AI scan failed:", describeAIError(err));
    return { ok: false, error: "The photo scan didn't work. Try again with the lid off and good light, or type items in." };
  }

  const rows = result.items
    .slice(0, 60)
    .map((i) => ({
      move_tote_id: link.id,
      name: i.name.replace(/\s+/g, " ").trim().slice(0, 80),
      quantity: Math.min(999, Math.max(1, Math.round(i.quantity) || 1)),
      category: i.category.replace(/\s+/g, " ").trim().slice(0, 30) || null,
    }))
    .filter((r) => r.name);
  if (!rows.length) return { ok: false, error: "Nothing recognizable in that photo. Try again with the lid off and good light, or type items in." };
  const { data: saved, error } = await db().from("tote_move_items").insert(rows).select("id, name, quantity, category");
  if (error) return { ok: false, error: "Couldn't save the items." };

  const patch: Record<string, string> = {};
  if (!name && result.toteName.trim()) patch.nickname = result.toteName.trim().slice(0, 40);
  if (!room && result.room.trim()) patch.room = result.room.trim().slice(0, 40);
  if (Object.keys(patch).length) await db().from("tote_move_totes").update(patch).eq("id", link.id);
  return { ok: true, items: (saved ?? []) as MoveItem[], nickname: patch.nickname ?? (name || null), room: patch.room ?? (room || null) };
}
