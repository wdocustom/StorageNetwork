import "server-only";

import { createHash, randomInt, randomUUID, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import { getClientIp } from "@/lib/request-meta";
import { getServiceClient } from "@/lib/supabase-server";
import { sendPlanDeviceCodeEmail } from "@/lib/emails/plansTemplates";

// ═══════════════════════════════════════════════════════════════════════════
// Plan links belong to the buyer, not to whoever has the link.
//
// Every DIY plan link (tote plan, ladder jig, chair plans, My Builds) is an
// access token in a URL. On its own that's a bearer link anyone can be
// forwarded. This gate ties it to the buyer's devices:
//
//   • The device they paid on, or the first device to ever open one of their
//     links (purchases made before this gate), is remembered by a cookie.
//   • Any other device gets "confirm it's you" and a 6-digit code emailed to
//     the buyer — a friend with the link doesn't have the buyer's inbox.
//   • Except another browser on the SAME phone/computer: same IP and same OS
//     (+ version) as a device of theirs seen in the last SAME_NETWORK_WINDOW.
//     Most buyers pay inside Facebook's in-app browser, then open the email
//     link in Chrome/Safari — a separate cookie jar, but not a new person.
//   • Up to MAX_DEVICES active per buyer email; verifying another retires the
//     least recently used, so the buyer is never locked out.
//
// Devices are per buyer email, so one verification covers all their plans.
// Rows are never deleted — admin analytics flags buyers with many devices.
// ═══════════════════════════════════════════════════════════════════════════

export const PLAN_DEVICE_COOKIE = "sn_plan_device";
export const MAX_DEVICES = 3;
const CODE_TTL_MS = 15 * 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const RESEND_AFTER_MS = 60 * 1000;
const MAX_CODES_PER_HOUR = 5;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap at ~400 days
const SAME_NETWORK_WINDOW_MS = 24 * 60 * 60 * 1000;

export type DeviceCheck = { ok: true } | { ok: false; emailHint: string };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const norm = (email: string) => email.trim().toLowerCase();

/** "judy@gmail.com" → "ju•••@gmail.com" */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "your email";
  return `${user.slice(0, 2)}•••@${domain}`;
}

async function readDeviceId(): Promise<string | null> {
  const v = (await cookies()).get(PLAN_DEVICE_COOKIE)?.value;
  return v && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
}

/** This browser's device id, creating the cookie if it has none. */
async function ensureDeviceId(): Promise<string> {
  const existing = await readDeviceId();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(PLAN_DEVICE_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
  return id;
}

async function requestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  return {
    ip: getClientIp(h),
    userAgent: h.get("user-agent")?.slice(0, 300) || null,
  };
}

/**
 * The OS a user agent runs on, specific enough that two browsers on one
 * phone match and a friend's phone usually doesn't: "ios-26_6_1",
 * "android-10", "windows", "mac". Null when unrecognised (never matches).
 * In-app browsers (Facebook, Instagram) carry the same OS string.
 */
export function platformKey(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ios = /\((?:iPhone|iPad|iPod)[^)]*?OS (\d+(?:_\d+)*)/.exec(userAgent);
  if (ios) return `ios-${ios[1]}`;
  const android = /Android (\d+)/.exec(userAgent);
  if (android) return `android-${android[1]}`;
  if (/Windows NT/.test(userAgent)) return "windows";
  if (/Macintosh/.test(userAgent)) return "mac";
  if (/CrOS/.test(userAgent)) return "chromeos";
  return null;
}

/**
 * Is this a device the buyer already uses? Same IP + OS as one of their
 * devices seen recently.
 *
 *   "same-browser" — identical user agent too: the very browser we already
 *                    have on record, just without its cookie (cookies
 *                    blocked or cleared, or a cookie jar that shares the
 *                    browser's exact user agent). The matched row moves to
 *                    this browser's new cookie (route handlers that only
 *                    read the cookie still recognise it); no new device is
 *                    recorded. Without this, a
 *                    phone that won't keep cookies added a device on every
 *                    page load (one buyer hit 47 in an afternoon), which
 *                    flagged them as a link sharer and retired their real
 *                    devices under MAX_DEVICES.
 *   "network"      — another browser on that phone/computer (e.g. Facebook's
 *                    in-app browser, then Chrome): recorded as its own device.
 */
