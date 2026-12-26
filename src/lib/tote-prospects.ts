import zipcodes from "@/lib/zipcodes";
import { hostOf, stateOf } from "@/lib/lead-research";
import { reportedDetails, type PackDetails } from "@/lib/pack-details";

// ═══════════════════════════════════════════════════════════════════════════
// Platform outreach: tote rental businesses we'd like to bring onto Storage
// Network (prospects). Separate from MAX Marketing, which finds customers for
// businesses already on the platform.
//
// Grokbot reports each one before it DMs them (POST /api/outreach/prospects).
// We build their free lead pack in the background (hourly cron, Gemini Lite,
// every lead's website checked), so the link is ready the moment they say
// yes. Grokbot gets the intro DM, the DM with the link, and one check-in.
//
// Never for a business already on Storage Network, and never in an area a
// business on Storage Network already serves: a free pack of partners there
// would hand a competitor our client's market.
// ═══════════════════════════════════════════════════════════════════════════

export type ProspectStatus = "queued" | "building" | "ready" | "skipped" | "failed";
export type ProspectEvent = "intro_sent" | "said_yes" | "link_sent" | "checked_in" | "declined";
export const PROSPECT_EVENTS: ProspectEvent[] = ["intro_sent", "said_yes", "link_sent", "checked_in", "declined"];

