// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing leads: the rules, kept pure so they're easy to test.
//
// Finds come in from our outside finder (POST /api/max-leads/ingest), which
// reads public social posts and sends two kinds:
//
//   listing_agent  a realtor's public "Just listed" post. One lead per agent
//                  per business per cooldown (30 days), however many of
//                  their posts come in.
//   moving_post    someone posting publicly that they're moving or need
//                  boxes.
//
// Strictly inside coverage: a find whose ZIP a business doesn't deliver to,
// or from a city no business covers, is ignored.
// The engine (src/lib/server/max-leads) stores, notifies and sends.
// ═══════════════════════════════════════════════════════════════════════════

export const MAX_LEAD_KINDS = ["listing_agent", "moving_post", "audience"] as const;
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
/** Finds older than this are stale */
export const POST_MAX_AGE_DAYS = 7;
/** Score a moving post needs to be worth a reply */
export const MIN_POST_SCORE = 5;
/** New leads per business per day, by kind */
export const DAILY_CAP: Record<MaxLeadKind, number> = { listing_agent: 30, moving_post: 30, audience: 40 };
/** Agent emails sent automatically per business per day (when the owner turns it on) */
export const AUTO_SEND_DAILY = 10;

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
  /** kind "audience": which audience (src/lib/max-audiences.ts), how to reach them, and the organization */
  audience?: string | null;
  approach?: string | null;
  org_name?: string | null;
  /** Our finder reached out on this find (its reply or message) */
  replied_at?: string | null;
  reply_url?: string | null;
  /** The owner's own-voice version, for reaching out themselves (computed, not stored) */
  own_draft?: string | null;
  /** The audience's label from the live playbook */
  audience_label?: string | null;
  /** How it ended: pointed them to the business, or brought them to our DMs */
  reply_via?: "dms" | "business" | null;
  /** What we posted */
  reply_text?: string | null;
  /** The conversation so far, as the business may see it (computed) */
  conversation?: import("@/lib/max-conversation").ThreadMessage[];
  /** They've agreed to be put in touch (computed) */
  handed_off?: boolean;
}

/** One find, as the finder sends it */
export interface RawFind {
  kind: MaxLeadKind;
  /** 'instagram', 'facebook', 'tiktok', 'reddit', ... */
  source: string;
  /** The post */
  url: string;
  postedAt: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  // Moving post
  /** Group or page name, or the post's title */
  title?: string | null;
  body?: string | null;
  author?: string | null;
  // Listing agent
  agentName?: string | null;
  brokerage?: string | null;
  profileUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  // Audience
  /** An audience key from src/lib/max-audiences.ts */
  audience?: string | null;
  /** reply, comment, dm or partner; defaults to the audience's */
  approach?: string | null;
  /** The organization, for partners (public business names only) */
  orgName?: string | null;
}

const squish = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
const isEmail = (s: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);

