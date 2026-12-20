// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing leads: the rules, kept pure so they're easy to test.
//
//   listing_agent  an agent with a new listing in a business's ZIPs. One
//                  lead per agent per business per cooldown (30 days), no
//                  matter how many listings they have.
//   moving_post    someone posting publicly that they're moving or need
//                  boxes, in a city the business delivers to.
//
// Strictly inside coverage: a listing outside the business's ZIPs, or a
// post that names a ZIP the business doesn't deliver to, is ignored.
// The engine (src/lib/server/max-leads) fetches, stores and sends.
// ═══════════════════════════════════════════════════════════════════════════

export const MAX_LEAD_KINDS = ["listing_agent", "moving_post"] as const;
export type MaxLeadKind = (typeof MAX_LEAD_KINDS)[number];
export const MAX_LEAD_STATUSES = ["new", "contacted", "converted", "dismissed"] as const;
export type MaxLeadStatus = (typeof MAX_LEAD_STATUSES)[number];
export const MAX_LEAD_STATUS_LABEL: Record<MaxLeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  converted: "Converted",
  dismissed: "Dismissed",
};

/** Days before the same agent can come up again for the same business */
export const AGENT_COOLDOWN_DAYS = 30;
/** Posts older than this are stale */
export const POST_MAX_AGE_DAYS = 7;
/** Score a post needs to be worth a reply */
export const MIN_POST_SCORE = 5;
/** New leads per business per day, by kind */
export const DAILY_CAP: Record<MaxLeadKind, number> = { listing_agent: 10, moving_post: 15 };

const DAY = 24 * 60 * 60 * 1000;

/** A lead as the owner's dashboard sees it */
export interface MaxLead {
  id: string;
  kind: MaxLeadKind;
  status: MaxLeadStatus;
  source: string;
  source_url: string | null;
  agent_name: string | null;
  agent_email: string | null;
  agent_phone: string | null;
  agent_url: string | null;
  brokerage: string | null;
  listing_address: string | null;
  listed_on: string | null;
  title: string | null;
  snippet: string | null;
  author: string | null;
  posted_at: string | null;
  matched_zip: string | null;
  matched_city: string | null;
  draft_subject: string | null;
  draft_email: string | null;
  draft_social: string | null;
  draft_reply: string | null;
  sent_at: string | null;
  created_at: string;
}

// ── Listing agents ───────────────────────────────────────────────────────

export interface RawListing {
  id: string;
  address: string;
  city: string | null;
  state: string | null;
  zip: string;
  listedOn: string | null;
  agent: { name?: string | null; email?: string | null; phone?: string | null; url?: string | null } | null;
  office: { name?: string | null; email?: string | null; phone?: string | null; url?: string | null } | null;
}

export interface AgentLead {
  key: string;
  name: string;
  email: string | null;
  phone: string | null;
  url: string | null;
  brokerage: string | null;
  /** Their newest listing in the area first */
  listings: RawListing[];
}

const squish = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const isEmail = (s: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);

/** Who to reach for a listing; null without a name and some way to reach them */
export function extractAgent(l: RawListing): Omit<AgentLead, "listings"> | null {
  const name = squish(l.agent?.name);
  if (!name) return null;
  const email = squish(l.agent?.email).toLowerCase();
  const phone = squish(l.agent?.phone) || squish(l.office?.phone);
  const url = squish(l.agent?.url) || squish(l.office?.url);
  const brokerage = squish(l.office?.name) || null;
  if (!email && !phone && !url) return null;
  return {
    key: agentKey(name, isEmail(email) ? email : null, brokerage),
    name,
    email: isEmail(email) ? email : null,
    phone: phone || null,
    url: url || null,
    brokerage,
  };
}

/** One agent, however their listings spell them: email when there is one */
export function agentKey(name: string, email: string | null, brokerage: string | null): string {
  if (email) return `email:${email.toLowerCase()}`;
  const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `name:${norm(name)}|${norm(brokerage)}`;
}

export interface AgentPick {
  leads: AgentLead[];
  skipped: { outsideArea: number; noContact: number; cooldown: number; overCap: number };
}

/**
 * New listing agents for one business: listings inside its ZIPs only, one
 * lead per agent, none seen within the cooldown, at most `cap`.
 */
