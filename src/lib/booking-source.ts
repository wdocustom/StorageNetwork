// Where a booking came from: the first thing that brought the customer to a
// booking site this visit (UTM tags, ad click IDs, the app they browsed in,
// or the page that linked them), boiled down to one channel for the
// network dashboard. Captured in the browser, classified on the server.

export type BookingSource = "instagram" | "facebook" | "tiktok" | "google" | "network" | "realtor" | "email" | "referral" | "direct" | "other";

export const SOURCE_LABEL: Record<BookingSource, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  google: "Google",
  network: "Your website",
  realtor: "Realtor gifts",
  email: "Email",
  referral: "Other sites",
  direct: "Direct",
  other: "Other",
};

/** What the browser saw on landing. Every field is untrusted text. */
export interface SourceTouch {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  ref?: string | null;
  fbclid?: boolean;
  gclid?: boolean;
  /** An in-app browser: "instagram", "facebook" or "tiktok" */
  app?: string | null;
  referrer?: string | null;
}

const clean = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().toLowerCase().slice(0, max) : "");

function hostOf(url: unknown): string {
  try {
    return new URL(String(url)).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

const sameSite = (host: string, site: string) => !!site && (host === site || host.endsWith(`.${site}`));

function fromName(v: string): BookingSource | null {
  if (/^(ig|insta|instagram)/.test(v)) return "instagram";
  if (/^(fb|facebook|meta)/.test(v)) return "facebook";
  if (/^(tiktok|tt)$|^tiktok/.test(v)) return "tiktok";
  if (/^(google|gmb|gbp|adwords)/.test(v)) return "google";
  if (/(email|newsletter|mailchimp|klaviyo)/.test(v)) return "email";
  if (/realtor/.test(v)) return "realtor";
  return null;
}

/**
 * The channel, and a short detail (the campaign, or the site that linked).
 * networkSite: the network parent's own website, so its links count as
 * "network"; ownHosts: the booking site's own hosts (internal clicks).
 */
export function classifySource(
  touch: SourceTouch | null | undefined,
  opts: { networkSite?: string | null; ownHosts?: string[] } = {},
): { source: BookingSource; detail: string | null } {
  const t = touch ?? {};
  const campaign = clean(t.utm_campaign) || null;
  const utm = clean(t.utm_source);
  const ref = clean(t.ref);
  const network = hostOf(opts.networkSite);
  const host = hostOf(t.referrer);
  const own = (opts.ownHosts ?? []).map((h) => h.toLowerCase().replace(/^www\./, ""));

  for (const tag of [utm, ref]) {
    if (!tag) continue;
    if (network && (tag === network || tag === network.split(".")[0] || tag === "network")) return { source: "network", detail: campaign };
    const named = fromName(tag);
    if (named) return { source: named, detail: campaign };
  }
  if (utm) return { source: "other", detail: (campaign ?? utm).slice(0, 100) };

  const app = clean(t.app);
  if (app === "instagram" || host.endsWith("instagram.com")) return { source: "instagram", detail: campaign };
  if (app === "tiktok" || host.endsWith("tiktok.com")) return { source: "tiktok", detail: campaign };
  if (app === "facebook" || t.fbclid || /(^|\.)facebook\.com$|(^|\.)fb\.com$|^fb\.me$/.test(host)) return { source: "facebook", detail: campaign };
  if (t.gclid || /(^|\.)google\.[a-z.]+$/.test(host)) return { source: "google", detail: campaign };
  if (host && sameSite(host, network)) return { source: "network", detail: host };
  if (host && !own.some((h) => sameSite(host, h))) return { source: "referral", detail: host.slice(0, 100) };
  return { source: "direct", detail: null };
}

/** In the browser: what brought this visitor, from the URL, the referrer and the app they're in. */
export function readTouch(loc: { search: string }, referrer: string, userAgent: string): SourceTouch {
  const q = new URLSearchParams(loc.search);
  const app = /Instagram/i.test(userAgent) ? "instagram" : /FBAN|FBAV|FB_IAB/i.test(userAgent) ? "facebook" : /musical_ly|BytedanceWebview|TikTok/i.test(userAgent) ? "tiktok" : null;
  return {
    utm_source: q.get("utm_source"),
    utm_medium: q.get("utm_medium"),
    utm_campaign: q.get("utm_campaign"),
    ref: q.get("ref"),
    fbclid: q.has("fbclid"),
    gclid: q.has("gclid"),
    app,
    referrer: referrer || null,
  };
}

const TOUCH_KEY = "sn_touch";
const TOUCH_DAYS = 30;

/**
 * In the browser, on a booking site: remember what brought the visitor (the
 * latest outside touch, kept 30 days) and return it for the booking. Clicks
 * within the site itself don't replace it.
 */
export function rememberTouch(slug: string): SourceTouch | null {
  try {
    const key = `${TOUCH_KEY}:${slug}`;
    const ref = document.referrer && hostOf(document.referrer) !== window.location.hostname.replace(/^www\./, "") ? document.referrer : "";
    const now = readTouch(window.location, ref, navigator.userAgent);
    if (touchHasSignal(now)) {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), t: now }));
      return now;
    }
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { at: number; t: SourceTouch } | null;
    return saved && Date.now() - saved.at < TOUCH_DAYS * 86400_000 ? saved.t : null;
  } catch {
    return null;
  }
}

/** Anything to remember (a tag, a click ID, an app or a referrer)? */
export function touchHasSignal(t: SourceTouch): boolean {
  return !!(t.utm_source || t.ref || t.fbclid || t.gclid || t.app || t.referrer);
}
