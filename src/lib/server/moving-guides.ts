import "server-only";
import { generateObject } from "ai";
import { z } from "zod";
import { describeAIError, getChatModel, getFallbackModel, hasChatProvider, GEMINI_MODEL } from "@/lib/ai-provider";
import { getServiceClient } from "@/lib/supabase-server";
import { submitToIndexNow } from "@/lib/server/indexnow";
import {
  businessesForCity,
  coveredCities,
  resolveToteRentalCity,
  reviewsForCity,
  type CityRentalBusiness,
} from "@/lib/server/tote-rental-cities";
import {
  checkDraft,
  draftText,
  guidePath,
  GUIDES_PATH,
  HOME_SIZES,
  milesBetween,
  planGuides,
  planMarkets,
  shingles,
  stableHash,
  type GuideDraft,
  type GuidePlan,
  type Market,
  type QualityReport,
  type Season,
} from "@/lib/moving-guides";
import { matchWaitingLeads } from "@/lib/server/moving-guide-leads";

// ═══════════════════════════════════════════════════════════════════════════
// The moving-guide engine. Each run (hourly, from the cron):
//   1. Works out the markets from where live rental businesses deliver.
//   2. Retires guides whose market lost coverage (noindex, waitlist form),
//      and brings them back when coverage returns.
//   3. Writes the next most valuable missing guide, if today's cap allows:
//      a fact sheet from live data → the AI writer → the quality gate
//      (one retry with the gate's notes) → published or rejected.
//   4. Rewrites one guide whose facts changed or that's gone stale.
//   5. Routes waiting leads whose ZIP a business now delivers to.
//   6. Tells search engines (IndexNow) what changed.
// The admin page turns it off, sets the daily cap, and runs it on demand.
// ═══════════════════════════════════════════════════════════════════════════

const BASE = "https://storage-network.app";
const db = () => getServiceClient();

// ── Fact sheet ───────────────────────────────────────────────────────────

export interface GuideFacts {
  plan: { kind: GuidePlan["kind"]; brief: string; destination?: string; season?: Season };
  market: { slug: string; city: string; stateCode: string; stateName: string; nearbyTowns: string[] };
  destination?: { city: string; stateCode: string; miles: number };
  businesses: {
    name: string;
    basedIn: string | null;
    basedHere: boolean;
    packages: { name: string; totes: number; description: string | null; rentalLengths: string[] }[];
    deliveryWindows: string[];
    bookAheadDays: number;
    finishedRentals: number;
    rating: { stars: number; reviews: number } | null;
  }[];
  reviews: { stars: number; quote: string }[];
  toteGuide: { home: string; totes: number }[];
}

const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

export function factsFor(plan: GuidePlan, market: Market, businesses: CityRentalBusiness[], reviews: { rating: number; body: string | null }[], destination?: Market): GuideFacts {
  const city = resolveToteRentalCity(market.slug);
  return {
    plan: { kind: plan.kind, brief: plan.brief, destination: plan.destination, season: plan.season },
    market: {
      slug: market.slug,
      city: market.city,
      stateCode: market.stateCode,
      stateName: city?.stateName ?? market.stateCode,
      nearbyTowns: market.nearby.slice(0, 12).map((n) => n.city),
    },
    destination: destination
      ? {
          city: destination.city,
          stateCode: destination.stateCode,
          miles: Math.round(milesBetween(market, destination)),
        }
      : undefined,
    businesses: businesses.slice(0, 4).map((b) => ({
      name: b.name,
      basedIn: b.homeCity,
      basedHere: b.local,
      packages: b.packages.map((p) => ({ name: p.name, totes: p.toteCount, description: p.description, rentalLengths: p.tiers.map((t) => span(t.duration_days)) })),
      deliveryWindows: b.timeWindows,
      bookAheadDays: b.minNoticeDays,
      finishedRentals: b.completedJobs,
      rating: b.rating ? { stars: b.rating.value, reviews: b.rating.count } : null,
    })),
    reviews: reviews
      .filter((r) => r.body && r.body.length > 20)
      .slice(0, 4)
      .map((r) => ({ stars: r.rating, quote: r.body!.slice(0, 300) })),
    toteGuide: HOME_SIZES.map((h) => ({ home: h.label, totes: h.totes })),
  };
}

