import { createHash, randomBytes } from "crypto";
import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Customer move inventory ($5 once per move, paid to the platform).
//
// A move is owned by whoever holds its access token: a random 256-bit value
// kept in an httpOnly cookie on the customer's device and emailed to them
// as a link for other devices. Only its sha256 is stored. A tote in a move
// shows its contents only to that token: scanning it from anywhere else
// says it's private.
// ═══════════════════════════════════════════════════════════════════════════

export const MOVE_COOKIE = "sn_move";
export const MOVE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap at 400 days
/** Signed in by email: every move paid with that email (migration 174). */
export const SESSION_COOKIE = "sn_mover";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 90;
export const SIGNIN_LINK_TTL_MS = 60 * 60 * 1000;

export function newMoveToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashMoveToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isMoveToken(token: string | undefined | null): token is string {
  return !!token && /^[0-9a-f]{64}$/.test(token);
}

let _stripe: Stripe | null = null;
export function movesStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

/**
 * Record a paid move from its Checkout Session: mark it paid, put the
 * scanned tote in it, and email the access link once. Idempotent (the
 * customer's return and the webhook can both call it).
 */
export async function finalizeToteMove(sessionId: string): Promise<"paid" | "pending" | "unknown"> {
  const stripe = movesStripe();
  if (!stripe) return "unknown";
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const moveId = session.metadata?.moveId;
  if (session.metadata?.type !== "tote_move" || !moveId) return "unknown";
  if (session.payment_status !== "paid") return "pending";

  await activateToteMove(moveId, session.metadata?.toteId ?? null, { stripe_session_id: session.id, amount_cents: session.amount_total ?? 0 });
  return "paid";
}

/**
 * Open a move: mark it paid (or free, for a tote network's customers), put
 * the scanned tote in it, and email the access link once. Idempotent.
 */
export async function activateToteMove(moveId: string, toteId: string | null, payment: { stripe_session_id: string | null; amount_cents: number }): Promise<void> {
  const db = getServiceClient();
  const { data: move } = await db
    .from("tote_moves")
    .update({ paid_at: new Date().toISOString(), ...payment })
    .eq("id", moveId)
    .is("paid_at", null)
    .select("id, email, pending_access_token")
    .maybeSingle();
  if (!move) return; // already recorded

  // The tote they scanned to start: into the move, unless someone else's
  // move took it in the meantime (the unique index decides).
  if (toteId) {
    const { error } = await db.from("tote_move_totes").insert({ move_id: move.id, tote_id: toteId });
    if (error && error.code !== "23505") console.error("[ToteMoves] claim failed:", error.message);
  }

  if (move.pending_access_token) {
    await emailMoveAccess(move.email as string, move.pending_access_token as string).catch((err: unknown) =>
      console.error("[ToteMoves] access email failed:", err),
    );
    await db.from("tote_moves").update({ pending_access_token: null }).eq("id", move.id);
  }
}

async function emailMoveAccess(email: string, token: string) {
  const { getAppUrl } = await import("@/lib/url-helper");
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const link = `${getAppUrl()}/q/access?t=${token}`;
  await sendTransactionalEmail({
    to: email,
    subject: "Your move inventory is ready",
    html: emailShell(
      "Your move inventory",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">You're all set. Scan any tote to list what's inside, then search your whole move for anything.</p>
      <p style="margin:0 0 24px;color:#94a3b8;font-size:15px;">This link opens your inventory on any phone or computer. Keep it to yourself: anyone with it can see your list.</p>
      <div style="text-align:center;margin:24px 0;"><a href="${link}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:700;">Open my move &rarr;</a></div>`,
    ),
  });
}

/** The sign-in link: opens every move paid with this email, on this device. */
export async function emailMoveSignIn(email: string, token: string) {
  const { getAppUrl } = await import("@/lib/url-helper");
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const link = `${getAppUrl()}/q/signin?t=${token}`;
  await sendTransactionalEmail({
    to: email,
    subject: "Sign in to your moves",
    html: emailShell(
      "Your moves",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">Tap below to see every move you've inventoried, and what was in each tote.</p>
      <div style="text-align:center;margin:24px 0;"><a href="${link}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:700;">Open my moves &rarr;</a></div>
      <p style="margin:0;color:#94a3b8;font-size:13px;">The link works once and expires in an hour. Didn't ask for it? Ignore this email.</p>`,
    ),
  });
}