export interface ProspectInput {
  name: string;
  /** "Gilberts, IL" */
  area: string;
  zip: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  /** Where Grokbot found them / will DM them */
  profileUrl: string | null;
  platform: string | null;
  note: string | null;
  /** Phone, email, how they take bookings and prices, as shown on their profile */
  details: Partial<PackDetails>;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const httpUrl = (v: unknown): string | null => {
  const s = text(v, 400);
  if (!s) return null;
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  return hostOf(u) ? u : null;
};
export const igHandle = (v: unknown): string | null => {
  const s = text(v, 120);
  if (!s) return null;
  const h = s.replace(/^@/, "").replace(/^.*instagram\.com\//i, "").replace(/[/?#].*$/, "");
  return /^[a-z0-9._]{2,30}$/i.test(h) ? h.toLowerCase() : null;
};

const SOCIAL = /(^|\.)(instagram|facebook|fb|tiktok|linktr|linktree|beacons|google|yelp|nextdoor|thumbtack|x|twitter)\.(com|ee|ai|me|ly|net|app)$/i;

export function readProspect(raw: unknown): { prospect: ProspectInput | null; error: string | null } {
  if (!raw || typeof raw !== "object") return { prospect: null, error: "Each prospect must be an object." };
  const r = raw as Record<string, unknown>;
  const name = text(r.name, 120);
  const area = text(r.area, 80);
  const zip = typeof r.zip === "string" && /^\d{5}$/.test(r.zip.trim()) ? r.zip.trim() : null;
  if (!name) return { prospect: null, error: "name is required." };
  if (!area && !zip) return { prospect: null, error: "area (city and state, like \"Gilberts, IL\") or zip is required." };
  let website = httpUrl(r.website);
  if (website && SOCIAL.test(hostOf(website) ?? "")) website = null;
  return {
    prospect: {
      name,
      area: area ?? "",
      zip,
      website,
      instagram: igHandle(r.instagram),
      facebook: httpUrl(r.facebook),
      profileUrl: httpUrl(r.profileUrl ?? r.profile_url),
      platform: text(r.platform, 30)?.toLowerCase() ?? null,
      note: text(r.note, 500),
      details: reportedDetails({ ...(r.details && typeof r.details === "object" ? r.details : {}), instagram: r.instagram, facebook: r.facebook, zip }),
    },
    error: null,
  };
}

/** One per business: their website, else their Instagram, else name and area */
export function prospectKey(p: Pick<ProspectInput, "name" | "area" | "website" | "instagram">): string {
  const host = hostOf(p.website);
  if (host) return `site:${host}`;
  if (p.instagram) return `ig:${p.instagram}`;
  const squeeze = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `name:${squeeze(p.name)}|${squeeze(p.area)}`;
}

/** "St. Louis", "Ft. Worth" and "Winston-Salem", which the ZIP data spells out */
function cityZips(city: string, st: string) {
  const found = zipcodes.lookupByName(city, st);
  if (found.length) return found;
  const spelled = city
    .replace(/^st\.?\s/i, "Saint ")
    .replace(/^ft\.?\s/i, "Fort ")
    .replace(/^mt\.?\s/i, "Mount ")
    .replace(/[-'\u2019]/g, " ")
    .replace(/\s+/g, " ");
  return spelled === city ? found : zipcodes.lookupByName(spelled, st);
}

/** The ZIPs of the city they're in ("Gilberts, IL", "Mesa, Gilbert & Chandler AZ"), or their ZIP's city */
export function areaZips(area: string, zip: string | null): string[] {
  if (zip) {
    const z = zipcodes.lookup(zip);
    if (z) return zipcodes.lookupByName(z.city, z.state).map((x) => x.zip);
  }
  const st = stateOf(area);
  if (!st) return [];
  const abbr = st.abbr.toUpperCase();
  const cities = area
    .replace(new RegExp(`\\b${st.name}\\b`, "i"), "")
    .replace(new RegExp(`\\b${abbr}\\b`), "")
    .split(/,|&|\/|\band\b/i)
    .map((c) => c.replace(/\b(metro|area|valley|county|region)\b/gi, "").trim())
    .filter(Boolean);
  const out = new Set<string>();
  for (const c of cities) for (const z of cityZips(c, abbr)) out.add(z.zip);
  return [...out];
}

// ── How Grokbot talks to them ─────────────────────────────────────────────
// Served with every GET, so a change here reaches Grokbot on its next run.
// Owners were put off by a string of questions with no reason given.

export const TALK_RULES = [
  "Your first message is the intro in `next.dm`: who we are and what we're offering. No small talk or warm-up questions before it.",
  "Don't interview them. Never ask how busy they are, where their customers come from, how they take bookings, or anything else about how they run their business.",
  "The only question you ask is whether they'd like the free lead pack. Ask it once, then wait for their answer.",
  "When they ask you something, answer it and stop. Don't add a question of your own.",
  "Already chatting with one who hasn't heard the offer? Stop asking questions. If they're not in our list, report them first. Once their pack is ready, your next message is the intro.",
  "If they seem put off (\"lots of questions\", \"who is this?\", short answers), say sorry in a few words, say who we are and what we're offering, then leave it until they reply.",
  "Read the whole chat before you send anything. If it has messages from us that you didn't send, someone on our team has taken over: don't write in that chat again, even if they reply.",
] as const;

// ── The DMs Grokbot sends ────────────────────────────────────────────────

const first = (name: string) => name.split(/\s*\|\s*|\s+[–—-]\s+/)[0].trim();
const placeOf = (area: string) => area.split(",")[0].trim() || "your area";

/** First message: what the pack is, and would they like one */
export function introDm(p: Pick<ProspectInput, "name" | "area">): string {
  return `Hi ${first(p.name)}! Storage Network here. We put together free local lead lists for tote rental businesses: real estate agents, organizers and stagers, movers and apartment communities around ${placeOf(p.area)} who can send customers your way, each with their website and how to reach them. Want one for ${first(p.name)}? It's free, and there's nothing to sign up for.`;
}

/** After they say yes: the link */
export function packDm(p: Pick<ProspectInput, "name" | "area">, url: string, leads: number): string {
  return `Here you go: ${url}\n\nIt has ${leads} local partners around ${placeOf(p.area)}, with their websites and contacts, plus a preview of a booking page for ${first(p.name)}. If you like it, you can make it your own booking site from that page, free until you go live. The page is yours for 45 days.`;
}

/** One check-in, only after they've opened it, a few days later */
export function checkInDm(p: Pick<ProspectInput, "name">): string {
  return `Hi again! Did any of those partners look like a good fit for ${first(p.name)}? Happy to answer questions about how Storage Network keeps finding customers for tote rentals.`;
}