/** The same post or profile however it's linked: https, no query or hash, no trailing slash, lowercase host */
export function canonicalPostUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^(www|old|new|m)\.(?=reddit\.com$)/, "").replace(/^(www|m|web)\./, "");
    // Facebook keeps the post id in the query on some links
    const keep = host.endsWith("facebook.com") ? ["story_fbid", "id"] : [];
    const q = keep.map((k) => (u.searchParams.get(k) ? `${k}=${u.searchParams.get(k)}` : "")).filter(Boolean).join("&");
    return `https://${host}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch {
    return null;
  }
}

const ageDays = (postedAt: string, now: Date) => (now.getTime() - new Date(postedAt).getTime()) / DAY;
export const isStale = (postedAt: string, now: Date = new Date()) => {
  const age = ageDays(postedAt, now);
  return !Number.isFinite(age) || age > POST_MAX_AGE_DAYS;
};

// ── Listing agents ───────────────────────────────────────────────────────

export interface Agent {
  name: string;
  email: string | null;
  phone: string | null;
  /** Their profile or page */
  url: string | null;
  brokerage: string | null;
}

/** The agent in a listing find; null without a name */
export function agentFromFind(f: RawFind): Agent | null {
  const name = squish(f.agentName);
  if (!name) return null;
  const email = squish(f.email).toLowerCase();
  const url = f.profileUrl ? canonicalPostUrl(f.profileUrl) : null;
  return {
    name: name.slice(0, 80),
    email: isEmail(email) ? email : null,
    phone: squish(f.phone).slice(0, 30) || null,
    url,
    brokerage: squish(f.brokerage).slice(0, 80) || null,
  };
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One agent's identity: email, else profile, else name and brokerage */
export function agentKey(a: Agent): string {
  if (a.email) return `email:${a.email}`;
  if (a.url) return `profile:${a.url.toLowerCase()}`;
  return `name:${norm(a.name)}|${norm(a.brokerage)}`;
}

/** Same agent? Any shared email or profile, or the same name at the same brokerage */
export function sameAgent(a: Agent, b: Agent): boolean {
  if (a.email && b.email) return a.email === b.email;
  if (a.url && b.url && a.url.toLowerCase() === b.url.toLowerCase()) return true;
  return norm(a.name) === norm(b.name) && (!a.brokerage || !b.brokerage || norm(a.brokerage) === norm(b.brokerage));
}

// ── Moving posts ─────────────────────────────────────────────────────────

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
export function scorePost(post: Pick<RawFind, "title" | "body" | "postedAt">, now: Date = new Date()): PostScore {
  const text = `${post.title ?? ""}\n${post.body ?? ""}`.toLowerCase();
  if (isStale(post.postedAt, now)) return { qualified: false, score: 0, intents: [], reason: "stale" };
  if (NOT_A_LEAD.test(text) || (text.match(/https?:\/\//g) ?? []).length >= 2) return { qualified: false, score: 0, intents: [], reason: "ad_or_offer" };
  const hits = INTENTS.filter(([re]) => re.test(text));
  if (!hits.length) return { qualified: false, score: 0, intents: [], reason: "no_intent" };
  const age = ageDays(post.postedAt, now);
  const intentScore = Math.min(8, hits.reduce((s, [, w]) => s + w, 0));
  const fresh = age <= 1 ? 3 : age <= 3 ? 2 : 1;
  const score = intentScore + (ASKING.test(text) ? 2 : 0) + fresh;
  const intents = [...new Set(hits.map(([, , label]) => label))];
  return score >= MIN_POST_SCORE ? { qualified: true, score, intents, reason: "ok" } : { qualified: false, score, intents, reason: "low_score" };
}

// ── Routing ──────────────────────────────────────────────────────────────

/** Five-digit numbers in the text that are real ZIPs */
export function zipsInText(text: string, isZip: (z: string) => boolean): string[] {
  return [...new Set((text.match(/\b\d{5}\b/g) ?? []).filter(isZip))];
}

/** A business's coverage, as routing needs it */
export interface ServiceArea {
  businessId: string;
  zips: Set<string>;
  /** "omaha|NE" → how many of that city's ZIPs it covers */
  cities: Map<string, number>;
  homeCity: string | null;
}

export const cityKey = (city: string, state: string) => `${city.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${state.toUpperCase()}`;

export interface FindMatch {
  businessId: string;
  zip: string | null;
  cityKey: string | null;
}

/**
 * Which business a find belongs to. A ZIP (given, or in the text) must be
 * one a business delivers to; with no ZIP, the find's city must be one it
 * covers. Otherwise nobody: outside every area.
 */
export function matchFind(f: Pick<RawFind, "zip" | "city" | "state" | "title" | "body" | "address">, areas: ServiceArea[], isZip: (z: string) => boolean): FindMatch | null {
  const zips = [...new Set([...(f.zip && isZip(f.zip) ? [f.zip] : []), ...zipsInText(`${f.address ?? ""} ${f.title ?? ""} ${f.body ?? ""}`, isZip)])];
  const city = f.city && f.state ? cityKey(f.city, f.state) : null;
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

// ── Drafts ────────────────────────────────────────────────────────────────
// Comments, replies and messages are posted by Storage Network (our finder,
// from our account) for the business: they name the business, tag its
// handle where that tags, carry no links, and ask people to message us so
// the conversation moves to our DMs. The listing-agent email is the owner's
// own, sent from the business, and keeps its links.

/** "@wdocustom" from an Instagram or Facebook profile link; null for anything else */
export function socialHandle(url: string | null | undefined): string | null {
  const m = (url ?? "").trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(instagram\.com|facebook\.com|fb\.com)\/([A-Za-z0-9._]+)\/?(?:[?#].*)?$/i);
  if (!m) return null;
  const h = m[2];
  if (/^(p|reel|reels|stories|explore|profile\.php|people|pages|groups|share|watch|events|sharer)$/i.test(h)) return null;
  return `@${h}`;
}

export interface Operator {
  name: string;
  instagramUrl?: string | null;
  facebookUrl?: string | null;
}

/**
 * How a comment names the business: "WDO Custom (@wdocustom)" where the
 * handle tags it (on its own platform), "WDO Custom (@wdocustom on
 * Instagram)" elsewhere so people can find it, else just the name.
 */
export function operatorMention(op: Operator, source: string | null | undefined): string {
  const ig = socialHandle(op.instagramUrl);
  const fb = socialHandle(op.facebookUrl);
  const s = (source ?? "").toLowerCase();
  if (s === "instagram" && ig) return `${op.name} (${ig})`;
  if (s === "facebook" && fb) return `${op.name} (${fb})`;
  if (ig) return `${op.name} (${ig} on Instagram)`;
  if (fb) return `${op.name} (${fb} on Facebook)`;
  return op.name;
}

/** Where every comment sends people: our DMs, where we help them and set them up */
export const DM_ASK = "Send us a message and we'll help you figure out how many totes you need and get you set up.";

/**
 * How the finder comments for a business with MAX Marketing: as Storage
 * Network, on the business's behalf, to start the conversation. Every
 * comment ends one of two ways: bring them to our DMs (we keep talking, then
 * hand off), or point them to the business by name or handle (we report the
 * reply, so the business sees them right away). Sent to the finder in
 * /api/max-leads/areas; placeholders in {braces}.
 */
export const COMMENT_GUIDE = {
  rules: [
    "Comment as Storage Network, for the business. Say who you are; never pretend to be the business.",
    "No links in comments or replies, ever. Links and prices go only in DMs, and only when they ask.",
    "Name the business. Use its handle only on the platform it belongs to (it tags them there); elsewhere use the name, or 'name (@handle on Instagram)' so people can find it.",
    "End every comment one of two ways: invite them to message us (we keep talking in DMs, then hand off when they're ready), or point them to the business (then send `replied` right away so the business sees them).",
    "Point to the business when they sound ready and the business has a handle on that platform. Otherwise, or if they have questions, bring them to our DMs.",
    "Talk about the business, not as it: 'they drop off totes', 'WDO Custom can set that up'. Never 'we drop off' for the business.",
    "One comment per post. Short, kind, plain words. Adjust the templates to fit the post; keep the meaning.",
  ],
  endings: {
    dms: "Send us a message and we'll help you figure out how many totes you need and get you set up.",
    business: "Give {business} a message and they'll get you sorted.",
  },
  templates: [
    {
      use: "Someone moving or asking about boxes (moving_post, moving audiences)",
      dms: "{opener}{business} rents moving totes around {city}: dropped off before the move and picked up after, so there's nothing to tape or break down. Storage Network here, we work with them. Send us a message and we'll help you figure out how many totes you need and get you set up.",
      business: "{opener}{business} ({handle}) rents moving totes around {city}: dropped off before the move and picked up after. Give them a message and they'll get you sorted. (Storage Network here, we work with them.)",
    },
    {
      use: "Someone who could use totes and may not know it (renovating, moving sale, declutter…)",
      dms: "{hook} Storage Network here: we work with {business} in {city}. Send us a message and we'll help you figure out how many totes you need and get you set up.",
      business: "{hook} {business} ({handle}) does exactly this in {city}. Give them a message and they'll get you sorted. (Storage Network here, we work with them.)",
    },
    {
      use: "A realtor's new listing (listing_agent), when the business does realtor gifts (realtorGifts)",
      dms: "Congrats on the listing! Storage Network here: we also set agents up with closing gifts their clients will actually use, moving totes dropped off and picked up with your name on them. Send us a message and we'll share it with {business} to set one up.",
      business: "Congrats on the listing! Storage Network here: we also set agents up with closing gifts their clients will actually use, moving totes dropped off and picked up with your name on them. {business} ({handle}) can do it for you in {city}.",
    },
    {
      use: "A realtor's new listing (listing_agent), otherwise",
      dms: "Congrats on the listing! Storage Network here: when your sellers start packing, {business} rents moving totes in {city}, dropped off and picked up. Send us a message and we'll share it with them to get your sellers set up.",
      business: "Congrats on the listing! When your sellers start packing, {business} ({handle}) rents moving totes in {city}, dropped off and picked up. (Storage Network here, we work with them.)",
    },
    {
      use: "Hard moments (sensitive audiences): only when they asked for help",
      dms: "{hook} {business} rents moving totes in {city}. Message us any time if it would help.",
      business: "{hook} {business} ({handle}) rents moving totes in {city}, whenever you're ready.",
    },
    {
      use: "An organization's public contact (partner): one note, as a message",
      dms: "Hi {name}! I'm with Storage Network. We work with {business}, a local moving tote rental in {city}. {pitch}\n\nIf that would help, reply here. We'll share your reply with them so they can set it up. No pressure at all.",
      business: "Hi {name}! I'm with Storage Network. We work with {business} ({handle}), a local moving tote rental in {city}. {pitch} Feel free to reach out to them directly. No pressure at all.",
    },
  ],
} as const;

/** Comments never carry links: anything that slipped in is taken out */
export const noLinks = (text: string) =>
  text
    .replace(/\s*https?:\/\/\S+/g, "")
    .replace(/\s*\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|app|net|org|co|io)(?:\/\S*)?/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\s*:\s*(?=\n|$)/g, ".")
    .trim();

export interface AgentDraftInput {
  agentName: string;
  /** How the comment names the business (operatorMention); its name when not given */
  mention?: string;
  /** "123 Main St", when the post says */
  street: string | null;
  city: string | null;
  businessName: string;
  phone: string | null;
  storefrontUrl: string;
  /** The business delivers realtor closing gifts */
  giftsOn: boolean;
  giftsUrl: string;
}

/** Words that mark a business, team or place rather than a person */
const ORG_WORDS = new Set(
  "team group co co. company realty realtors homes home properties property real estate llc inc inc. agency partners associates brokerage moving movers organizing organizers organized storage midwest flats apartments apts living services solutions restoration cleaning construction collective studio shop club church school university college omaha lincoln council bluffs nebraska iowa the and &".split(" ")
);

/**
 * Who a draft says hi to: a person by their first name ("Dana Whitfield" ->
 * "Dana", "Rachel M." -> "Rachel"), a business or team by its full name
 * ("The Key Group Omaha", "Bee Organized Omaha"), and nobody for a bare
 * handle ("omaha_mover_22") or nothing at all (the draft then says "Hi there").
 * org: the name is known to be an organization's.
 */
export function greetingName(name: string | null | undefined, opts: { org?: boolean } = {}): string | null {
  const clean = (name ?? "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || /^@/.test(clean) || /[_@\d]/.test(clean) || (!/\s/.test(clean) && /[.]/.test(clean))) return null;
  const words = clean.split(" ");
  const looksLikePerson =
    !opts.org &&
    words.length >= 1 &&
    words.length <= 3 &&
    words.every((w) => /^[A-Z][a-zA-Z'\-]*\.?$/.test(w)) &&
    !words.some((w) => ORG_WORDS.has(w.toLowerCase()));
  if (looksLikePerson) return words[0].replace(/\.$/, "");
  // A one-word, all-lowercase name is a handle, not something to greet
  if (words.length === 1 && clean === clean.toLowerCase()) return null;
  return clean;
}

export function agentDrafts(d: AgentDraftInput): { subject: string; email: string; social: string } {
  const hi = greetingName(d.agentName);
  const where = d.city ? ` in ${d.city}` : "";
  const listing = d.street ? `the new listing at ${d.street}` : "your new listing";
  const pitch = d.giftsOn
    ? `A lot of agents give a tote rental as a closing gift: their buyers or sellers get moving totes dropped off before the move and picked up after, with your name on it. If that would be useful for this sale or a future one, here's how it works: ${d.giftsUrl}`
    : `If your sellers or buyers would rather skip boxes, feel free to send them our way. We drop off sturdy moving totes before the move and pick them up after: ${d.storefrontUrl}`;
  const email = [
    hi ? `Hi ${hi},` : "Hi there,",
    `Congrats on ${listing}. I run ${d.businessName}, a local moving tote rental${where}.`,
    pitch,
    `Either way, good luck with the sale.`,
    [d.businessName, d.phone, d.storefrontUrl].filter(Boolean).join("\n"),
  ].join("\n\n");
  const who = d.mention ?? d.businessName;
  const social = noLinks(
    d.giftsOn
      ? `Congrats on the listing! Storage Network here: we also set agents up with closing gifts their clients will actually use, moving totes dropped off and picked up with your name on them. Send us a message and we'll share it with ${who} to set one up.`
      : `Congrats on the listing! Storage Network here: when your sellers start packing, ${who} rents moving totes${where}, dropped off and picked up. Send us a message and we'll share it with them to get your sellers set up.`
  );
  return { subject: d.street ? `Congrats on ${d.street}` : "Congrats on the new listing", email, social };
}