/** What a rewrite depends on. Ratings and rental counts move daily and aren't in the prose, so they're left out. */
export function factsHash(f: GuideFacts): string {
  return stableHash({
    plan: f.plan,
    market: f.market,
    destination: f.destination,
    businesses: f.businesses.map((b) => ({ name: b.name, basedIn: b.basedIn, packages: b.packages, deliveryWindows: b.deliveryWindows, bookAheadDays: b.bookAheadDays })),
  });
}

// ── Writer ───────────────────────────────────────────────────────────────

const draftSchema = z.object({
  title: z.string().describe("50–70 characters, includes the city name"),
  metaDescription: z.string().describe("120–160 characters, includes the city name, no prices"),
  intro: z.string().describe("2–3 sentences that answer the reader's question right away"),
  sections: z
    .array(
      z.object({
        heading: z.string(),
        paragraphs: z.array(z.string()),
        bullets: z.array(z.string()).describe("Optional checklist items; empty array if none"),
      }),
    )
    .describe("5–7 sections"),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).describe("4–6 questions people in this city actually ask"),
});

const KIND_NOTES: Record<GuidePlan["kind"], string> = {
  pillar:
    "The main guide for this city. Cover how tote rental works start to finish (book, delivery, pack, move, unpack, pickup), who delivers here and from where, choosing a package by home size, rental length, booking ahead, and the nearby towns served. Mention each business by name.",
  "how-many":
    "Answer 'how many totes do I need' with the toteGuide table as the baseline (you may present it as a bulleted list), then adjust: full garage or basement (about 10 more), heavy kitchen or book collection (about 5 more), downsizing, kids' rooms. Then match the counts to the local packages by name and tote count.",
  "vs-boxes":
    "Compare rental totes with cardboard boxes honestly: assembly and tape, crushing when stacked, rain and snow, reuse and waste, moving-day speed, where boxes still win (long-term storage, shipping). Don't put numbers on box prices; say the rental cost is {{from_price}} and up.",
  season:
    "Moving in this season in this state: timing and demand, weather and what it means for packing and loading (speak generally about the season in this region, no temperatures or statistics), scheduling delivery and pickup around it, booking ahead.",
  checklist:
    "A week-by-week checklist (8 weeks out to the week after), with tote delivery and pickup slotted in at the right weeks. Use bullets for each week's tasks.",
  route:
    "A move between the market city and the destination city. Cover planning a move of this distance, packing so the same totes go door to door, timing delivery in one city and pickup in the other with the same business, and what to do on each end.",
};

function prompt(f: GuideFacts, feedback?: string[]): string {
  return `You write practical, specific moving guides for Storage Network, which lists local businesses that rent reusable plastic moving totes: they deliver clean totes before a move and pick them up after.

Write a guide. Topic: ${f.plan.brief}
${KIND_NOTES[f.plan.kind]}

FACTS (the only facts you may state about local businesses, packages and reviews):
${JSON.stringify(
  {
    market: f.market,
    destination: f.destination,
    season: f.plan.season,
    // Ratings and rental counts change daily and show live on the page: kept out of the prose
    businesses: f.businesses.map(({ finishedRentals: _f, rating: _r, ...b }) => b),
    reviews: f.reviews.map((r) => r.quote),
    toteGuide: f.toteGuide,
  },
  null,
  1,
)}

RULES
- Prices change, so never write a dollar amount or price. Where a price helps, write the token {{from_price}} (it becomes the lowest current price, like "$79"). Write it as "starting at {{from_price}}".
- Only these tokens exist: {{city}}, {{from_price}}, {{operator}} (the featured business's name). No other braces.
- Name only the businesses in FACTS. Never name other companies, movers, truck rentals or stores.
- Don't invent neighborhoods, streets, landmarks, events, laws, permits, weather numbers, statistics or percentages. Nearby towns from FACTS are fine.
- No links, URLs, phone numbers or email addresses.
- No ratings, star counts, review counts or rental counts: the page shows those live.
- About the totes themselves, say only that they're reusable, sturdy, plastic, stackable, lidded and cleaned between rentals. Don't claim attached or interlocking lids, sizes, weight limits, how high they stack, or that they nest.
- Headings in sentence case, not Title Case. Don't repeat the same table or list in two sections.
- Use package names and tote counts from FACTS exactly. Quote reviews only word for word, and only if given.
- Second person, plain, warm and direct. Short paragraphs (2–4 sentences). No filler, no hype, none of: "look no further", "nestled", "bustling", "vibrant", "seamless", "hassle-free", "stress-free", "delve", "embark", "in conclusion".
- Name ${f.market.city} naturally several times, including in the title.
- 900–1400 words in total.
${feedback?.length ? `\nYour previous draft was rejected for: ${feedback.join("; ")}. Fix all of these.` : ""}`;
}

