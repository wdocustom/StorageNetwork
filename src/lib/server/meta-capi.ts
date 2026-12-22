// ═══════════════════════════════════════════════════════════════════════════
// Meta Conversions API: the server copy of a pixel event.
//
// Browsers drop pixel events (ad blockers, iOS privacy), so the plans funnel
// also sends AddToCart, InitiateCheckout and Purchase from the server, with
// the SAME event_id the browser used; Meta merges the two (deduplication)
// and keeps the better match data.
//
// Settings: META_PIXEL_ID (else NEXT_PUBLIC_META_PIXEL_ID), the
// META_CAPI_ACCESS_TOKEN secret, and optionally META_TEST_EVENT_CODE to send
// everything to Events Manager → Test Events. Fail-open: without a token, or
// when Meta is slow or errors, it logs and returns; it never throws, so a
// checkout or a Stripe webhook can't fail because of it.
// ═══════════════════════════════════════════════════════════════════════════

import { fbcFromClickId, isFbCookie } from "@/lib/meta-events";

export const META_GRAPH_VERSION = "v21.0";
const TIMEOUT_MS = 3000;

export type MetaCapiEventName = "AddToCart" | "InitiateCheckout" | "Purchase";

/** Raw buyer details; every field is normalized and hashed here, never sent plain. */
export interface MetaPii {
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
  /** Our anonymous visitor id (localStorage sn_vid), sent hashed as external_id */
  externalId?: string | null;
}

export interface MetaCapiEvent {
  eventName: MetaCapiEventName;
  eventId: string;
  /** Seconds since epoch; defaults to now */
  eventTime?: number;
  eventSourceUrl?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  pii?: MetaPii;
  customData: { currency: string; value: number; content_type?: string; content_name?: string; content_ids?: string[] };
}

export type MetaCapiResult = { sent: true } | { sent: false; reason: "not_configured" | "not_paid" | "error" };

// ── Normalizing + hashing (Meta "customer information parameters") ────────

const US_STATES: Record<string, string> = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co", connecticut: "ct", delaware: "de",
  "district of columbia": "dc", florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id", illinois: "il", indiana: "in", iowa: "ia",
  kansas: "ks", kentucky: "ky", louisiana: "la", maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn",
  mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv", "new hampshire": "nh", "new jersey": "nj",
  "new mexico": "nm", "new york": "ny", "north carolina": "nc", "north dakota": "nd", ohio: "oh", oklahoma: "ok", oregon: "or",
  pennsylvania: "pa", "rhode island": "ri", "south carolina": "sc", "south dakota": "sd", tennessee: "tn", texas: "tx", utah: "ut",
  vermont: "vt", virginia: "va", washington: "wa", "west virginia": "wv", wisconsin: "wi", wyoming: "wy",
};

const clean = (v: string | null | undefined): string => (typeof v === "string" ? v.trim().toLowerCase() : "");

/** Each field normalized the way Meta expects before hashing; "" means leave it out. */
export const normalizePii = {
  em: (v?: string | null) => {
    const s = clean(v);
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
  },
  /** Digits only, with the country code (a 10-digit number is taken as US/Canada) */
  ph: (v?: string | null) => {
    const d = clean(v).replace(/\D/g, "").replace(/^0+/, "");
    if (d.length === 10) return `1${d}`;
    return d.length >= 11 && d.length <= 15 ? d : "";
  },
  /** Names: lowercase letters only (no punctuation or spaces), UTF-8 kept */
  name: (v?: string | null) => clean(v).replace(/[\s\p{P}\p{S}\d]/gu, ""),
  ct: (v?: string | null) => clean(v).replace(/[^\p{L}]/gu, ""),
  /** Two-letter code; US state names are converted */
  st: (v?: string | null) => {
    const s = clean(v).replace(/[^a-z ]/g, "").trim();
    if (s.length === 2) return s;
    return US_STATES[s] ?? "";
  },
  /** US ZIP: the first 5 digits; elsewhere lowercase, no spaces or dashes */
  zp: (v?: string | null, country?: string | null) => {
    const s = clean(v).replace(/[\s-]/g, "");
    if (!s) return "";
    if ((clean(country) || "us") === "us") return /^\d{5}/.test(s) ? s.slice(0, 5) : "";
    return s;
  },
  country: (v?: string | null) => {
    const s = clean(v);
    return /^[a-z]{2}$/.test(s) ? s : "";
  },
  external: (v?: string | null) => clean(v),
};

