// ═══════════════════════════════════════════════════════════════════════════
// Conversions API for the plans funnel: InitiateCheckout when a Checkout
// Session is created, Purchase from the Stripe webhook.
//
// The browser's match data (_fbp, _fbc, IP, user agent, page, visitor id)
// rides in the session's metadata, so the webhook's Purchase matches well
// even when the buyer closes the tab before the thank-you page loads.
// ═══════════════════════════════════════════════════════════════════════════

import type Stripe from "stripe";
import { headers } from "next/headers";
import { after } from "next/server";
import { META_PLAN_CUSTOM_DATA, META_PLAN_NAMES, isMetaEventId, parseMetaBrowserContext, purchaseEventId, stripeMetaValue } from "@/lib/meta-events";
import { getClientIp } from "@/lib/request-meta";
import { TOTE_PLAN_MINI } from "@/lib/tote-plans";
import { resolveFbc, sendMetaCapiEvent, type MetaCapiEvent, type MetaCapiResult } from "@/lib/server/meta-capi";

interface HeaderReader {
  get(name: string): string | null;
}

const cleanVid = (v: unknown): string | null => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : null);

export interface CheckoutMeta {
  /** The InitiateCheckout event id: the browser fires its pixel with this */
  eventId: string;
  /** Saved on the Checkout Session for the webhook's Purchase (each ≤ 500 chars) */
  metadata: Record<string, string>;
  event: MetaCapiEvent;
}

/**
 * From what the browser sent with the checkout (event id, _fbp, _fbc, page)
 * and the request: the InitiateCheckout event and the session metadata.
 * The browser's id is used when valid, so pixel and server share it.
 */
export function checkoutMeta(rawBrowser: unknown, rawVisitorId: unknown, h: HeaderReader, valueCents: number, nowMs = Date.now(), mini = false): CheckoutMeta {
  const ctx = parseMetaBrowserContext(rawBrowser);
  const eventId = ctx && isMetaEventId(ctx.eventId) ? ctx.eventId : `ic_${crypto.randomUUID()}`;
  const fbc = resolveFbc(ctx?.fbc, ctx?.url, nowMs);
  const ip = getClientIp(h);
  const ua = h.get("user-agent");
  const vid = cleanVid(rawVisitorId);
  const metadata: Record<string, string> = {};
  const put = (k: string, v: string | null | undefined) => {
    const s = stripeMetaValue(v);
    if (s) metadata[k] = s;
  };
  put("meta_fbp", ctx?.fbp);
  put("meta_fbc", fbc);
  put("meta_ip", ip);
  put("meta_ua", ua);
  put("meta_url", ctx?.url);
  put("meta_vid", vid);
  return {
    eventId,
    metadata,
    event: {
      eventName: "InitiateCheckout",
      eventId,
      eventSourceUrl: ctx?.url ?? null,
      fbp: ctx?.fbp ?? null,
      fbc,
      clientIp: ip,
      userAgent: ua,
      pii: { externalId: vid },
      customData: { ...META_PLAN_CUSTOM_DATA, content_name: mini ? META_PLAN_NAMES.mini : META_PLAN_NAMES.full, value: valueCents / 100 },
    },
  };
}

/** The Purchase for a paid plans Checkout Session: what Stripe charged, the buyer's details hashed. */
export function planPurchaseEvent(session: Stripe.Checkout.Session): MetaCapiEvent {
  const m = session.metadata ?? {};
  const c = session.customer_details;
  const [firstName, ...rest] = (c?.name ?? "").trim().split(/\s+/);
  const amount = typeof session.amount_total === "number" ? session.amount_total : 0;
  return {
    eventName: "Purchase",
    // Fixed per session: the thank-you page uses the same id, and a webhook retry can't count twice
    eventId: purchaseEventId(session.id),
    eventSourceUrl: m.meta_url || null,
    fbp: m.meta_fbp || null,
    fbc: m.meta_fbc || null,
    clientIp: m.meta_ip || null,
    userAgent: m.meta_ua || null,
    pii: {
      email: c?.email ?? session.customer_email ?? null,
      phone: c?.phone ?? null,
      firstName: firstName || null,
      lastName: rest.length ? rest[rest.length - 1] : null,
      city: c?.address?.city ?? null,
      state: c?.address?.state ?? null,
      zip: c?.address?.postal_code ?? null,
      country: c?.address?.country ?? null,
      externalId: m.meta_vid || null,
    },
    customData: {
      content_name: m.type === "mini_plan" ? META_PLAN_NAMES.mini : META_PLAN_NAMES.full,
      content_type: META_PLAN_CUSTOM_DATA.content_type,
      // A bundle is both products
      ...(m.plan_id ? { content_ids: m.bundle_mini === "1" ? [m.plan_id, TOTE_PLAN_MINI.id] : [m.plan_id] } : {}),
      currency: (session.currency ?? "usd").toUpperCase(),
      value: amount / 100,
    },
  };
}

/** Plans sessions the webhook reports to Meta. */
export const META_PURCHASE_TYPES = new Set(["diy_plan", "mini_plan"]);

export async function sendPlanPurchase(session: Stripe.Checkout.Session, fetchImpl?: typeof fetch): Promise<MetaCapiResult> {
  if (session.payment_status !== "paid") return { sent: false, reason: "not_paid" };
  return sendMetaCapiEvent(planPurchaseEvent(session), fetchImpl);
}

/**
 * For a checkout action: the InitiateCheckout + session metadata, never
 * throwing (no request headers, odd input: an empty context, checkout goes on).
 */
export async function checkoutMetaSafe(rawBrowser: unknown, rawVisitorId: unknown, valueCents: number, mini = false): Promise<CheckoutMeta | null> {
  try {
    const h = await headers();
    return checkoutMeta(rawBrowser, rawVisitorId, h, valueCents, Date.now(), mini);
  } catch (err) {
    console.error(JSON.stringify({ tag: "MetaCAPI", ok: false, event: "InitiateCheckout", error: err instanceof Error ? err.message : String(err) }));
    return null;
  }
}

/** Send the InitiateCheckout after the response; never throws. */
export function sendCheckoutMetaLater(meta: CheckoutMeta | null): void {
  if (!meta) return;
  try {
    after(() => sendMetaCapiEvent(meta.event).then(() => undefined));
  } catch {
    // Outside a request (tests, scripts): send now without waiting
    void sendMetaCapiEvent(meta.event);
  }
}