async function sameDeviceAsKnown(email: string): Promise<"same-browser" | "network" | null> {
  const { ip, userAgent } = await requestMeta();
  const platform = platformKey(userAgent);
  if (!ip || !platform) return null;
  const since = new Date(Date.now() - SAME_NETWORK_WINDOW_MS).toISOString();
  const db = getServiceClient();
  const { data } = await db
    .from("plan_buyer_devices")
    .select("id, user_agent, last_seen_at")
    .eq("email", email)
    .eq("ip", ip)
    .is("revoked_at", null)
    .gte("last_seen_at", since)
    .order("last_seen_at", { ascending: false });
  const rows = data ?? [];
  const exact = rows.find((r) => r.user_agent === userAgent);
  if (exact) {
    // A cookie we don't recognise for this buyer (e.g. a second cookie jar
    // with the same user agent, or one whose row was retired) is its own
    // device: register/revive it normally. Re-keying onto it could collide
    // with its retired row (email + device_hash is unique).
    const existing = await readDeviceId();
    if (existing) {
      await registerDevice(email, existing, "network");
      return "same-browser";
    }
    const deviceId = await ensureDeviceId();
    await db
      .from("plan_buyer_devices")
      .update({ device_hash: sha(deviceId), last_seen_at: new Date().toISOString() })
      .eq("id", exact.id);
    return "same-browser";
  }
  return rows.some((r) => platformKey(r.user_agent as string | null) === platform) ? "network" : null;
}

async function registerDevice(email: string, deviceId: string, via: "first" | "checkout" | "code" | "network"): Promise<void> {
  const db = getServiceClient();
  const meta = await requestMeta();
  const now = new Date().toISOString();
  const { error } = await db.from("plan_buyer_devices").upsert(
    {
      email,
      device_hash: sha(deviceId),
      verified_by: via,
      user_agent: meta.userAgent,
      ip: meta.ip,
      last_seen_at: now,
      revoked_at: null,
    },
    { onConflict: "email,device_hash" },
  );
  if (error) {
    console.error("[PlanDevice] register failed:", error.message);
    return;
  }
  // Keep the newest MAX_DEVICES; retire the rest.
  const { data: active } = await db
    .from("plan_buyer_devices")
    .select("id")
    .eq("email", email)
    .is("revoked_at", null)
    .order("last_seen_at", { ascending: false });
  const extra = (active ?? []).slice(MAX_DEVICES).map((r) => r.id as string);
  if (extra.length) await db.from("plan_buyer_devices").update({ revoked_at: now }).in("id", extra);
}

/**
 * May this browser open the buyer's plans? `trusted` is for the buyer's own
 * Stripe checkout return — that device is registered without a code.
 * `noFirstDevice` is for links made to be shared (a shed or coop design's
 * page): whoever opens one first may well not be the buyer, so a buyer
 * with no device on record gets the code rather than the first-device pass.
 */
export async function checkPlanDevice(rawEmail: string, opts: { trusted?: boolean; noFirstDevice?: boolean } = {}): Promise<DeviceCheck> {
  const email = norm(rawEmail);
  const db = getServiceClient();
  const deviceId = await readDeviceId();

  if (deviceId) {
    const { data: known } = await db
      .from("plan_buyer_devices")
      .select("id")
      .eq("email", email)
      .eq("device_hash", sha(deviceId))
      .is("revoked_at", null)
      .maybeSingle();
    if (known) {
      await db.from("plan_buyer_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", known.id);
      return { ok: true };
    }
  }

  if (opts.trusted) {
    await registerDevice(email, await ensureDeviceId(), "checkout");
    return { ok: true };
  }

  const sameDevice = await sameDeviceAsKnown(email);
  if (sameDevice === "same-browser") return { ok: true };
  if (sameDevice === "network") {
    await registerDevice(email, await ensureDeviceId(), "network");
    return { ok: true };
  }

  // No device on record at all (bought before this gate): the first one in
  // is the buyer's.
  const { count } = await db
    .from("plan_buyer_devices")
    .select("id", { count: "exact", head: true })
    .eq("email", email);
  if (!count && !opts.noFirstDevice) {
    await registerDevice(email, await ensureDeviceId(), "first");
    return { ok: true };
  }

  return { ok: false, emailHint: maskEmail(email) };
}