export function pickAgentLeads(listings: RawListing[], coveredZips: Set<string>, recentAgentKeys: Set<string>, cap: number): AgentPick {
  const skipped = { outsideArea: 0, noContact: 0, cooldown: 0, overCap: 0 };
  const byAgent = new Map<string, AgentLead>();
  for (const l of listings) {
    if (!coveredZips.has(squish(l.zip).slice(0, 5))) {
      skipped.outsideArea++;
      continue;
    }
    const agent = extractAgent(l);
    if (!agent) {
      skipped.noContact++;
      continue;
    }
    if (recentAgentKeys.has(agent.key)) {
      skipped.cooldown++;
      continue;
    }
    const seen = byAgent.get(agent.key);
    if (seen) seen.listings.push(l);
    else byAgent.set(agent.key, { ...agent, listings: [l] });
  }
  const newest = (a: AgentLead) => a.listings.reduce((m, l) => (l.listedOn && l.listedOn > m ? l.listedOn : m), "");
  const all = [...byAgent.values()];
  for (const a of all) a.listings.sort((x, y) => (y.listedOn ?? "").localeCompare(x.listedOn ?? ""));
  all.sort((a, b) => newest(b).localeCompare(newest(a)));
  const room = Math.max(0, cap);
  skipped.overCap = Math.max(0, all.length - room);
  return { leads: all.slice(0, room), skipped };
}

// ── Moving posts ─────────────────────────────────────────────────────────