/** A moving post's reply in the owner's own voice, for reaching out themselves. No links. */
export function ownPostReply(d: { businessName: string; city: string | null; intents?: string[] }): string {
  const where = d.city ? ` around ${d.city}` : "";
  const intents = d.intents ?? [];
  const opener = intents.includes("free boxes")
    ? "Free boxes are great if you can find enough sturdy ones. If not, "
    : intents.some((i) => i.includes("totes"))
      ? "If you'd rather not buy them, "
      : "If boxes end up being a hassle, ";
  return `${opener}we rent moving totes${where} (${d.businessName}). We drop them off before the move and pick them up after, so there's nothing to tape or break down. Send us a message any time.\n\nGood luck with the move!`;
}

export function postReply(d: { businessName: string; city: string | null; intents: string[]; mention?: string }): string {
  const where = d.city ? ` around ${d.city}` : "";
  const opener = d.intents.includes("free boxes")
    ? "Free boxes are great if you can find enough sturdy ones. If not, "
    : d.intents.some((i) => i.includes("totes"))
      ? "If you'd rather not buy them, "
      : "If boxes end up being a hassle, ";
  const who = d.mention ?? d.businessName;
  return noLinks(
    `${opener}${who} rents moving totes${where}: dropped off before the move and picked up after, so there's nothing to tape or break down. Storage Network here, we work with them. ${DM_ASK}\n\nGood luck with the move!`
  );
}

