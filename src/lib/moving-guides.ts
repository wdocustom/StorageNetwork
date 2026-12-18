// ═══════════════════════════════════════════════════════════════════════════
// Moving guides (/moving-guides/<market>/<guide>): the pure parts of the
// engine that writes them. Markets, topics, the tote estimate, the tokens
// prose may use for live data, and the quality gate every article passes
// before it's published. No database or AI here, so it's all testable.
//
// Prose never carries a price or a count that can go stale: it uses tokens
// ({{from_price}}) that the page fills in from live data on every request,
// and the price tables, operators and booking links are live blocks.
// ═══════════════════════════════════════════════════════════════════════════

export const GUIDES_PATH = "/moving-guides";

// ── Markets ──────────────────────────────────────────────────────────────

/** A city at least one live rental business delivers to. */
export interface CoveredCity {
  slug: string;
  city: string;
  stateCode: string;
  lat: number;
  lng: number;
  /** Its ZIPs a business delivers to */
  coveredZips: number;
  /** All of its ZIPs */
  totalZips: number;
  /** Slugs of the businesses delivering there */
  businesses: string[];
  /** A business is based here */
  home: boolean;
}

/** A hub city plus the small covered towns around it: one set of guides. */
export interface Market {
  slug: string;
  city: string;
  stateCode: string;
  lat: number;
  lng: number;
  /** Hub first, then nearby covered towns, nearest first */
  covers: string[];
  nearby: { slug: string; city: string; stateCode: string; miles: number }[];
  businesses: string[];
  /** Covered ZIPs across the market: how big it is */
  weight: number;
}

const HUB_SPACING_MI = 12;
const OWN_MARKET_ZIPS = 3;
const ATTACH_MI = 45;
const MAX_MARKETS = 60;

export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Group covered cities into markets. A hub is a city a business is based
 * in, or one with 2+ covered ZIPs, at least 12 miles from a bigger hub
 * (3+ covered ZIPs: a hub however close).
 * Every other covered town joins the nearest hub within 45 miles, so
 * one-ZIP towns are mentioned in a real article instead of getting thin
 * pages of their own.
 */
export function planMarkets(cities: CoveredCity[]): Market[] {
  const ranked = [...cities].sort(
    (a, b) => Number(b.home) - Number(a.home) || b.coveredZips - a.coveredZips || b.totalZips - a.totalZips || a.slug.localeCompare(b.slug),
  );
  const hubs: Market[] = [];
  for (const c of ranked) {
    if (hubs.length >= MAX_MARKETS) break;
    if (!c.home && c.coveredZips < 2) continue;
    // Suburbs with 3+ covered ZIPs are searched by name: they get their own guides
    if (c.coveredZips < OWN_MARKET_ZIPS && hubs.some((h) => milesBetween(h, c) < HUB_SPACING_MI)) continue;
    hubs.push({ slug: c.slug, city: c.city, stateCode: c.stateCode, lat: c.lat, lng: c.lng, covers: [c.slug], nearby: [], businesses: [...c.businesses], weight: c.coveredZips });
  }
  for (const c of ranked) {
    if (hubs.some((h) => h.slug === c.slug)) continue;
    let best: Market | null = null;
    let bestMi = Infinity;
    for (const h of hubs) {
      const mi = milesBetween(h, c);
      // Prefer a hub a business it shares delivers to
      const shares = c.businesses.some((b) => h.businesses.includes(b));
      const score = shares ? mi : mi + 15;
      if (mi <= ATTACH_MI && score < bestMi) {
        best = h;
        bestMi = score;
      }
    }
    if (!best) continue;
    best.nearby.push({ slug: c.slug, city: c.city, stateCode: c.stateCode, miles: Math.round(milesBetween(best, c)) });
    best.weight += c.coveredZips;
    for (const b of c.businesses) if (!best.businesses.includes(b)) best.businesses.push(b);
  }
  for (const h of hubs) {
    h.nearby.sort((a, b) => a.miles - b.miles || a.city.localeCompare(b.city));
    h.covers = [h.slug, ...h.nearby.map((n) => n.slug)];
  }
  return hubs.sort((a, b) => b.weight - a.weight || a.slug.localeCompare(b.slug));
}