async function draftOnce(f: GuideFacts, feedback?: string[]): Promise<{ draft: GuideDraft; model: string }> {
  const opts = { schema: draftSchema, prompt: prompt(f, feedback), temperature: 0.7, maxRetries: 1 };
  try {
    const { object } = await generateObject({ ...opts, model: getChatModel() });
    return { draft: clean(object), model: process.env.GOOGLE_GENERATIVE_AI_API_KEY ? GEMINI_MODEL : "groq" };
  } catch (err) {
    console.error("[guides] primary writer failed:", describeAIError(err));
    const fallback = getFallbackModel();
    if (!fallback) throw err;
    const { object } = await generateObject({ ...opts, model: fallback });
    return { draft: clean(object), model: "groq" };
  }
}

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s—\s/g, ", ").trim();

function clean(d: z.infer<typeof draftSchema>): GuideDraft {
  return {
    title: tidy(d.title),
    metaDescription: tidy(d.metaDescription),
    intro: tidy(d.intro),
    sections: d.sections
      .map((s) => ({ heading: tidy(s.heading), paragraphs: s.paragraphs.map(tidy).filter(Boolean), bullets: (s.bullets ?? []).map(tidy).filter(Boolean) }))
      .filter((s) => s.heading && (s.paragraphs.length || s.bullets.length)),
    faq: d.faq.map((x) => ({ q: tidy(x.q), a: tidy(x.a) })).filter((x) => x.q && x.a),
  };
}

/** Write, check, and retry once with the gate's notes. */
export async function writeGuide(f: GuideFacts, siblings: Set<string>[]): Promise<{ draft: GuideDraft; report: QualityReport; model: string }> {
  const ctx = { city: f.market.city, allowedNames: f.businesses.map((b) => b.name), siblings };
  let { draft, model } = await draftOnce(f);
  let report = checkDraft(draft, ctx);
  if (!report.ok) {
    ({ draft, model } = await draftOnce(f, report.issues));
    report = checkDraft(draft, ctx);
  }
  return { draft, report, model };
}

// ── Engine run ───────────────────────────────────────────────────────────

export interface EngineSettings {
  enabled: boolean;
  daily_cap: number;
  refresh_days: number;
  last_run_at: string | null;
  last_run: RunSummary | null;
}

export interface RunSummary {
  at: string;
  markets: number;
  planned: number;
  published: string[];
  refreshed: string[];
  rejected: { path: string; issues: string[] }[];
  retired: string[];
  revived: string[];
  leadsRouted: number;
  /** Guides imported from the seed file (written ahead of time, same gate) */
  seeded: string[];
  errors: string[];
  skipped?: string;
}

export async function engineSettings(): Promise<EngineSettings> {
  const { data } = await db().from("seo_engine_settings").select("enabled, daily_cap, refresh_days, last_run_at, last_run").eq("id", 1).maybeSingle();
  return (data as EngineSettings | null) ?? { enabled: true, daily_cap: 3, refresh_days: 90, last_run_at: null, last_run: null };
}

type Row = {
  id: string;
  market_slug: string;
  slug: string;
  topic: string;
  status: "draft" | "published" | "rejected" | "retired";
  facts_hash: string;
  attempts: number;
  published_at: string | null;
  refreshed_at: string | null;
  updated_at: string;
};

const DAY = 86400000;

/** Sibling texts to stay distinct from: the same topic elsewhere, and this market's other guides. */
async function siblingsFor(plan: GuidePlan): Promise<Set<string>[]> {
  const { data } = await db()
    .from("seo_guides")
    .select("market_slug, slug, topic, title, meta_description, intro, sections, faq")
    .eq("status", "published")
    .or(`topic.eq.${plan.kind},market_slug.eq.${plan.market}`)
    .limit(30);
  return ((data ?? []) as { market_slug: string; slug: string; title: string; meta_description: string; intro: string; sections: GuideDraft["sections"]; faq: GuideDraft["faq"] }[])
    .filter((r) => !(r.market_slug === plan.market && r.slug === plan.slug))
    .map((r) => shingles(draftText({ title: r.title, metaDescription: r.meta_description, intro: r.intro, sections: r.sections, faq: r.faq })));
}