export async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Meta user_data: hashed PII plus the unhashed browser ids, IP and user agent. */
export async function buildUserData(e: Pick<MetaCapiEvent, "fbp" | "fbc" | "clientIp" | "userAgent" | "pii">): Promise<Record<string, string | string[]>> {
  const p = e.pii ?? {};
  const fields: [string, string][] = [
    ["em", normalizePii.em(p.email)],
    ["ph", normalizePii.ph(p.phone)],
    ["fn", normalizePii.name(p.firstName)],
    ["ln", normalizePii.name(p.lastName)],
    ["ct", normalizePii.ct(p.city)],
    ["st", normalizePii.st(p.state)],
    ["zp", normalizePii.zp(p.zip, p.country)],
    ["country", normalizePii.country(p.country)],
    ["external_id", normalizePii.external(p.externalId)],
  ];
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of fields) if (v) out[k] = [await sha256Hex(v)];
  if (isFbCookie(e.fbp)) out.fbp = e.fbp;
  if (isFbCookie(e.fbc)) out.fbc = e.fbc;
  if (e.clientIp) out.client_ip_address = e.clientIp;
  if (e.userAgent) out.client_user_agent = e.userAgent;
  return out;
}

/** _fbc from the cookie, else built from an fbclid on the page URL. */
export function resolveFbc(fbcCookie: string | null | undefined, pageUrl: string | null | undefined, nowMs = Date.now()): string | null {
  if (isFbCookie(fbcCookie)) return fbcCookie;
  if (!pageUrl) return null;
  try {
    const id = new URL(pageUrl).searchParams.get("fbclid");
    return id && /^[\w-]{10,500}$/.test(id) ? fbcFromClickId(id, nowMs) : null;
  } catch {
    return null;
  }
}

function settings(): { pixelId: string; token: string; testCode: string | null } | null {
  const pixelId = (process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID || "").trim();
  const token = (process.env.META_CAPI_ACCESS_TOKEN || "").trim();
  if (!/^\d{6,20}$/.test(pixelId) || !token) return null;
  return { pixelId, token, testCode: process.env.META_TEST_EVENT_CODE?.trim() || null };
}

let warnedMissing = false;

/** The request body Meta receives for one event (exported for tests). */
export async function buildCapiPayload(e: MetaCapiEvent, testCode: string | null): Promise<Record<string, unknown>> {
  return {
    data: [
      {
        event_name: e.eventName,
        event_time: e.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: e.eventId,
        action_source: "website",
        ...(e.eventSourceUrl ? { event_source_url: e.eventSourceUrl } : {}),
        user_data: await buildUserData(e),
        custom_data: e.customData,
      },
    ],
    ...(testCode ? { test_event_code: testCode } : {}),
  };
}

/** Send one event to Meta. Never throws; logs a structured line on failure. */
export async function sendMetaCapiEvent(e: MetaCapiEvent, fetchImpl: typeof fetch = fetch): Promise<MetaCapiResult> {
  const s = settings();
  if (!s) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn("[MetaCAPI] not configured (META_CAPI_ACCESS_TOKEN or pixel id missing): server events skipped");
    }
    return { sent: false, reason: "not_configured" };
  }
  try {
    const body = await buildCapiPayload(e, s.testCode);
    const res = await fetchImpl(`https://graph.facebook.com/${META_GRAPH_VERSION}/${s.pixelId}/events?access_token=${encodeURIComponent(s.token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 500);
      console.error(JSON.stringify({ tag: "MetaCAPI", ok: false, event: e.eventName, eventId: e.eventId, status: res.status, detail }));
      return { sent: false, reason: "error" };
    }
    return { sent: true };
  } catch (err) {
    console.error(JSON.stringify({ tag: "MetaCAPI", ok: false, event: e.eventName, eventId: e.eventId, error: err instanceof Error ? err.message : String(err) }));
    return { sent: false, reason: "error" };
  }
}

/** Reset the once-only "not configured" warning (tests). */
export function _resetMetaCapiWarning(): void {
  warnedMissing = false;
}