// ── Topics ───────────────────────────────────────────────────────────────

export type TopicKind = "pillar" | "how-many" | "vs-boxes" | "checklist" | "season" | "route";

export interface GuidePlan {
  market: string;
  slug: string;
  kind: TopicKind;
  /** What the article is about, for the writer */
  brief: string;
  /** For route guides: the other market */
  destination?: string;
  season?: Season;
  /** Lower is written first */
  priority: number;
}

export type Season = "winter" | "spring" | "summer" | "fall";

/** The season a move booked three weeks from `now` lands in. */
export function upcomingSeason(now: Date): Season {
  const m = new Date(now.getTime() + 21 * 86400000).getUTCMonth();
  return m === 11 || m <= 1 ? "winter" : m <= 4 ? "spring" : m <= 7 ? "summer" : "fall";
}

const TIER: Record<TopicKind, number> = { pillar: 0, "how-many": 1, "vs-boxes": 2, season: 3, checklist: 4, route: 5 };

/** Every guide each market should have, most valuable first. */
export function planGuides(markets: Market[], now: Date): GuidePlan[] {
  const season = upcomingSeason(now);
  const plans: GuidePlan[] = [];
  for (const m of markets) {
    const p = (kind: TopicKind, slug: string, brief: string, extra: Partial<GuidePlan> = {}) =>
      plans.push({ market: m.slug, slug, kind, brief, priority: TIER[kind] * 1000 - Math.min(m.weight, 999), ...extra });
    p("pillar", "moving-tote-rentals", `The complete guide to renting moving totes in ${m.city}: how delivery and pickup work, who delivers, what packages fit which home, booking ahead.`);
    p("how-many", "how-many-moving-totes", `How many moving totes a move in ${m.city} needs, by home size, with how to pick the right local package.`);
    p("vs-boxes", "moving-totes-vs-cardboard-boxes", `Plastic rental totes versus cardboard boxes for a move in ${m.city}: effort, protection, waste, stacking, cost thinking.`);
    if (m.weight >= 3) {
      p("season", `moving-in-${season}`, `Moving in ${m.city} in ${season}: timing, weather-proofing what you pack, scheduling delivery and pickup.`, { season });
      p("checklist", "moving-checklist", `A week-by-week moving checklist for ${m.city}, built around tote delivery and pickup.`);
    }
    if (m.weight >= 5) {
      const routes = markets
        .filter((o) => o.slug !== m.slug && o.businesses.some((b) => m.businesses.includes(b)) && milesBetween(m, o) >= 20 && milesBetween(m, o) <= 150)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 2);
      for (const o of routes) {
        p("route", `moving-to-${o.slug}`, `Moving from ${m.city} to ${o.city}, ${o.stateCode} (about ${Math.round(milesBetween(m, o))} miles) with rental totes: one business delivers at both ends.`, {
          destination: o.slug,
        });
      }
    }
  }
  return plans.sort((a, b) => a.priority - b.priority || a.market.localeCompare(b.market) || a.slug.localeCompare(b.slug));
}

// ── Tote estimate ────────────────────────────────────────────────────────

export const HOME_SIZES = [
  { id: "studio", label: "Studio", totes: 15 },
  { id: "1br", label: "1 bedroom", totes: 20 },
  { id: "2br", label: "2 bedrooms", totes: 30 },
  { id: "3br", label: "3 bedrooms", totes: 45 },
  { id: "4br", label: "4 bedrooms", totes: 60 },
  { id: "5br", label: "5+ bedrooms", totes: 75 },
] as const;

export type HomeSize = (typeof HOME_SIZES)[number]["id"];

export const isHomeSize = (x: unknown): x is HomeSize => HOME_SIZES.some((h) => h.id === x);

