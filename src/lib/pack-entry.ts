import { hostOf, isDirectory } from "@/lib/lead-research";

// The free lead pack form on /rentals, the part the browser needs (no ZIP code
// data in here; the rest is in src/lib/pack-request.ts). They give a website, a
// screenshot or just a name; we read what we can, they check it, and the
// pack's link goes to their email.

export type PackEntry = { kind: "site"; url: string } | { kind: "instagram"; handle: string } | { kind: "name"; name: string } | { kind: "social" } | { kind: "ours" };

const SOCIAL = /(^|\.)(facebook|fb|tiktok|linktr|linktree|beacons|google|goo|yelp|nextdoor|thumbtack|x|twitter|youtube|threads|bit|tinyurl)\.(com|ee|ai|me|ly|net|app|gl)$/i;

/** A website the server may open: a public name, never an address, a port or a local name */
export function publicSite(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s) || s.length > 300) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const h = u.hostname.toLowerCase();
    if (u.port || u.username || u.password) return null;
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+(xn--[a-z0-9-]+|[a-z]{2,24})$/.test(h)) return null;
    if (/\.(local|localhost|internal|lan|home|corp|test|invalid|onion|arpa)$/.test(h)) return null;
    return `https://${h}/`;
  } catch {
    return null;
  }
}

/** What they typed in "Your website": a site, an Instagram, or the business's name */
export function readEntry(raw: string): PackEntry | null {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (/^@/.test(s) || /(^|\/\/|\.)instagram\.com\//i.test(s)) {
    const handle = s.replace(/^@/, "").replace(/^.*instagram\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
    return /^[a-z0-9._]{2,30}$/.test(handle) ? { kind: "instagram", handle } : { kind: "social" };
  }
  const url = publicSite(s);
  if (url) {
    const host = hostOf(url)!;
    if (host === "storage-network.app" || host.endsWith(".storage-network.app")) return { kind: "ours" };
    return SOCIAL.test(host) || isDirectory(host) ? { kind: "social" } : { kind: "site", url };
  }
  const name = businessName(s);
  return name ? { kind: "name", name } : null;
}

/** A business name that's safe to put in an email: no links or markup. null when it isn't one. */
export function businessName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length < 2 || s.length > 80) return null;
  if (/[<>{}\\@]|https?:|www\.|\/\/|\b[a-z0-9-]+\.(com|net|org|io|co|ru|cn|xyz|top|link|info|biz|shop|online|site|app)\b/i.test(s)) return null;
  return /[a-z]/i.test(s) ? s : null;
}

/** What came of asking for a pack */
export type PackOutcome =
  | { state: "sent"; leads: number; withContact: number | null }
  /** They already have one: the same link, emailed again */
  | { state: "again"; business: string }
  /** This business (or person) has had their free pack */
  | { state: "used"; who: "business" | "person" }
  /** Saved: it'll be emailed when it's built */
  | { state: "later" }
  | { state: "member" }
  /** A business on Storage Network already serves their area */
  | { state: "taken"; area: string }
  /** We're already talking with them */
  | { state: "talking" }
  | { state: "error"; error: string };
