import { createHash, randomBytes } from "crypto";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// A customer's packing list: what's in each tote. Free with every rental.
//
// It usually starts from their rental page (tote_moves.booking_id), before
// the totes arrive, with "Tote 1" to "Tote 30" ready to fill. The page's own
// private link opens it. A tote's QR label can start one too.
//
// A list is owned by whoever holds its access token: a random 256-bit value
// kept in an httpOnly cookie on the customer's device and emailed to them
// as a link for other devices. Only its sha256 is stored. A tote in a move
// shows its contents only to that token: scanning it from anywhere else
// says it's private.
// ═══════════════════════════════════════════════════════════════════════════

export const MOVE_COOKIE = "sn_move";
export const MOVE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap at 400 days
/** Signed in by email: every list under that email (migration 174). */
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

/**
 * The key to a rental's packing list, made from its page's private link: who
 * can open the page can open the list, and nobody else can work it out.
 */
export function rentalMoveToken(bookingToken: string): string {
  return createHash("sha256").update(`packing-list:${bookingToken.toLowerCase()}`).digest("hex");
}

/** The rental's packing list, made the first time, with a numbered tote for each one they rented */
export async function rentalMove(b: { id: string; business_id: string; customer_email: string; access_token: string; tote_count: number }): Promise<string | null> {
  const db = getServiceClient();
  const find = async () => (await db.from("tote_moves").select("id").eq("booking_id", b.id).maybeSingle()).data?.id as string | undefined;
  const had = await find();
  if (had) return had;
  const { data, error } = await db
    .from("tote_moves")
    .insert({ booking_id: b.id, business_id: b.business_id, email: b.customer_email.trim().toLowerCase(), access_token_hash: hashMoveToken(rentalMoveToken(b.access_token)), paid_at: new Date().toISOString() })
    .select("id")
    .single();
  // Two taps at once: the other one made it
  if (error || !data) return (await find()) ?? null;
  const { error: rowsErr } = await db.from("tote_list_totes").insert(Array.from({ length: Math.min(300, Math.max(1, b.tote_count)) }, (_, i) => ({ move_id: data.id, number: i + 1 })));
  if (rowsErr) {
    await db.from("tote_moves").delete().eq("id", data.id);
    return null;
  }
  return data.id as string;
}

/** Totes back with the business: the list stays, read-only */
export async function closeRentalMove(bookingId: string): Promise<void> {
  const db = getServiceClient();
  const { data } = await db.from("tote_moves").select("id").eq("booking_id", bookingId).maybeSingle();
  if (data) await db.from("tote_list_totes").update({ released_at: new Date().toISOString() }).eq("move_id", data.id).is("released_at", null);
}

/** The private link, for their other devices */
export async function emailMoveAccess(email: string, token: string) {
  const { getAppUrl } = await import("@/lib/url-helper");
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const link = `${getAppUrl()}/q/access?t=${token}`;
  await sendTransactionalEmail({
    to: email,
    subject: "Your packing list is ready",
    html: emailShell(
      "Your packing list",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">You're all set. Scan any tote to list what's inside, then search your whole move for anything.</p>
      <p style="margin:0 0 24px;color:#94a3b8;font-size:15px;">This link opens your list on any phone or computer. Keep it to yourself: anyone with it can see your list.</p>
      <div style="text-align:center;margin:24px 0;"><a href="${link}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:700;">Open my packing list</a></div>`,
    ),
  });
}

/** The sign-in link: opens every list under this email, on this device. */
export async function emailMoveSignIn(email: string, token: string) {
  const { getAppUrl } = await import("@/lib/url-helper");
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const link = `${getAppUrl()}/q/signin?t=${token}`;
  await sendTransactionalEmail({
    to: email,
    subject: "Open your packing lists",
    html: emailShell(
      "Your packing lists",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">Tap below to see every move you've listed, and what was in each tote.</p>
      <div style="text-align:center;margin:24px 0;"><a href="${link}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:700;">Open my packing lists</a></div>
      <p style="margin:0;color:#94a3b8;font-size:13px;">The link works once and expires in an hour. Didn't ask for it? Ignore this email.</p>`,
    ),
  });
}