export interface RawPost {
  /** 'reddit', 'facebook', 'nextdoor', ... */
  source: string;
  url: string;
  id?: string | null;
  title?: string | null;
  body?: string | null;
  author?: string | null;
  postedAt: string;
  /** Where it was posted, when known (a city subreddit, a local group) */
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

/** The same post however it's linked: https, no query or hash, no trailing slash, lowercase host */
export function canonicalPostUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^(www|old|new|m)\.(?=reddit\.com$)/, "").replace(/^www\./, "");
    // Facebook keeps the post id in the query on some links
    const keep = host.endsWith("facebook.com") ? ["story_fbid", "id"] : [];
    const q = keep.map((k) => (u.searchParams.get(k) ? `${k}=${u.searchParams.get(k)}` : "")).filter(Boolean).join("&");
    return `https://${host}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch {
    return null;
  }
}

const INTENTS: [RegExp, number, string][] = [
  [/\bmoving totes?\b/, 4, "moving totes"],
  [/\b(totes|bins)\b[^.?!]{0,25}\bmov(e|ing)\b/, 3, "totes for a move"],
  [/\b(need|needs|looking for|where (can|do|should) (i|we) (get|find|buy)|any ?one (have|got)|iso|in search of)\b[^.?!]{0,40}\b(boxes|totes|bins|packing supplies)\b/, 4, "asking for boxes"],
  [/\bfree boxes\b/, 3, "free boxes"],
  [/\bmoving boxes\b/, 3, "moving boxes"],
  [/\bpacking (up )?to move\b/, 3, "packing to move"],
  [/\bmoving (next|this) (week|weekend|month)\b/, 3, "moving soon"],
  [/\bmoving (soon|in (a|two|2|three|3) (weeks?|months?))\b/, 2, "moving soon"],
  [/\bpacking supplies\b/, 2, "packing supplies"],
  [/\b(we'?re|i'?m|we are|i am) moving\b/, 2, "moving"],
  [/\brelocating\b/, 1, "relocating"],
];
const ASKING = /\?|\b(any ?one (recommend|know)|recommendations?|suggestions?|tips|advice|where (can|do|should)|looking for|need)\b/;
// Offers and ads, not people asking
const NOT_A_LEAD =
  /\b(giving away|free to (a )?good home|curb alert|for sale|we (rent|offer|sell|provide)|our (company|team|business|services?|totes|bins)|call (us|now|today)|book (now|today|online)|dm (me|us) for|promo code|discount code|licensed (and|&) insured|free (estimate|quote)s?|now hiring|use code)\b/;

export interface PostScore {
  qualified: boolean;
  score: number;
  /** What it matched ("free boxes") */
  intents: string[];
  reason: "ok" | "stale" | "no_intent" | "ad_or_offer" | "low_score";
}

/** Is this someone asking for moving help, recently enough to reply? */
export function scorePost(post: Pick<RawPost, "title" | "body" | "postedAt">, now: Date = new Date()): PostScore {
  const text = `${post.title ?? ""}\n${post.body ?? ""}`.toLowerCase();
  const age = (now.getTime() - new Date(post.postedAt).getTime()) / DAY;
  if (!Number.isFinite(age) || age > POST_MAX_AGE_DAYS) return { qualified: false, score: 0, intents: [], reason: "stale" };
  if (NOT_A_LEAD.test(text) || (text.match(/https?:\/\//g) ?? []).length >= 2) return { qualified: false, score: 0, intents: [], reason: "ad_or_offer" };
  const hits = INTENTS.filter(([re]) => re.test(text));
  if (!hits.length) return { qualified: false, score: 0, intents: [], reason: "no_intent" };
  const intentScore = Math.min(8, hits.reduce((s, [, w]) => s + w, 0));
  const fresh = age <= 1 ? 3 : age <= 3 ? 2 : 1;
  const score = intentScore + (ASKING.test(text) ? 2 : 0) + fresh;
  const intents = [...new Set(hits.map(([, , label]) => label))];
  return score >= MIN_POST_SCORE ? { qualified: true, score, intents, reason: "ok" } : { qualified: false, score, intents, reason: "low_score" };
}

/** Five-digit numbers in the text that are real ZIPs */
export function zipsInText(text: string, isZip: (z: string) => boolean): string[] {
  return [...new Set((text.match(/\b\d{5}\b/g) ?? []).filter(isZip))];
}

/** A business's coverage, as post routing needs it */
export interface ServiceArea {
  businessId: string;
  zips: Set<string>;
  /** "omaha|NE" → how many of that city's ZIPs it covers */
  cities: Map<string, number>;
  homeCity: string | null;
}

export const cityKey = (city: string, state: string) => `${city.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${state.toUpperCase()}`;

export interface PostMatch {
  businessId: string;
  zip: string | null;
  cityKey: string | null;
}

/**
 * Which business a post belongs to. A ZIP (given or in the text) must be one
 * a business delivers to; with no ZIP, the post's city must be one it
 * covers. Otherwise nobody: outside every area.
 */
export function matchPost(post: RawPost, areas: ServiceArea[], isZip: (z: string) => boolean): PostMatch | null {
  const zips = [...new Set([...(post.zip && isZip(post.zip) ? [post.zip] : []), ...zipsInText(`${post.title ?? ""} ${post.body ?? ""}`, isZip)])];
  const city = post.city && post.state ? cityKey(post.city, post.state) : null;
  if (zips.length) {
    const hits = areas.flatMap((a) => zips.filter((z) => a.zips.has(z)).map((z) => ({ a, z })));
    if (!hits.length) return null;
    const best = hits.sort((x, y) => Number(y.a.homeCity === city) - Number(x.a.homeCity === city) || y.a.zips.size - x.a.zips.size)[0];
    return { businessId: best.a.businessId, zip: best.z, cityKey: city };
  }
  if (!city) return null;
  const inCity = areas.filter((a) => (a.cities.get(city) ?? 0) > 0);
  if (!inCity.length) return null;
  inCity.sort((x, y) => Number(y.homeCity === city) - Number(x.homeCity === city) || (y.cities.get(city) ?? 0) - (x.cities.get(city) ?? 0));
  return { businessId: inCity[0].businessId, zip: null, cityKey: city };
}

// ── Drafts (the owner's voice; plain, friendly, no hard sell) ─────────────

export interface AgentDraftInput {
  agentName: string;
  /** "123 Main St" */
  street: string;
  city: string | null;
  listingCount: number;
  businessName: string;
  phone: string | null;
  storefrontUrl: string;
  /** The business delivers realtor closing gifts */
  giftsOn: boolean;
  giftsUrl: string;
}

export function agentDrafts(d: AgentDraftInput): { subject: string; email: string; social: string } {
  const first = d.agentName.split(" ")[0];
  const where = d.city ? ` in ${d.city}` : "";
  const more = d.listingCount === 2 ? " (and your other new listing)" : d.listingCount > 2 ? ` (and your other ${d.listingCount - 1} new listings)` : "";
  const pitch = d.giftsOn
    ? `A lot of agents give a tote rental as a closing gift: their buyers or sellers get moving totes dropped off before the move and picked up after, with your name on it. If that would be useful for this sale or a future one, here's how it works: ${d.giftsUrl}`
    : `If your sellers or buyers would rather skip boxes, feel free to send them our way. We drop off sturdy moving totes before the move and pick them up after: ${d.storefrontUrl}`;
  const email = [
    `Hi ${first},`,
    `Congrats on the new listing at ${d.street}${more}. I run ${d.businessName}, a local moving tote rental${where}.`,
    pitch,
    `Either way, good luck with the sale.`,
    [d.businessName, d.phone, d.storefrontUrl].filter(Boolean).join("\n"),
  ].join("\n\n");
  const social = d.giftsOn
    ? `Congrats on the listing! If you ever want a closing gift your clients will actually use, we deliver moving totes${where} and pick them up after. ${d.giftsUrl}`
    : `Congrats on the listing! When your sellers start packing, we rent moving totes${where}, dropped off and picked up. ${d.storefrontUrl}`;
  return { subject: `Congrats on ${d.street}`, email, social };
}

export function postReply(d: { businessName: string; city: string | null; bookUrl: string; intents: string[] }): string {
  const where = d.city ? ` around ${d.city}` : "";
  const opener = d.intents.includes("free boxes")
    ? "Free boxes are great if you can find enough sturdy ones. If not, "
    : d.intents.some((i) => i.includes("totes"))
      ? "If you'd rather not buy them, "
      : "If boxes end up being a hassle, ";
  return `${opener}we rent moving totes${where} (${d.businessName}). We drop them off before the move and pick them up after, so there's nothing to tape or break down: ${d.bookUrl}\n\nGood luck with the move!`;
}