async function marketFacts(plan: GuidePlan, markets: Market[]): Promise<GuideFacts | null> {
  const market = markets.find((m) => m.slug === plan.market);
  const city = resolveToteRentalCity(plan.market);
  if (!market || !city) return null;
  const businesses = await businessesForCity(city);
  if (!businesses.length) return null;
  const reviews = await reviewsForCity(city, businesses, 8).catch(() => []);
  const destination = plan.destination ? markets.find((m) => m.slug === plan.destination) : undefined;
  return factsFor(plan, market, businesses, reviews, destination);
}

/** Write (or rewrite) one guide and save it. Returns the outcome. */
async function produce(plan: GuidePlan, markets: Market[], existing: Row | undefined): Promise<{ status: "published" | "rejected" | "skipped"; issues?: string[] }> {
  const facts = await marketFacts(plan, markets);
  if (!facts) return { status: "skipped" };
  const market = markets.find((m) => m.slug === plan.market)!;
  const { draft, report, model } = await writeGuide(facts, await siblingsFor(plan));
  const now = new Date().toISOString();
  const wasLive = existing?.status === "published" || existing?.status === "retired";
  const base = {
    market_slug: plan.market,
    slug: plan.slug,
    topic: plan.kind,
    covers: market.covers,
    facts,
    facts_hash: factsHash(facts),
    quality: report,
    model,
    attempts: (existing?.attempts ?? 0) + 1,
    updated_at: now,
  };
  const content = { title: draft.title, meta_description: draft.metaDescription, intro: draft.intro, sections: draft.sections, faq: draft.faq };
  let row: Record<string, unknown>;
  if (report.ok) {
    row = { ...base, ...content, status: "published", published_at: existing?.published_at ?? now, refreshed_at: now, retired_at: null, attempts: 0 };
  } else if (wasLive) {
    // A failed rewrite keeps the published text; note why, try again later
    row = { quality: { ...report, keptPrevious: true }, updated_at: now, attempts: base.attempts };
  } else {
    row = { ...base, ...content, status: "rejected" };
  }
  const q = existing ? db().from("seo_guides").update(row).eq("id", existing.id) : db().from("seo_guides").insert(row);
  const { error } = await q;
  if (error) throw new Error(`save ${plan.market}/${plan.slug}: ${error.message}`);
  return report.ok ? { status: "published" } : { status: "rejected", issues: report.issues };
}

/**
 * Guides written ahead of time (moving-guide-seed.json: same writer, same
 * quality gate, from a business's real packages and coverage), published
 * on the first run after they ship. Rows already in the table are left
 * alone, so the import is idempotent; empty the file once it's imported.
 */
async function importSeed(now: Date): Promise<string[]> {
  const seed = (await import("./moving-guide-seed.json")).default as unknown as (Record<string, unknown> & { market_slug: string; slug: string })[];
  if (!seed.length) return [];
  const { data, error } = await db().from("seo_guides").select("market_slug, slug").limit(5000);
  if (error) throw new Error(error.message);
  const have = new Set((data ?? []).map((r) => `${r.market_slug}/${r.slug}`));
  const at = now.toISOString();
  const rows = seed
    .filter((r) => !have.has(`${r.market_slug}/${r.slug}`))
    .map((r) => ({ ...r, status: "published", published_at: at, refreshed_at: at, attempts: 0, updated_at: at }));
  const done: string[] = [];
  for (let i = 0; i < rows.length; i += 10) {
    const chunk = rows.slice(i, i + 10);
    const { error: e } = await db().from("seo_guides").upsert(chunk, { onConflict: "market_slug,slug", ignoreDuplicates: true });
    if (e) throw new Error(e.message);
    done.push(...chunk.map((r) => guidePath(r.market_slug, r.slug)));
  }
  return done;
}

