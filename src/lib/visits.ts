// Page visits, summed up for the Analytics page and Today's tile. A visit is
// one opening of the installer's page (/p/…) or their designer (/design).

import { isBot } from "@/lib/bot-detection";

export interface Visit {
  at: string;
  referrer: string | null;
  page: "profile" | "designer";
  utm?: string | null;
  city?: string | null;
  phone: boolean;
}

export const PERIODS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIODS)[number];

export interface VisitSummary {
  visits: number;
  /** The same number of days before that */
  before: number;
  profile: number;
  designer: number;
  /** One bar a day, or a week at 90 days. `from` and `to` are "YYYY-MM-DD". */
  bars: { from: string; to: string; visits: number }[];
  sources: { name: string; visits: number }[];
  cities: { name: string; visits: number }[];
  phones: number;
}

const HOSTS: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)google\.[a-z.]+$|^com\.google\./, "Google"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(twitter\.com|x\.com)$|^t\.co$/, "X"],
  [/(^|\.)nextdoor\.com$/, "Nextdoor"],
  [/(^|\.)craigslist\.org$/, "Craigslist"],
  [/(^|\.)(pinterest\.com|pin\.it)$/, "Pinterest"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn"],
  [/(^|\.)reddit\.com$/, "Reddit"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)yahoo\.com$/, "Yahoo"],
  [/^duckduckgo\.com$/, "DuckDuckGo"],
  [/^linktr\.ee$/, "Linktree"],
];

export const DIRECT = "Direct link or text";
const OWN = /^https?:\/\/(www\.)?storage-network\.app(\/[^?#]*)?/i;

/** The installer checking their own page from the dashboard isn't a visit. */
export const fromDashboard = (referrer: string | null) => /^\/(dashboard|login)(\/|$)/.test(referrer?.match(OWN)?.[2] ?? "");

/** Where a visit came from; null when they were already on the installer's pages. */
export function visitSource(referrer: string | null, utm?: string | null): string | null {
  const own = referrer?.match(OWN);
  if (own) return /^\/(p|design|book)(\/|$)/.test(own[2] ?? "") ? null : "Storage Network";
  let host = "";
  try {
    host = new URL(referrer || utm || "").hostname;
  } catch {
    // A campaign tag is a word, not an address: "facebook", "ig"
    const tag = (referrer ? "" : (utm ?? "")).trim().toLowerCase();
    if (!tag) return DIRECT;
    if (tag === "fb" || tag === "ig") return tag === "fb" ? "Facebook" : "Instagram";
    host = tag.includes(".") ? tag : `${tag}.com`;
    return HOSTS.find(([re]) => re.test(host))?.[1] ?? tag;
  }
  host = host.replace(/^www\./, "").toLowerCase();
  return HOSTS.find(([re]) => re.test(host))?.[1] ?? host;
}

/** Opened on a phone, by the browser's own description. */
export const onPhone = (ua: string | null) => /mobile|iphone|android/i.test(ua ?? "") && !/ipad|tablet/i.test(ua ?? "");
export const isRobot = (ua: string | null) => isBot(ua);

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
/** The US calendar day, "YYYY-MM-DD" */
export const dayKey = (at: string | Date) => dayFormat.format(typeof at === "string" ? new Date(at) : at);

export function shiftDay(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function top(names: (string | null | undefined)[]): { name: string; visits: number }[] {
  const n = new Map<string, number>();
  for (const name of names) if (name) n.set(name, (n.get(name) ?? 0) + 1);
  return [...n].map(([name, visits]) => ({ name, visits })).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));
}

export function summarizeVisits(all: Visit[], days: PeriodDays, today: string): VisitSummary {
  const first = shiftDay(today, 1 - days);
  const firstBefore = shiftDay(first, -days);
  const keyed = all.map((v) => ({ ...v, day: dayKey(v.at) }));
  const now = keyed.filter((v) => v.day >= first && v.day <= today);

  const perDay = new Map<string, number>();
  for (const v of now) perDay.set(v.day, (perDay.get(v.day) ?? 0) + 1);
  const step = days === 90 ? 7 : 1;
  const bars: VisitSummary["bars"] = [];
  // Count back from today, so the last bar is always a full week
  for (let end = today; end >= first; end = shiftDay(end, -step)) {
    const start = shiftDay(end, 1 - step);
    const from = start < first ? first : start;
    let visits = 0;
    for (let d = from; d <= end; d = shiftDay(d, 1)) visits += perDay.get(d) ?? 0;
    bars.unshift({ from, to: end, visits });
  }

  return {
    visits: now.length,
    before: keyed.filter((v) => v.day >= firstBefore && v.day < first).length,
    profile: now.filter((v) => v.page === "profile").length,
    designer: now.filter((v) => v.page === "designer").length,
    bars,
    sources: top(now.map((v) => visitSource(v.referrer, v.utm))),
    cities: top(now.map((v) => v.city)),
    phones: now.filter((v) => v.phone).length,
  };
}

// ── Quotes ──────────────────────────────────────────────────────────────

export interface QuoteRow {
  status: string;
  source: string | null;
  deposit_paid: boolean | null;
  viewed_at: string | null;
  last_step_reached: string | null;
  estimated_price: number | null;
  created_at: string;
  address_city: string | null;
  delivery_address_city: string | null;
  city: string | null;
}

export interface QuoteSummary {
  quotes: number;
  opened: number;
  booked: number;
  /** Quotes customers started themselves on the installer's page */
  online: number;
}

export const isBooked = (q: QuoteRow) => q.deposit_paid === true || ["paid", "completed", "payment_pending"].includes(q.status);
// Customers who design their own rack have seen their price already
const isOpened = (q: QuoteRow) => isBooked(q) || !!q.viewed_at || q.source !== "installer_manual";

export function summarizeQuotes(all: QuoteRow[], days: PeriodDays, today: string): QuoteSummary {
  const first = shiftDay(today, 1 - days);
  const rows = all.filter((q) => q.status !== "waitlisted" && dayKey(q.created_at) >= first);
  return {
    quotes: rows.length,
    opened: rows.filter(isOpened).length,
    booked: rows.filter(isBooked).length,
    online: rows.filter((q) => q.source !== "installer_manual").length,
  };
}

/** Quotes a customer has opened and can still book. */
export function waitingQuotes(all: QuoteRow[]): { count: number; amount: number } {
  const rows = all.filter((q) => q.status === "pending_payment" && !isBooked(q) && (q.viewed_at || q.last_step_reached));
  return { count: rows.length, amount: rows.reduce((n, q) => n + (Number(q.estimated_price) || 0), 0) };
}

/** Towns with the most booked jobs. */
export function jobTowns(all: QuoteRow[]): { name: string; jobs: number }[] {
  const n = new Map<string, { name: string; jobs: number }>();
  for (const q of all) {
    const name = (q.delivery_address_city || q.address_city || q.city || "").trim().replace(/\s+/g, " ");
    if (!name || !isBooked(q)) continue;
    const key = name.toLowerCase();
    const row = n.get(key) ?? { name: key.replace(/(^|[\s-])\S/g, (c) => c.toUpperCase()), jobs: 0 };
    row.jobs += 1;
    n.set(key, row);
  }
  return [...n.values()].sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name));
}
