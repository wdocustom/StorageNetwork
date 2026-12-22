// ═══════════════════════════════════════════════════════════════════════════
// Meta (Facebook / Instagram) Pixel — client helper
//
// The plans funnel runs on Facebook ads. Without a pixel, Meta can't see
// who designs, starts checkout or buys, so it optimizes for cheap clicks
// and can't retarget visitors who designed a rack and left. Loaded on
// /plans pages only (MetaPixel), when NEXT_PUBLIC_META_PIXEL_ID is set at
// build time. Without it every call here is a no-op.
//
// AddToCart, InitiateCheckout and Purchase are also sent from the server
// (Conversions API, lib/server/meta-capi) with the same event id, so Meta
// counts each once; metaBrowserContext() is what the server copy needs.
// ═══════════════════════════════════════════════════════════════════════════

import { fbcFromClickId, isFbCookie, type MetaBrowserContext } from "@/lib/meta-events";

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";

type Fbq = (cmd: "track" | "trackCustom", event: string, params?: Record<string, unknown>, opts?: { eventID?: string }) => void;

/** Standard Meta event (ViewContent, InitiateCheckout, Lead, Purchase…), with the id the server copy shares. */
export function metaTrack(event: string, params?: Record<string, unknown>, eventId?: string): void {
  if (!META_PIXEL_ID || typeof window === "undefined") return;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  try {
    if (eventId) fbq?.("track", event, params, { eventID: eventId });
    else fbq?.("track", event, params);
  } catch {
    /* never break the page for analytics */
  }
}

/** A fresh id for one event, shared by the pixel and the server. */
export function newMetaEventId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`;
}

// The ad click id, kept for this browser: the designer rewrites its URL, and
// the Apple / Google Pay hand-off opens a new browser without Meta's cookies.
const CLICK_KEY = "sn_fbclid";

/** Remember ?fbclid= (and when it was seen) from the landing URL. */
export function rememberFbclid(search: string): void {
  try {
    const id = new URLSearchParams(search).get("fbclid");
    if (id && /^[\w-]{10,500}$/.test(id)) localStorage.setItem(CLICK_KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {
    /* storage blocked */
  }
}

// As early as possible: this module loads with the designer, before any
// effect rewrites the URL
if (typeof window !== "undefined") rememberFbclid(window.location.search);

/** The ad click id this browser arrived with, if any. */
export function storedFbclid(): { id: string; at: number } | null {
  try {
    const raw = localStorage.getItem(CLICK_KEY);
    const v = raw ? (JSON.parse(raw) as { id?: unknown; at?: unknown }) : null;
    return v && typeof v.id === "string" && typeof v.at === "number" ? { id: v.id, at: v.at } : null;
  } catch {
    return null;
  }
}

function cookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Event id + Meta's browser ids (_fbp, _fbc, else _fbc built from the saved fbclid) + this page. */
export function metaBrowserContext(eventId: string): MetaBrowserContext {
  let fbp: string | null = null;
  let fbc: string | null = null;
  try {
    fbp = cookie("_fbp");
    fbc = cookie("_fbc");
  } catch {
    /* cookies blocked */
  }
  if (!isFbCookie(fbc)) {
    const click = storedFbclid();
    fbc = click ? fbcFromClickId(click.id, click.at) : null;
  }
  return { eventId, fbp: isFbCookie(fbp) ? fbp : null, fbc, url: typeof location !== "undefined" ? location.href : null };
}
