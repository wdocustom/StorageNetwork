"use server";

// ═══════════════════════════════════════════════════════════════════════════
// What a tote's QR code shows, and the customer's move inventory.
// See src/lib/server/tote-moves.ts for how access works.
// ═══════════════════════════════════════════════════════════════════════════

import { cookies } from "next/headers";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import { GEMINI_MODEL, describeAIError } from "@/lib/ai-provider";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { normalizeToteCode } from "@/lib/tote-codes";
import { MOVE_INVENTORY_PRICE_CENTS, displayName, moveInventoryFree, storefrontUrl, titleCase, toteManagerOn, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  SESSION_COOKIE,
  SIGNIN_LINK_TTL_MS,
  emailMoveSignIn,
  MOVE_COOKIE,
  MOVE_COOKIE_MAX_AGE,
  activateToteMove,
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
  /** free: a tote network includes move inventory for its customers */
  | { kind: "open"; code: string; brand: ScanBrand; hasMove: boolean; free: boolean }
  /** A tote whose business doesn't offer move inventory (tote manager off) */
  | { kind: "rental"; code: string; brand: ScanBrand }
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

/**
 * Who is looking: the move this device holds (its private-link cookie) and
 * the email they signed in with (sign-in link), either or both.
 */
async function viewer(): Promise<{ moveId: string | null; email: string | null }> {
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
async function myMove(): Promise<{ id: string } | null> {
  const v = await viewer();
  if (v.moveId) return { id: v.moveId };
  if (!v.email) return null;
  const { data } = await db()
    .from("tote_moves")
    .select("id")
    .eq("email", v.email)
    .not("paid_at", "is", null)
    .order("paid_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { id: data.id as string } : null;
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

const BIZ_COLS = "plan, name, city, slug, logo_url, custom_domain, brand_color, contact_phone, totes_addon_status, network_id";
const offersInventory = (b: Record<string, unknown>) => toteManagerOn(b as { totes_addon_status?: string | null; network_id?: string | null });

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

  const { data: link } = await db().from("tote_move_totes").select("id, move_id, nickname, room").eq("tote_id", tote.id).is("released_at", null).maybeSingle();
  if (!link) {
    return offersInventory(tote.tote_businesses as unknown as Record<string, unknown>)
      ? { kind: "open", code, brand, hasMove: !!(await myMove()), free: moveInventoryFree(tote.tote_businesses as unknown as { network_id?: string | null }) }
      : { kind: "rental", code, brand };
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
  };
}

/**
 * Start inventory for a move: $5 once, paid to Storage Network (free for a
 * tote network's customers). The access
 * token is set on this device now (cookie) and works once the payment lands.
 */
export async function startToteMove(rawCode: string, emailIn: string): Promise<Result<{ url: string }>> {
  const rl = await limit("tote-move-start", 10);
  if (rl) return { ok: false, error: rl };
  const code = normalizeToteCode(rawCode);
  const email = (emailIn ?? "").trim().toLowerCase();
  if (!code) return { ok: false, error: "That tote code isn't valid." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter your email: we send your private link there." };
  const { data: tote } = await db()
    .from("totes")
    .select("id, status, business_id, tote_businesses ( totes_addon_status, network_id )")
    .eq("code", code)
    .maybeSingle();
  if (!tote || tote.status === "retired") return { ok: false, error: "This tote can't be used." };
  if (!offersInventory(tote.tote_businesses as unknown as Record<string, unknown>)) return { ok: false, error: "Move inventory isn't available for this tote." };
  const { data: taken } = await db().from("tote_move_totes").select("id").eq("tote_id", tote.id).is("released_at", null).maybeSingle();
  if (taken) return { ok: false, error: "This tote is already in someone's move." };
  const free = moveInventoryFree(tote.tote_businesses as unknown as { network_id?: string | null });
  const stripe = free ? null : movesStripe();
  if (!free && !stripe) return { ok: false, error: "Payments aren't available right now. Please try again later." };

  const token = newMoveToken();
  const { data: move, error } = await db()
    .from("tote_moves")
    .insert({ email, access_token_hash: hashMoveToken(token), pending_access_token: token, business_id: tote.business_id })
    .select("id")
    .single();
  if (error || !move) return { ok: false, error: "Couldn't start. Please try again." };

  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();

  // Included with the tote network's rate: open it now, no checkout.
  if (free) {
    await activateToteMove(move.id as string, tote.id as string, { stripe_session_id: null, amount_cents: 0 });
    (await cookies()).set(MOVE_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: MOVE_COOKIE_MAX_AGE,
    });
    return { ok: true, url: `${base}/q/${code}` };
  }

  const session = await stripe!.checkout.sessions.create({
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
  const { data: tote } = await db().from("totes").select("id, status, tote_businesses ( totes_addon_status, network_id )").eq("code", code).maybeSingle();
  if (!tote || tote.status === "retired") return { ok: false, error: "This tote can't be used." };
  if (!offersInventory(tote.tote_businesses as unknown as Record<string, unknown>)) return { ok: false, error: "Move inventory isn't available for this tote." };
  const { error } = await db().from("tote_move_totes").insert({ move_id: move.id, tote_id: tote.id });
  if (error) return { ok: false, error: error.code === "23505" ? "This tote is already in someone's move." : "Couldn't add the tote." };
  return { ok: true };
}

/** A tote still out in one of this visitor's moves (returned totes are read-only). */
async function ownedMoveTote(moveToteId: string): Promise<boolean> {
  const { data } = await db().from("tote_move_totes").select("move_id").eq("id", moveToteId).is("released_at", null).maybeSingle();
  return !!data && (await canAccessMove(data.move_id as string));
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
  const { data: item } = await db().from("tote_move_items").select("id, move_tote_id, tote_move_totes!inner ( move_id, released_at )").eq("id", itemId).maybeSingle();
  const link = item?.tote_move_totes as unknown as { move_id: string; released_at: string | null } | null;
  if (!item || !link || link.released_at || !(await canAccessMove(link.move_id))) return { ok: false, error: "Item not found." };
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
 * The moves this visitor can open: every move paid with their signed-in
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

/** Everything in one move (this device's when no id is given): totes out now, then returned ones. */
export async function getMyMove(moveId?: string): Promise<{ id: string; totes: MoveTote[] } | null> {
  const v = await viewer();
  const id = moveId ?? v.moveId ?? (await myMove())?.id;
  if (!id || !(await canAccessMove(id, v))) return null;
  const { data } = await db()
    .from("tote_move_totes")
    .select("id, nickname, room, released_at, totes ( code ), tote_move_items ( id, name, quantity, category )")
    .eq("move_id", id)
    .order("claimed_at");
  const totes = (data ?? []).map((t) => ({
    moveToteId: t.id as string,
    code: (t.totes as unknown as { code: string }).code,
    nickname: (t.nickname as string | null) ?? null,
    room: (t.room as string | null) ?? null,
    items: (t.tote_move_items ?? []) as MoveItem[],
    returned: !!t.released_at,
  }));
  return { id, totes: [...totes.filter((t) => !t.returned), ...totes.filter((t) => t.returned)] };
}

/**
 * Email a sign-in link that opens every move paid with this email. Says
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

// ── AI photo scan (adapted from the rack inventory scan, /api/inventory/scan) ──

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
): Promise<Result<{ items: MoveItem[]; nickname: string | null; room: string | null }>> {
  const rl = await limit("tote-move-ai-scan", 40);
  if (rl) return { ok: false, error: rl };
  const { data: link } = await db()
    .from("tote_move_totes")
    .select("id, move_id, nickname, room")
    .eq("id", moveToteId)
    .is("released_at", null)
    .maybeSingle();
  if (!link || !(await canAccessMove(link.move_id as string))) return { ok: false, error: "This tote isn't in your move." };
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
- toteName: a short label for this tote. room: ${room ? `"${room}"` : "the room these items most likely belong in"}.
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