// ── Audience finds ───────────────────────────────────────────────────────

/** People's posts go stale after this; partner organizations don't */
export const AUDIENCE_MAX_AGE_DAYS = 14;

export function checkAudienceFind(
  f: Pick<RawFind, "audience" | "approach" | "title" | "body" | "postedAt" | "orgName">,
  catalog: Map<string, { group: string; approach: string }>,
  now: Date = new Date()
): { ok: true; approach: string } | { ok: false; reason: string } {
  const a = f.audience ? catalog.get(f.audience) : undefined;
  if (!a) return { ok: false, reason: "audience" };
  const approaches = ["reply", "comment", "dm", "partner"];
  const approach = f.approach && approaches.includes(f.approach) ? f.approach : a.approach;
  if (a.group === "partner") {
    if (!squish(f.orgName) && !squish(f.title)) return { ok: false, reason: "orgName" };
    return { ok: true, approach };
  }
  const age = ageDays(f.postedAt, now);
  if (!Number.isFinite(age) || age > AUDIENCE_MAX_AGE_DAYS) return { ok: false, reason: "stale" };
  const text = `${f.title ?? ""}\n${f.body ?? ""}`.toLowerCase();
  if (!text.trim()) return { ok: false, reason: "body" };
  if (NOT_A_LEAD.test(text) || (text.match(/https?:\/\//g) ?? []).length >= 2) return { ok: false, reason: "ad_or_offer" };
  return { ok: true, approach };
}

/**
 * Waiting on Storage Network: we haven't reached out yet, and there's nothing
 * for the business to do (a listing agent with an email is theirs to send).
 * Kept off the business's MAX leads until we have.
 */
export function awaitingOutreach(l: Pick<MaxLead, "kind" | "status" | "replied_at" | "agent_email">): boolean {
  return l.status === "new" && !l.replied_at && !(l.kind === "listing_agent" && !!l.agent_email);
}
