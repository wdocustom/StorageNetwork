// Where a booking-site visitor came from, and whether to count them at all.
// Pure, so the beacon route and tests share it.

export const VISIT_SOURCES = ["instagram", "facebook", "tiktok", "google", "bing", "storage_network", "email", "other_site", "direct"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

// First match wins: webmail before search
const BY_HOST: [RegExp, VisitSource][] = [
  [/(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com)$/, "email"],
  [/(^|\.)instagram\.com$|^l\.instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)storage-network\.app$/, "storage_network"],
];

const UTM: Record<string, VisitSource> = { ig: "instagram", instagram: "instagram", fb: "facebook", facebook: "facebook", tiktok: "tiktok", google: "google", email: "email", newsletter: "email" };

/**
 * Classify a visit by its utm_source (wins) or referrer. The business's own
 * site (sameHost) counts as direct: it's someone clicking around.
 */
export function visitSource(referrer: string | null | undefined, utmSource: string | null | undefined, sameHost: string | null): { source: VisitSource; host: string | null } {
  const utm = (utmSource ?? "").toLowerCase().trim();
  let host: string | null = null;
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    host = null;
  }
  if (host && sameHost && host === sameHost.toLowerCase().replace(/^www\./, "")) host = null;
  if (UTM[utm]) return { source: UTM[utm], host };
  if (!host) return { source: "direct", host: null };
  // In-app browsers (Instagram, Facebook) often send these
  if (/^(l|lm|m)\.facebook\.com$/.test(host)) return { source: "facebook", host };
  for (const [re, source] of BY_HOST) if (re.test(host)) return { source, host };
  return { source: "other_site", host };
}

const BOT = /bot|crawl|spider|slurp|preview|fetch|headless|lighthouse|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|axios|node-fetch/i;

/** Crawlers, link previews and scripts don't count as visitors */
export function isBotAgent(ua: string | null | undefined): boolean {
  return !ua || BOT.test(ua);
}

export const isVisitorId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{16,64}$/i.test(v);
