// ═══════════════════════════════════════════════════════════════════════════
// Success stories: how a tote rental business grew, by the numbers. Pure:
// the page loader fetches snapshots and counts, this shapes what's shown.
//
// Before: where it started (the signup snapshot, and social numbers we
// recorded by hand). Week by week: the weekly snapshots. Now: live totals.
// Outreach is counts by kind only: never names of people or realtors.
// ═══════════════════════════════════════════════════════════════════════════

import type { PeriodNumbers, SnapshotMetrics } from "./business-snapshots";

export type StoryStatus = "draft" | "published";
export type ImageStage = "before" | "during" | "after";
export const IMAGE_STAGES: ImageStage[] = ["before", "during", "after"];
export const STAGE_LABEL: Record<ImageStage, string> = { before: "Before", during: "Along the way", after: "Now" };

export interface StoryImage {
  url: string;
  caption: string;
  stage: ImageStage;
}

export interface StoryRow {
  id: string;
  business_id: string;
  slug: string;
  status: StoryStatus;
  headline: string;
  summary: string;
  body: string;
  before_note: string;
  quote: string;
  quote_by: string;
  social_url: string | null;
  images: StoryImage[];
  published_at: string | null;
  updated_at: string;
}

/** Social numbers recorded by hand (a "manual" snapshot) */
export interface SocialNumbers {
  followers?: number;
  following?: number;
  posts?: number;
  note?: string;
}

export interface SnapshotRow {
  kind: "signup" | "weekly" | "manual";
  period_start: string;
  period_end: string;
  metrics: unknown;
}

export interface OutreachCounts {
  /** Contacts by kind (realtor, mover, apartment...), and how many were reached */
  contacts: Record<string, { total: number; reached: number; partners: number }>;
  maxAgentsFound: number;
  maxAgentsContacted: number;
  maxPostsFound: number;
  maxPostsAnswered: number;
}

export interface WeekPoint {
  start: string;
  bookings: number;
  visitors: number;
  bookedCents: number;
}

export interface StoryView {
  startedOn: string;
  weeksIn: number;
  before: { social: SocialNumbers | null; socialOn: string | null; bookings: number; bookedCents: number };
  now: {
    social: SocialNumbers | null;
    socialOn: string | null;
    bookings: number;
    bookedCents: number;
    visitors: number;
    reviews: number;
    avgRating: number | null;
    requests: number;
  };
  weeks: WeekPoint[];
  bookingSources: Array<{ source: string; count: number }>;
  visitSources: Array<{ source: string; count: number }>;
  outreach: OutreachCounts;
}

export const CONTACT_KIND_LABEL: Record<string, string> = {
  realtor: "Realtors",
  apartment: "Apartment communities",
  mover: "Moving companies",
  storage: "Storage facilities",
  school: "Schools and colleges",
  customer: "Past customers",
  other: "Other local businesses",
};

export const SOURCE_LABEL: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  google: "Google",
  bing: "Bing",
  storage_network: "Storage Network",
  email: "Email",
  other_site: "Other websites",
  direct: "Direct or word of mouth",
  realtor: "Realtor partners",
  referral: "Referrals",
};

const isMetrics = (m: unknown): m is SnapshotMetrics => !!m && typeof m === "object" && "totals" in m && "period" in m;

function social(m: unknown): SocialNumbers | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const s: SocialNumbers = { followers: num(o.followers), following: num(o.following), posts: num(o.posts), note: typeof o.note === "string" ? o.note : undefined };
  return s.followers === undefined && s.posts === undefined && s.following === undefined ? null : s;
}

const sorted = (m: Record<string, number>) =>
  Object.entries(m)
    .filter(([, n]) => n > 0)
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count);

/** Shape a business's numbers into the story. `live` is today's totals. */
export function storyView(input: { createdAt: string; snapshots: SnapshotRow[]; live: PeriodNumbers; outreach: OutreachCounts; today: string }): StoryView {
  const snaps = [...input.snapshots].sort((a, b) => a.period_start.localeCompare(b.period_start));
  const signup = snaps.find((s) => s.kind === "signup");
  const startedOn = signup?.period_start ?? input.createdAt.slice(0, 10);
  const manual = snaps.filter((s) => s.kind === "manual" && social(s.metrics));
  const first = manual[0];
  const last = manual.length > 1 ? manual[manual.length - 1] : null;
  const signupTotals = signup && isMetrics(signup.metrics) ? signup.metrics.totals : null;
  const weeksIn = Math.max(0, Math.floor((Date.parse(input.today) - Date.parse(startedOn)) / (7 * 86400000)));

  return {
    startedOn,
    weeksIn,
    before: {
      social: first ? social(first.metrics) : null,
      socialOn: first?.period_start ?? null,
      bookings: signupTotals?.bookings ?? 0,
      bookedCents: signupTotals?.bookedCents ?? 0,
    },
    now: {
      social: last ? social(last.metrics) : null,
      socialOn: last?.period_start ?? null,
      bookings: input.live.bookings,
      bookedCents: input.live.bookedCents,
      visitors: input.live.visitors,
      reviews: input.live.reviews,
      avgRating: input.live.avgRating,
      requests: input.live.requests,
    },
    weeks: snaps
      .filter((s) => s.kind === "weekly" && isMetrics(s.metrics) && s.period_start >= startedOn)
      .map((s) => {
        const p = (s.metrics as SnapshotMetrics).period;
        return { start: s.period_start, bookings: p.bookings, visitors: p.visitors, bookedCents: p.bookedCents };
      }),
    bookingSources: sorted(input.live.bookingsBySource),
    visitSources: sorted(input.live.visitsBySource),
    outreach: input.outreach,
  };
}

/** Outreach from contact and MAX lead rows: counts only */
export function outreachCounts(
  contacts: Array<{ kind: string; stage: string }>,
  maxLeads: Array<{ kind: string; status: string }>
): OutreachCounts {
  const byKind: OutreachCounts["contacts"] = {};
  for (const c of contacts) {
    const k = (byKind[c.kind] ??= { total: 0, reached: 0, partners: 0 });
    k.total++;
    if (c.stage !== "lead") k.reached++;
    if (c.stage === "partner") k.partners++;
  }
  const reachedLead = (s: string) => s === "contacted" || s === "converted";
  return {
    contacts: byKind,
    maxAgentsFound: maxLeads.filter((l) => l.kind === "listing_agent").length,
    maxAgentsContacted: maxLeads.filter((l) => l.kind === "listing_agent" && reachedLead(l.status)).length,
    maxPostsFound: maxLeads.filter((l) => l.kind === "moving_post").length,
    maxPostsAnswered: maxLeads.filter((l) => l.kind === "moving_post" && reachedLead(l.status)).length,
  };
}

/** URL-safe story slug from a business slug or name */
export function storySlug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Only http(s) links to Instagram, Facebook or TikTok */
export function socialLink(url: string | null | undefined): { href: string; platform: "Instagram" | "Facebook" | "TikTok" } | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    if (h === "instagram.com") return { href: u.toString(), platform: "Instagram" };
    if (h === "facebook.com" || h === "m.facebook.com" || h === "fb.com") return { href: u.toString(), platform: "Facebook" };
    if (h === "tiktok.com") return { href: u.toString(), platform: "TikTok" };
    return null;
  } catch {
    return null;
  }
}

/** Story body: blank lines separate paragraphs */
export const paragraphs = (body: string) =>
  body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
