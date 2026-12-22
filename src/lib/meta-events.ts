// ═══════════════════════════════════════════════════════════════════════════
// Meta event ids, shared by the browser pixel and the Conversions API.
//
// Meta counts a browser event and a server event as ONE when both carry the
// same event name and event_id (deduplication). Purchase uses a fixed id
// from the Stripe session, which the webhook and the thank-you page both
// know (the page has ?session_id=), so a webhook retry or a reload never
// counts twice.
// ═══════════════════════════════════════════════════════════════════════════

/** What Meta receives with plan-funnel events, from the browser and the server alike. */
export const META_PLAN_CUSTOM_DATA = { content_name: "Tote rack plans", content_type: "product", currency: "USD", value: 19 } as const;

/** The Purchase event id for a Stripe Checkout Session: identical in the webhook and the browser. */
export const purchaseEventId = (stripeSessionId: string): string => `purchase_${stripeSessionId}`;

/** An event id we accept from the browser: no spaces, no markup, bounded. */
export const isMetaEventId = (v: unknown): v is string => typeof v === "string" && /^[\w.-]{8,100}$/.test(v);

/** Meta's _fbc format: fb.1.<ms when the click was seen>.<fbclid> */
export const fbcFromClickId = (fbclid: string, seenAtMs: number): string => `fb.1.${Math.floor(seenAtMs)}.${fbclid}`;

/** Plausible _fbp / _fbc cookie values (fb.<n>.<n>.<id>), so junk never reaches Meta. */
export const isFbCookie = (v: unknown): v is string => typeof v === "string" && v.length <= 500 && /^fb\.\d\.\d{10,16}\.[\w.-]+$/.test(v);

/** Stripe metadata values are capped at 500 characters. */
export const stripeMetaValue = (v: string | null | undefined): string | undefined => (v ? v.slice(0, 500) : undefined);

/** What the browser sends with an event so the server copy matches it. */
export interface MetaBrowserContext {
  eventId: string;
  fbp: string | null;
  fbc: string | null;
  /** The page the event happened on */
  url: string | null;
}

export function parseMetaBrowserContext(raw: unknown): MetaBrowserContext | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isMetaEventId(r.eventId)) return null;
  const url = typeof r.url === "string" && /^https:\/\/[^\s]+$/.test(r.url) ? r.url.slice(0, 2000) : null;
  return { eventId: r.eventId, fbp: isFbCookie(r.fbp) ? r.fbp : null, fbc: isFbCookie(r.fbc) ? r.fbc : null, url };
}