export async function runGuideEngine(opts: { force?: boolean; maxNew?: number; maxRefresh?: number; now?: Date } = {}): Promise<RunSummary> {
  const now = opts.now ?? new Date();
  const summary: RunSummary = { at: now.toISOString(), markets: 0, planned: 0, published: [], refreshed: [], rejected: [], retired: [], revived: [], leadsRouted: 0, seeded: [], errors: [] };
  const settings = await engineSettings();
  try {
    summary.seeded = await importSeed(now);
  } catch (err) {
    summary.errors.push(`seed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (summary.seeded.length) await submitToIndexNow([GUIDES_PATH, ...summary.seeded].map((p) => `${BASE}${p}`));
  if (!settings.enabled && !opts.force) {
    if (summary.seeded.length) await db().from("seo_engine_settings").update({ last_run_at: summary.at, last_run: summary }).eq("id", 1);
    return { ...summary, skipped: "turned off" };
  }

  const markets = planMarkets(await coveredCities());
  const plans = planGuides(markets, now);
  summary.markets = markets.length;
  summary.planned = plans.length;
  const planKey = (m: string, s: string) => `${m}/${s}`;
  const planned = new Map(plans.map((p) => [planKey(p.market, p.slug), p]));

  const { data: rowsData, error } = await db()
    .from("seo_guides")
    .select("id, market_slug, slug, topic, status, facts_hash, attempts, published_at, refreshed_at, updated_at")
    .limit(5000);
  if (error) throw new Error(error.message);
  const rows = (rowsData ?? []) as Row[];
  const byKey = new Map(rows.map((r) => [planKey(r.market_slug, r.slug), r]));
  const changed: string[] = [];

  // Retire guides whose market (or route) lost coverage. Seasonal guides
  // from past seasons stay: they're still true next year.
  const liveMarkets = new Set(markets.map((m) => m.slug));
  for (const r of rows) {
    if (r.status !== "published") continue;
    const seasonal = r.topic === "season" && liveMarkets.has(r.market_slug);
    if (planned.has(planKey(r.market_slug, r.slug)) || seasonal) continue;
    await db().from("seo_guides").update({ status: "retired", retired_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", r.id);
    summary.retired.push(guidePath(r.market_slug, r.slug));
    changed.push(guidePath(r.market_slug, r.slug));
  }
  // Bring back retired guides that are covered again (rewritten below if stale)
  for (const r of rows) {
    if (r.status !== "retired" || !planned.has(planKey(r.market_slug, r.slug))) continue;
    await db().from("seo_guides").update({ status: "published", retired_at: null, updated_at: now.toISOString() }).eq("id", r.id);
    r.status = "published";
    summary.revived.push(guidePath(r.market_slug, r.slug));
    changed.push(guidePath(r.market_slug, r.slug));
  }

  if (!hasChatProvider()) {
    summary.errors.push("No AI provider configured");
  } else {
    // New guides, up to today's cap
    const dayStart = new Date(now);
    dayStart.setUTCHours(0, 0, 0, 0);
    const publishedToday = rows.filter((r) => r.published_at && Date.parse(r.published_at) >= dayStart.getTime()).length;
    let budget = Math.min(opts.maxNew ?? 1, Math.max(0, settings.daily_cap - publishedToday));
    for (const p of plans) {
      if (budget <= 0) break;
      const r = byKey.get(planKey(p.market, p.slug));
      if (r && r.status !== "rejected" && r.status !== "draft") continue;
      // Rejected guides: three tries, a day apart
      if (r && (r.attempts >= 3 || now.getTime() - Date.parse(r.updated_at) < DAY)) continue;
      budget--;
      try {
        const out = await produce(p, markets, r);
        if (out.status === "published") {
          summary.published.push(guidePath(p.market, p.slug));
          changed.push(guidePath(p.market, p.slug));
        } else if (out.status === "rejected") summary.rejected.push({ path: guidePath(p.market, p.slug), issues: out.issues ?? [] });
      } catch (err) {
        summary.errors.push(`${p.market}/${p.slug}: ${describeAIError(err)}`);
      }
    }

    // One rewrite: a guide whose facts changed (checked on the oldest few), or past its refresh age
    let refreshBudget = opts.maxRefresh ?? 1;
    const stale = rows
      .filter((r) => r.status === "published" && planned.has(planKey(r.market_slug, r.slug)))
      .filter((r) => now.getTime() - Date.parse(r.refreshed_at ?? r.published_at ?? r.updated_at) > 3 * DAY)
      .filter((r) => now.getTime() - Date.parse(r.updated_at) > DAY)
      .sort((a, b) => Date.parse(a.refreshed_at ?? a.updated_at) - Date.parse(b.refreshed_at ?? b.updated_at))
      .slice(0, 4);
    for (const r of stale) {
      if (refreshBudget <= 0) break;
      const p = planned.get(planKey(r.market_slug, r.slug))!;
      const age = now.getTime() - Date.parse(r.refreshed_at ?? r.published_at ?? r.updated_at);
      let due = age > settings.refresh_days * DAY;
      if (!due) {
        const facts = await marketFacts(p, markets).catch(() => null);
        due = !!facts && factsHash(facts) !== r.facts_hash;
      }
      if (!due) continue;
      refreshBudget--;
      try {
        const out = await produce(p, markets, r);
        if (out.status === "published") {
          summary.refreshed.push(guidePath(r.market_slug, r.slug));
          changed.push(guidePath(r.market_slug, r.slug));
        } else if (out.status === "rejected") summary.rejected.push({ path: guidePath(r.market_slug, r.slug), issues: out.issues ?? [] });
      } catch (err) {
        summary.errors.push(`refresh ${r.market_slug}/${r.slug}: ${describeAIError(err)}`);
      }
    }
  }

  try {
    summary.leadsRouted = await matchWaitingLeads();
  } catch (err) {
    summary.errors.push(`leads: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (changed.length) {
    const markets = new Set(changed.map((p) => p.split("/")[2]));
    await submitToIndexNow([...changed, ...[...markets].map((m) => guidePath(m)), GUIDES_PATH, ...[...markets].map((m) => `/tote-rentals/${m}`)].map((p) => `${BASE}${p}`));
  }

  await db().from("seo_engine_settings").update({ last_run_at: summary.at, last_run: summary }).eq("id", 1);
  return summary;
}

/** Rewrite one guide now (admin). */
export async function regenerateGuide(id: string): Promise<{ ok: boolean; issues?: string[]; error?: string }> {
  const { data } = await db().from("seo_guides").select("id, market_slug, slug, topic, status, facts_hash, attempts, published_at, refreshed_at, updated_at").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Guide not found" };
  const row = data as Row;
  const markets = planMarkets(await coveredCities());
  const plan = planGuides(markets, new Date()).find((p) => p.market === row.market_slug && p.slug === row.slug);
  if (!plan) return { ok: false, error: "No business covers this market any more" };
  try {
    const out = await produce(plan, markets, { ...row, attempts: 0 });
    if (out.status === "published") await submitToIndexNow([`${BASE}${guidePath(row.market_slug, row.slug)}`]);
    return out.status === "published" ? { ok: true } : { ok: false, issues: out.issues, error: out.status === "skipped" ? "No live data for this market" : undefined };
  } catch (err) {
    return { ok: false, error: describeAIError(err) };
  }
}

// ── Reads for pages ──────────────────────────────────────────────────────

export interface PublishedGuide extends GuideDraft {
  id: string;
  market: string;
  slug: string;
  topic: GuidePlan["kind"];
  status: "published" | "retired";
  covers: string[];
  facts: GuideFacts;
  publishedAt: string;
  updatedAt: string;
}

const PUB_COLUMNS = "id, market_slug, slug, topic, status, title, meta_description, intro, sections, faq, covers, facts, published_at, refreshed_at";

type PubRow = {
  id: string;
  market_slug: string;
  slug: string;
  topic: GuidePlan["kind"];
  status: "published" | "retired";
  title: string;
  meta_description: string;
  intro: string;
  sections: GuideDraft["sections"];
  faq: GuideDraft["faq"];
  covers: string[];
  facts: GuideFacts;
  published_at: string;
  refreshed_at: string | null;
};

const toGuide = (r: PubRow): PublishedGuide => ({
  id: r.id,
  market: r.market_slug,
  slug: r.slug,
  topic: r.topic,
  status: r.status,
  title: r.title,
  metaDescription: r.meta_description,
  intro: r.intro,
  sections: r.sections ?? [],
  faq: r.faq ?? [],
  covers: r.covers ?? [],
  facts: r.facts,
  publishedAt: r.published_at,
  updatedAt: r.refreshed_at ?? r.published_at,
});

/** A published (or retired) guide by its address. */
export async function guideBySlug(market: string, slug: string): Promise<PublishedGuide | null> {
  const { data, error } = await db().from("seo_guides").select(PUB_COLUMNS).eq("market_slug", market).eq("slug", slug).in("status", ["published", "retired"]).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toGuide(data as PubRow) : null;
}

/** Published guides: all, one market's, or those covering a city. */
export async function publishedGuides(filter: { market?: string; covers?: string } = {}): Promise<PublishedGuide[]> {
  let q = db().from("seo_guides").select(PUB_COLUMNS).eq("status", "published");
  if (filter.market) q = q.eq("market_slug", filter.market);
  if (filter.covers) q = q.contains("covers", [filter.covers]);
  const { data, error } = await q.order("published_at", { ascending: true }).limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as PubRow[]).map(toGuide);
}