/** sha256 of this browser's plan-device cookie (as stored in plan_buyer_devices), or null. */
export async function currentDeviceHash(): Promise<string | null> {
  const id = await readDeviceId();
  return id ? sha(id) : null;
}

/** Read-only check for route handlers that can't set cookies mid-stream. */
export async function isKnownPlanDevice(rawEmail: string): Promise<boolean> {
  const deviceId = await readDeviceId();
  if (!deviceId) return false;
  const { data } = await getServiceClient()
    .from("plan_buyer_devices")
    .select("id")
    .eq("email", norm(rawEmail))
    .eq("device_hash", sha(deviceId))
    .is("revoked_at", null)
    .maybeSingle();
  return !!data;
}

const codeHash = (email: string, code: string) => sha(`${email}:${code}`);

export type SendCodeResult = { ok: true; emailHint: string } | { ok: false; error: string };

/** Email the buyer a fresh 6-digit code. Throttled per buyer. */
export async function sendPlanDeviceCode(rawEmail: string): Promise<SendCodeResult> {
  const email = norm(rawEmail);
  const db = getServiceClient();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: recent } = await db
    .from("plan_access_codes")
    .select("created_at")
    .eq("email", email)
    .gte("created_at", hourAgo)
    .order("created_at", { ascending: false });
  if (recent?.length) {
    const lastAgo = Date.now() - new Date(recent[0].created_at as string).getTime();
    if (lastAgo < RESEND_AFTER_MS) {
      return { ok: false, error: `We just sent a code. Try again in ${Math.ceil((RESEND_AFTER_MS - lastAgo) / 1000)} seconds.` };
    }
    if (recent.length >= MAX_CODES_PER_HOUR) {
      return { ok: false, error: "Too many codes requested. Please wait an hour and try again." };
    }
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { ip } = await requestMeta();
  const { error } = await db.from("plan_access_codes").insert({
    email,
    code_hash: codeHash(email, code),
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    ip,
  });
  if (error) {
    console.error("[PlanDevice] code insert failed:", error.message);
    return { ok: false, error: "We couldn't send a code. Please try again." };
  }
  const sent = await sendPlanDeviceCodeEmail(email, code);
  if (!sent.success) return { ok: false, error: "We couldn't send the email. Please try again." };
  return { ok: true, emailHint: maskEmail(email) };
}

export type VerifyCodeResult = { ok: true } | { ok: false; error: string };

/** Check the code and, if right, remember this device for the buyer. */
export async function verifyPlanDeviceCode(rawEmail: string, rawCode: string): Promise<VerifyCodeResult> {
  const email = norm(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  if (code.length !== 6) return { ok: false, error: "Enter the 6-digit code from the email." };

  // Any unexpired code works, not only the newest. Work email can deliver a
  // code minutes late; a buyer who taps "Resend" meanwhile must still be able
  // to use whichever email arrives first.
  const db = getServiceClient();
  const now = Date.now();
  const { data } = await db
    .from("plan_access_codes")
    .select("id, code_hash, attempts, expires_at")
    .eq("email", email)
    .is("used_at", null)
    .gte("created_at", new Date(now - CODE_TTL_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_CODES_PER_HOUR);
  const live = (data ?? []).filter((r) => new Date(r.expires_at as string).getTime() >= now);
  if (!live.length) {
    return { ok: false, error: "That code has expired. Send a new one." };
  }
  // Wrong tries count against the newest code; a fresh code resets them.
  const newest = live[0];
  if ((newest.attempts as number) >= CODE_MAX_ATTEMPTS) {
    return { ok: false, error: "Too many wrong tries. Send a new code." };
  }

  const given = Buffer.from(codeHash(email, code));
  const match = live.find((r) => {
    const expected = Buffer.from(r.code_hash as string);
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
  if (!match) {
    await db.from("plan_access_codes").update({ attempts: (newest.attempts as number) + 1 }).eq("id", newest.id);
    return { ok: false, error: "That code isn't right. Check the email and try again." };
  }

  // One success spends every outstanding code.
  await db
    .from("plan_access_codes")
    .update({ used_at: new Date().toISOString() })
    .in("id", live.map((r) => r.id as string));
  await registerDevice(email, await ensureDeviceId(), "code");
  return { ok: true };
}