/** Totes for a home: the size's baseline, plus a full garage or basement, plus a heavy kitchen or book collection. */
export function toteEstimate(size: HomeSize, extras: { garage?: boolean; heavy?: boolean } = {}): number {
  const base = HOME_SIZES.find((h) => h.id === size)!.totes;
  return base + (extras.garage ? 10 : 0) + (extras.heavy ? 5 : 0);
}

/** The smallest package that holds `totes`, else the biggest. */
export function pickPackage<P extends { toteCount: number }>(packages: P[], totes: number): P | null {
  if (!packages.length) return null;
  const sorted = [...packages].sort((a, b) => a.toteCount - b.toteCount);
  return sorted.find((p) => p.toteCount >= totes) ?? sorted[sorted.length - 1];
}

// ── Article shape and tokens ─────────────────────────────────────────────

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface GuideDraft {
  title: string;
  metaDescription: string;
  intro: string;
  sections: GuideSection[];
  faq: { q: string; a: string }[];
}

/** Placeholders prose may use; the page fills them from live data. */
export const GUIDE_TOKENS = ["city", "from_price", "operator"] as const;
export type GuideToken = (typeof GUIDE_TOKENS)[number];

export function fillTokens(text: string, values: Record<GuideToken, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (all, k: string) => ((GUIDE_TOKENS as readonly string[]).includes(k) ? values[k as GuideToken] : ""));
}

export function draftText(d: GuideDraft): string {
  return [d.title, d.metaDescription, d.intro, ...d.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]), ...d.faq.flatMap((f) => [f.q, f.a])].join("\n");
}

const words = (s: string) => s.toLowerCase().replace(/\{\{[^}]*\}\}/g, " ").match(/[a-z0-9']+/g) ?? [];

// ── Quality gate ─────────────────────────────────────────────────────────

/** Filler that marks text as machine-written. */
export const BANNED_PHRASES = [
  "look no further",
  "in today's fast-paced",
  "fast-paced world",
  "nestled",
  "bustling",
  "vibrant",
  "hidden gem",
  "delve",
  "tapestry",
  "game-changer",
  "game changer",
  "unlock the",
  "elevate your",
  "seamless",
  "embark",
  "navigating the",
  "in conclusion",
  "it's important to note",
  "whether you're a",
  "rest assured",
  "hassle-free",
  "stress-free",
];

export interface QualityReport {
  ok: boolean;
  score: number;
  words: number;
  issues: string[];
}

/** 5-word shingles, for near-duplicate checks between sibling guides. */
export function shingles(text: string, n = 5): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}

export function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return hit / Math.min(a.size, b.size);
}

/**
 * Checks a draft before it's published. Hard failures: prices or numbers
 * written in prose (they'd go stale; use tokens), links, phone numbers,
 * unknown tokens, business names that aren't ours to mention, the city
 * missing, too short, filler, or too close to a sibling guide.
 */
