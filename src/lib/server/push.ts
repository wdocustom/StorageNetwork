import "server-only";

import webpush from "web-push";
import { getServiceClient } from "@/lib/supabase-server";
import type { TotePushKind } from "@/lib/tote-push";

// ═══════════════════════════════════════════════════════════════════════════
// Installer push notifications (standard Web Push, VAPID).
//
// Devices subscribe from the dashboard (Settings → Notifications or the
// Today prompt); public/sw.js shows the notification and opens `url` on tap.
// Works on Android Chrome and on iPhone once the app is on the Home Screen.
//
// Env: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// (mailto:… or https://…). Without them every send is a quiet no-op, so
// callers never need to check.
// ═══════════════════════════════════════════════════════════════════════════

export interface PushMessage {
  title: string;
  body: string;
  /** Dashboard path opened on tap */
  url: string;
  /** Same tag replaces an earlier notification instead of stacking */
  tag?: string;
}

let configured: boolean | null = null;

function configure(): boolean {
  if (configured !== null) return configured;
  // Trim stray whitespace/quotes a pasted env value can carry.
  const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "") || "";
  const pub = clean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = clean(process.env.VAPID_PRIVATE_KEY);
  if (!pub || !priv) {
    configured = false;
    return false;
  }
  try {
    webpush.setVapidDetails(clean(process.env.VAPID_SUBJECT) || "mailto:support@storage-network.app", pub, priv);
    configured = true;
  } catch (err) {
    // A malformed key must never break the booking/payment emails this runs inside.
    console.error("[Push] VAPID keys rejected — notifications are off:", (err as Error).message);
    configured = false;
  }
  return configured;
}

/** True once the VAPID keys are set on the server. */
export function pushConfigured(): boolean {
  return configure();
}

/**
 * Send to every device the installer turned notifications on for. Never
 * throws; returns how many devices the push service accepted it for.
 */
export async function pushToUser(userId: string | null | undefined, msg: PushMessage): Promise<number> {
  if (!userId || !configure()) return 0;
  const db = getServiceClient();
  let sent = 0;
  try {
    const { data: subs } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", userId);
    if (!subs?.length) return 0;

    const payload = JSON.stringify(msg);
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
            payload,
            { TTL: 60 * 60 * 24 },
          );
          sent++;
          await db.from("push_subscriptions").update({ last_sent_at: new Date().toISOString() }).eq("id", s.id);
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // 404/410: the browser dropped this subscription — forget it.
          if (status === 404 || status === 410) {
            await db.from("push_subscriptions").delete().eq("id", s.id);
          } else {
            console.error("[Push] send failed:", status, (err as Error).message);
          }
        }
      }),
    );
  } catch (err) {
    console.error("[Push] pushToUser failed:", err);
  }
  return sent;
}

/** For callers that only know the installer's email (the alert emails). */
export async function pushToEmail(email: string | null | undefined, msg: PushMessage): Promise<number> {
  if (!email || !configure()) return 0;
  const { data } = await getServiceClient()
    .from("profiles")
    .select("id")
    .eq("email", email.trim().toLowerCase()) // profile emails are stored lowercase
    .limit(1)
    .maybeSingle();
  return pushToUser(data?.id as string | undefined, msg);
}

/**
 * For tote rental activity: the business owner's devices, unless they turned
 * this kind off in Settings → Notifications. Never throws.
 */
export async function pushToToteOwner(businessId: string | null | undefined, kind: TotePushKind, msg: PushMessage): Promise<number> {
  if (!businessId || !configure()) return 0;
  try {
    const { data } = await getServiceClient().from("tote_businesses").select("owner_id, push_muted").eq("id", businessId).maybeSingle();
    if (((data?.push_muted ?? []) as string[]).includes(kind)) return 0;
    return await pushToUser(data?.owner_id as string | undefined, msg);
  } catch (err) {
    console.error("[Push] pushToToteOwner failed:", err);
    return 0;
  }
}
