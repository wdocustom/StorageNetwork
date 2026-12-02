"use server";

// ═══════════════════════════════════════════════════════════════════════════
// What a tote's QR code shows, and the customer's move inventory.
// See src/lib/server/tote-moves.ts for how access works.
// ═══════════════════════════════════════════════════════════════════════════

import { cookies } from "next/headers";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { normalizeToteCode } from "@/lib/tote-codes";
import { MOVE_INVENTORY_PRICE_CENTS, displayName, storefrontUrl, titleCase, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  MOVE_COOKIE,
  MOVE_COOKIE_MAX_AGE,
  finalizeToteMove,
  hashMoveToken,
  isMoveToken,
  movesStripe,
  newMoveToken,
} from "@/lib/server/tote-moves";

const db = () => getServiceClient();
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
  | { kind: "open"; code: string; brand: ScanBrand; hasMove: boolean }
  | { kind: "private"; code: string; brand: ScanBrand }
  | { kind: "mine"; code: string; brand: ScanBrand; moveToteId: string; nickname: string | null; room: string | null; items: MoveItem[] };

async function limit(action: string, n = 30): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window: "10 m", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

/** The paid move this device holds (cookie), if any. */
async function myMove(): Promise<{ id: string } | null> {
  const token = (await cookies()).get(MOVE_COOKIE)?.value;
  if (!isMoveToken(token)) return null;
  const { data } = await db().from("tote_moves").select("id, paid_at").eq("access_token_hash", hashMoveToken(token)).maybeSingle();
  return data?.paid_at ? { id: data.id as string } : null;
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
    bookingUrl: storefrontUrl(b.slug as string),
  };
}

const BIZ_COLS = "plan, name, city, slug, logo_url, brand_color, contact_phone";

/** What scanning a tote shows this visitor. Contents only to the move that holds it. */
export async function getToteScan(rawCode: string): Promise<ToteScan> {
  const code = normalizeToteCode(rawCode);
  if (!code) return { kind: "invalid" };
  const { data: tote } = await db()
    .from("totes")
    .select(`id, code, status, tote_businesses ( ${BIZ_COLS} )`)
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

  const [{ data: link }, move] = await Promise.all([
    db().from("tote_move_totes").select("id, move_id, nickname, room").eq("tote_id", tote.id).is("released_at", null).maybeSingle(),
    myMove(),
  ]);
  if (!link) return { kind: "open", code, brand, hasMove: !!move };
  if (!move || move.id !== link.move_id) return { kind: "private", code, brand };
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
  };
}

/**
 * Start inventory for a move: $5 once, paid to Storage Network. The access
 * token is set on this device now (cookie) and works once the payment lands.
 */
export async function startToteMove(rawCode: string, emailIn: string): Promise<Result<{ url: string }>> {
  const rl = await limit("tote-move-start", 10);
  if (rl) return { ok: false, error: rl };
  const code = normalizeToteCode(rawCode);
  const email = (emailIn ?? "").trim().toLowerCase();
  if (!code) return { ok: false, error: "That tote code isn't valid." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter your email: we send your private link there." };
  const { data: tote } = await db().from("totes").select("id, status, business_id").eq("code", code).maybeSingle();
  if (!tote || tote.status === "retired") return { ok: false, error: "This tote can't be used." };
  const { data: taken } = await db().from("tote_move_totes").select("id").eq("tote_id", tote.id).is("released_at", null).maybeSingle();
  if (taken) return { ok: false, error: "This tote is already in someone's move." };
  const stripe = movesStripe();
  if (!stripe) return { ok: false, error: "Payments aren't available right now. Please try again later." };

  const token = newMoveToken();
  const { data: move, error } = await db()
    .from("tote_moves")
    .insert({ email, access_token_hash: hashMoveToken(token), pending_access_token: token, business_id: tote.business_id })
    .select("id")
    .single();
  if (error || !move) return { ok: false, error: "Couldn't start. Please try again." };

  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: MOVE_INVENTORY_PRICE_CENTS,
          product_data: { name: "Move inventory", description: "Scan your totes, list what's inside, and search your whole move. One move." },
        },
      },
    ],
    metadata: { type: "tote_move", moveId: move.id as string, toteId: tote.id as string },
    success_url: `${base}/q/${code}?started={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/q/${code}`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open payment. Please try again." };

  (await cookies()).set(MOVE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MOVE_COOKIE_MAX_AGE,
  });
  return { ok: true, url: session.url };
}