export function checkDraft(
  d: GuideDraft,
  ctx: { city: string; allowedNames: string[]; siblings?: Set<string>[]; minWords?: number },
): QualityReport {
  const issues: string[] = [];
  const text = draftText(d);
  const lower = text.toLowerCase();
  const n = words(text).length;
  const minWords = ctx.minWords ?? 700;

  if (n < minWords) issues.push(`too short: ${n} words (min ${minWords})`);
  if (n > 2600) issues.push(`too long: ${n} words`);
  if (d.sections.length < 4) issues.push(`only ${d.sections.length} sections`);
  if (d.faq.length < 3) issues.push(`only ${d.faq.length} FAQs`);
  if (d.sections.some((s) => !s.heading.trim() || !s.paragraphs.length)) issues.push("empty section");
  if (d.title.length > 75 || d.title.length < 20) issues.push(`title length ${d.title.length}`);
  if (d.metaDescription.length > 170 || d.metaDescription.length < 90) issues.push(`meta description length ${d.metaDescription.length}`);

  const city = ctx.city.toLowerCase();
  const mentions = lower.split(city).length - 1 + (lower.match(/\{\{\s*city\s*\}\}/g)?.length ?? 0);
  if (mentions < 3) issues.push(`city named ${mentions} times`);
  if (!d.title.toLowerCase().includes(city) && !/\{\{\s*city\s*\}\}/.test(d.title)) issues.push("city not in title");

  if (/\$\s?\d|\d+\s?(dollars|bucks)\b/i.test(text)) issues.push("price written in prose");
  if (/https?:\/\/|www\.|\.com\b|\.app\b/i.test(text)) issues.push("link in prose");
  if (/\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/.test(text)) issues.push("phone number");
  if (/\b\d{1,3}(\.\d+)?\s?%/.test(text)) issues.push("percentage statistic");
  if (/\b\d(\.\d)?\s?(-|\s)?stars?\b|\b\d+\s(finished |completed )?(rentals|reviews|moves)\b/i.test(text)) issues.push("rating or rental count in prose");
  for (const m of text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) {
    if (!(GUIDE_TOKENS as readonly string[]).includes(m[1])) issues.push(`unknown token {{${m[1]}}}`);
  }
  if (/\{[^{}]*\}/.test(text.replace(/\{\{[^{}]*\}\}/g, ""))) issues.push("stray braces");

  // Business-like names (Capitalized words + a business suffix) must be ours
  const allowed = ctx.allowedNames.map((x) => x.toLowerCase());
  // (prose only: headings and titles are often in Title Case)
  const prose = [d.intro, ...d.sections.flatMap((x) => [...x.paragraphs, ...(x.bullets ?? [])]), ...d.faq.flatMap((f) => [f.q, f.a])].join("\n");
  for (const m of prose.matchAll(/\b((?:[A-Z][\w&'-]+\s){1,3}(?:Moving|Movers|Storage|Rentals?|Totes?|Boxes|Company|Co\.|LLC|Inc\.?))\b/g)) {
    const name = m[1].toLowerCase();
    if (name.split(/\s+/).length < 2) continue;
    if (/^(the|a|an|your|our|their|moving|plastic|rental|rent|storage|reusable|these|those|why|how|what|when|with|for|and|or|no|more|fewer|extra|local)\s/.test(name)) continue;
    if (allowed.some((a) => a.includes(name) || name.includes(a)) || name.startsWith("storage network")) continue;
    issues.push(`unknown business: ${m[1]}`);
  }

  for (const p of BANNED_PHRASES) if (lower.includes(p)) issues.push(`filler: "${p}"`);

  const mine = shingles(text);
  let worst = 0;
  for (const s of ctx.siblings ?? []) worst = Math.max(worst, overlap(mine, s));
  if (worst > 0.3) issues.push(`near-duplicate of a sibling guide (${Math.round(worst * 100)}% overlap)`);

  // Score: start at 100, lose points for soft signals
  let score = 100 - issues.length * 20;
  const longParas = d.sections.flatMap((s) => s.paragraphs).filter((p) => words(p).length > 120).length;
  score -= longParas * 3;
  score -= Math.round(worst * 20);
  if (!d.sections.some((s) => s.bullets?.length)) score -= 5;
  score = Math.max(0, Math.min(100, score));
  return { ok: issues.length === 0, score, words: n, issues };
}

/** A short, stable hash of a JSON-able value (FNV-1a, hex). */
export function stableHash(value: unknown): string {
  const s = JSON.stringify(value, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export const guidePath = (market: string, slug?: string) => (slug ? `${GUIDES_PATH}/${market}/${slug}` : `${GUIDES_PATH}/${market}`);

/** Booking link with attribution back to the guide. */
export function bookingLink(storefrontUrl: string, guideSlug: string, campaign: string): string {
  const u = new URL(storefrontUrl);
  u.searchParams.set("utm_source", "storage-network");
  u.searchParams.set("utm_medium", "guide");
  u.searchParams.set("utm_campaign", campaign);
  u.searchParams.set("utm_content", guideSlug);
  return u.toString();
}
