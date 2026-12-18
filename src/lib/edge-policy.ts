// ═══════════════════════════════════════════════════════════════════════════
// Edge policy — decided in the worker entry (cloudflare/worker.ts) before
// the Next.js app runs:
//
//   rateLimitTier  → which per-visitor limit a request counts against
//                    (Cloudflare's rate limiting binding, per IP)
//   edgeCachePlan  → whether a page may be served from / stored in
//                    Cloudflare's cache, under which key, for how long
//
// Pure functions of the request, so they're unit tested
// (edge-policy.test.ts) and cost nothing at runtime.
// ═══════════════════════════════════════════════════════════════════════════

import { slugFromHost } from "@/lib/tote-business";

/** Per-IP limits per 60 s, per Cloudflare location. Generous on purpose:
 *  one office, campus or mobile carrier can put many people behind one IP. */
export const PAGE_LIMIT_PER_MIN = 600;
export const API_LIMIT_PER_MIN = 300;

export type LimitTier = "page" | "api";

/** Which limit a request counts against, or null for not counted. */
export function rateLimitTier(pathname: string, headers: Headers): LimitTier | null {
  // Files (images, icons, robots.txt…) aren't counted
  if (/\.[a-z0-9]+$/i.test(pathname)) return null;
  // Next's link prefetches aren't page views
  if (headers.get("next-router-prefetch") || headers.get("purpose") === "prefetch") return null;
  // Signed machine traffic: Stripe and other webhooks, cron
  if (pathname.startsWith("/api/webhooks/") || pathname.startsWith("/api/cron/")) return null;
  return pathname.startsWith("/api/") ? "api" : "page";
}

// ── Edge page cache ─────────────────────────────────────────────────────

/** Query parameters that never change the HTML (ad and email click ids).
 *  The page's own scripts still read them from the address bar. */
const TRACKING_PARAM = /^(utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igshid|mc_cid|mc_eid|_ga|_gl)$/i;

/** Cookies that mean the HTML may be personal: a signed-in session, or an
 *  admin's view mode. Those visitors always get a fresh page. */
const PERSONAL_COOKIE = /(?:^|;\s*)(sb-[^=]*auth-token[^=]*|sn_view)=/;

/** Booking sites change when the owner edits them: keep them briefly. */
const STOREFRONT_TTL_S = 60;
/** Directory, city and profile pages. */
const LISTING_TTL_S = 300;

const SLUG = "[a-z0-9-]{3,40}";
const MAIN_HOST_PAGES: Array<[RegExp, number]> = [
  [new RegExp(`^/t/${SLUG}/?$`), STOREFRONT_TTL_S],
  [new RegExp(`^/t/${SLUG}/agreement/?$`), STOREFRONT_TTL_S],
  [/^\/tote-rentals\/?$/, LISTING_TTL_S],
  [/^\/tote-rentals\/[a-z0-9-]{2,80}\/?$/, LISTING_TTL_S],
  [/^\/moving-guides(\/[a-z0-9-]{2,80}){0,2}\/?$/, LISTING_TTL_S],
  [new RegExp(`^/providers/${SLUG}/?$`), LISTING_TTL_S],
  [/^\/rentals\/?$/, LISTING_TTL_S],
];
// On <slug>.storage-network.app (the middleware rewrites these to /t/<slug>…)
const TENANT_PAGES: Array<[RegExp, number]> = [
  [/^\/$/, STOREFRONT_TTL_S],
  [/^\/agreement\/?$/, STOREFRONT_TTL_S],
];

export interface EdgeCachePlan {
  /** Cache key: the URL without tracking parameters */
  key: string;
  ttlSeconds: number;
}

/**
 * May this request be answered from the edge cache (and its response
 * stored)? Only anonymous GETs of public tote rental pages, never Next's
 * RSC/prefetch requests, never a URL with parameters that change the page.
 */
export function edgeCachePlan(request: { method: string; url: string; headers: Headers }): EdgeCachePlan | null {
  if (request.method !== "GET") return null;
  const h = request.headers;
  if (h.get("rsc") || h.get("next-router-prefetch") || h.get("next-router-state-tree") || h.get("next-action")) return null;
  if (PERSONAL_COOKIE.test(h.get("cookie") ?? "")) return null;

  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  if (host.startsWith("www.")) return null;
  const pages = slugFromHost(host) ? TENANT_PAGES : MAIN_HOST_PAGES;
  const match = pages.find(([re]) => re.test(url.pathname));
  if (!match) return null;

  for (const name of url.searchParams.keys()) {
    if (!TRACKING_PARAM.test(name)) return null; // ?preview=, ?ref=, _rsc… → fresh
  }
  const key = new URL(url.pathname, url.origin);
  return { key: key.toString(), ttlSeconds: match[1] };
}

/** May this response be stored? Full HTML pages only, nothing that sets a cookie. */
export function isCacheableResponse(res: { status: number; headers: Headers }): boolean {
  if (res.status !== 200) return false;
  if (res.headers.has("set-cookie")) return false;
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return false;
  const vary = (res.headers.get("vary") ?? "").toLowerCase();
  return !vary.includes("cookie");
}