/** Back from Stripe: record the payment (the webhook does too). */
export async function confirmToteMove(sessionId: string): Promise<{ status: "paid" | "pending" | "unknown" }> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId ?? "")) return { status: "unknown" };
  return { status: await finalizeToteMove(sessionId).catch(() => "unknown" as const) };
}

/** Put another tote into this device's move. */
export async function addToteToMove(rawCode: string): Promise<Result> {
  const move = await myMove();
  if (!move) return { ok: false, error: "Start your move inventory first." };
  const code = normalizeToteCode(rawCode);
  if (!code) return { ok: false, error: "That tote code isn't valid." };
  const { data: tote } = await db().from("totes").select("id, status").eq("code", code).maybeSingle();
  if (!tote || tote.status === "retired") return { ok: false, error: "This tote can't be used." };
  const { error } = await db().from("tote_move_totes").insert({ move_id: move.id, tote_id: tote.id });
  if (error) return { ok: false, error: error.code === "23505" ? "This tote is already in someone's move." : "Couldn't add the tote." };
  return { ok: true };
}

async function ownedMoveTote(moveToteId: string): Promise<boolean> {
  const move = await myMove();
  if (!move) return false;
  const { data } = await db().from("tote_move_totes").select("id").eq("id", moveToteId).eq("move_id", move.id).is("released_at", null).maybeSingle();
  return !!data;
}

export async function updateMoveTote(moveToteId: string, input: { nickname?: string; room?: string }): Promise<Result> {
  if (!(await ownedMoveTote(moveToteId))) return { ok: false, error: "This tote isn't in your move." };
  const patch: Record<string, unknown> = {};
  if (input.nickname !== undefined) patch.nickname = input.nickname.replace(/\s+/g, " ").trim().slice(0, 40) || null;
  if (input.room !== undefined) patch.room = input.room.replace(/\s+/g, " ").trim().slice(0, 40) || null;
  await db().from("tote_move_totes").update(patch).eq("id", moveToteId);
  return { ok: true };
}

export async function addMoveItems(moveToteId: string, items: { name: string; quantity?: number; category?: string }[]): Promise<Result<{ items: MoveItem[] }>> {
  const rl = await limit("tote-move-items", 120);
  if (rl) return { ok: false, error: rl };
  if (!(await ownedMoveTote(moveToteId))) return { ok: false, error: "This tote isn't in your move." };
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

export async function deleteMoveItem(itemId: string): Promise<Result> {
  const move = await myMove();
  if (!move) return { ok: false, error: "Start your move inventory first." };
  const { data: item } = await db().from("tote_move_items").select("id, move_tote_id, tote_move_totes!inner ( move_id, released_at )").eq("id", itemId).maybeSingle();
  const link = item?.tote_move_totes as unknown as { move_id: string; released_at: string | null } | null;
  if (!item || !link || link.move_id !== move.id || link.released_at) return { ok: false, error: "Item not found." };
  await db().from("tote_move_items").delete().eq("id", itemId);
  return { ok: true };
}

export interface MoveTote {
  moveToteId: string;
  code: string;
  nickname: string | null;
  room: string | null;
  items: MoveItem[];
}

/** Everything in this device's move, for search. Null when there's no move here. */
export async function getMyMove(): Promise<{ totes: MoveTote[] } | null> {
  const move = await myMove();
  if (!move) return null;
  const { data } = await db()
    .from("tote_move_totes")
    .select("id, nickname, room, totes ( code ), tote_move_items ( id, name, quantity, category )")
    .eq("move_id", move.id)
    .is("released_at", null)
    .order("claimed_at");
  return {
    totes: (data ?? []).map((t) => ({
      moveToteId: t.id as string,
      code: (t.totes as unknown as { code: string }).code,
      nickname: (t.nickname as string | null) ?? null,
      room: (t.room as string | null) ?? null,
      items: (t.tote_move_items ?? []) as MoveItem[],
    })),
  };
}
