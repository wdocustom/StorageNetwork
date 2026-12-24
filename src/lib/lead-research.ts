// ═══════════════════════════════════════════════════════════════════════════
// Lead research: the first, free lead pack for a tote rental business we'd
// like to bring on, built with Gemini (a lite model with Google Search)
// instead of Grokbot. One call reads their website; one call per kind of
// partner searches their area. The server then checks every lead
// (src/lib/server/lead-research.ts): its website has to load, and a phone or
// email is kept only if it's on that website. The result is saved as an
// ordinary lead pack (src/lib/lead-pack.ts), and Grokbot carries on from it
// (GET /api/max-leads/packs). Pure parts here, for tests.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Cheap and fast. Tested against the full Flash models on the same areas
 * (Dec 2026): for local businesses every model answers from what it already
 * knows rather than searching, and they name the same businesses, so the
 * lite model loses nothing. Its mistakes (an old phone, a misspelled website,
 * a company in another state) are why every lead is checked against its own
 * website before it goes in.
 */
export const LEAD_RESEARCH_MODEL = "gemini-3.5-flash-lite";

export interface ResearchGroup {
  key: string;
  title: string;
  /** What to search for, in their area */
  search: string;
  /** Why it matters to a tote rental, said to the owner */
  blurb: string;
}

export const RESEARCH_GROUPS: ResearchGroup[] = [
  {
    key: "agents",
    title: "Listing agents and real estate teams",
    search: "real estate teams and listing agents with their own websites",
    blurb: "Every listing is a move. Totes as a closing gift keep an agent's name in front of their clients.",
  },
  {
    key: "organizers",
    title: "Organizers and home stagers",
    search: "professional organizers, move managers and home stagers",
    blurb: "They pack homes for a living, and their clients need something to pack into.",
  },
  {
    key: "movers",
    title: "Movers, junk removal and remodelers",
    search: "local labor-only movers, junk removal, restoration and remodeling companies",
    blurb: "Their customers need totes before the truck shows up or the work starts.",
  },
  {
    key: "housing",
    title: "Apartments, student housing and property managers",
    search: "apartment communities, student housing and property management companies",
    blurb: "Move-ins and move-outs every month, and residents who'd rather not buy boxes.",
  },
];

/** Sites that list businesses rather than being one: never a lead's website */
const DIRECTORY = /(^|\.)(homelight|zillow|realtor|redfin|trulia|yelp|angi|angieslist|homeadvisor|thumbtack|bbb|yellowpages|nextdoor|facebook|instagram|linkedin|google|mapquest|houzz|porch|apartments|rent|zumper|forrent|apartmentguide|movers|moving|mymovingreviews|expertise|threebestrated|chamberofcommerce|manta|bizapedia|tiktok|youtube|reddit|craigslist|wikipedia|vertexaisearch\.cloud\.google)\.(com|org|net|co)$/i;

export function hostOf(url: string | null | undefined): string | null {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export const isDirectory = (host: string) => DIRECTORY.test(host);

/** Google's grounding links ("vertexaisearch.cloud.google.com/grounding-api-redirect/…") redirect to the real site */
export const isGroundingRedirect = (url: string) => /^https:\/\/(www\.)?vertexaisearch\.cloud\.google\.com\/grounding-api-redirect\//.test(url);
export const groundingUrl = (url: string) => url.replace(/^https:\/\/www\.vertexaisearch\./, "https://vertexaisearch.");

/** The first JSON object or array in a model's reply (it may wrap it in ```json fences or prose) */
export function parseModelJson<T = unknown>(text: string, kind: "object" | "array"): T | null {
  const open = kind === "object" ? "{" : "[";
  const close = kind === "object" ? "}" : "]";
  const a = text.indexOf(open);
  const b = text.lastIndexOf(close);
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(text.slice(a, b + 1)) as T;
  } catch {
    return null;
  }
}

export function sitePrompt(name: string, website: string, area: string): string {
  return `Read this tote rental business's website: ${website}
Business: ${name}. Service area: ${area}.

Reply with JSON only:
{"area":"","packages":[{"name":"","totes":0,"price":"$0","period":""}],"highlights":[""],"catch":""}

- area: the area they serve, short ("Phoenix Valley", "Fox Valley, IL").
- packages: up to 6 rental packages exactly as the site lists them (tote count, price, rental period). Leave empty if the site shows none.
- highlights: 3 to 4 short sentences to the owner, each naming one of their packages or offers and the kind of local partner who'd send customers for it (listing agents, organizers and stagers, movers and remodelers, apartments and student housing). Use only what the site says.
- catch: one concrete problem on the site worth fixing (a broken link, an email address that doesn't match their domain, a missing price), or "" if you found none. Never guess.`;
}

export function groupPrompt(group: ResearchGroup, area: string, count: number): string {
  return `Find ${group.search} in ${area}. Use Google Search if you can.

List up to ${count} different local businesses that are open now. Each must be a business with its own website, not a directory, review site or listing page.
Reply with JSON only: [{"name":"","url":"","city":"","phone":"","email":"","note":""}]
- url: the business's own website.
- phone and email: only if you're sure, otherwise "".
- note: what they do, in under 12 words.`;
}

export interface RawLead {
  name: string;
  url: string;
  city: string | null;
  phone: string | null;
  email: string | null;
  note: string | null;
}

const clean = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  return s && !/^(n\/?a|none|null|unknown|-)$/i.test(s) ? s : null;
};

/** The leads in one group's reply, before checking */
export function rawLeads(json: unknown): RawLead[] {
  if (!Array.isArray(json)) return [];
  const out: RawLead[] = [];
  for (const r of json) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const name = clean(o.name, 120);
    let url = clean(o.url, 500);
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (!name || !url || !hostOf(url)) continue;
    out.push({ name, url, city: clean(o.city, 60), phone: clean(o.phone, 30), email: clean(o.email, 120), note: clean(o.note, 140) });
  }
  return out;
}

/** "$149" / "149.00" → cents */
export function priceCents(v: unknown): number | null {
  const m = String(v ?? "").replace(/,/g, "").match(/\d+(\.\d{1,2})?/);
  if (!m) return null;
  const c = Math.round(parseFloat(m[0]) * 100);
  return c > 0 && c < 1_000_000 ? c : null;
}

/** The phone is on their site: its 10 digits appear in the page's digits */
export function phoneOnPage(phone: string | null, pageText: string): boolean {
  const d = (phone ?? "").replace(/\D/g, "").slice(-10);
  if (d.length !== 10) return false;
  return pageText.replace(/\D/g, "").includes(d);
}

export function emailOnPage(email: string | null, pageText: string): boolean {
  const e = (email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) return false;
  return pageText.toLowerCase().includes(e);
}

/** An Instagram profile linked from their page (not a post, reel or Instagram's own pages) */
export function instagramOnPage(html: string): string | null {
  const re = /instagram\.com\/([A-Za-z0-9._]{2,30})\/?["'?#]/g;
  for (const m of html.matchAll(re)) {
    const h = m[1].toLowerCase();
    if (["p", "reel", "reels", "explore", "accounts", "stories", "tv", "about", "legal", "developer"].includes(h)) continue;
    return `https://www.instagram.com/${m[1]}/`;
  }
  return null;
}

/** A page without its styling, drawings and bulky scripts, then cut to `max`. Site builders send 1-2 MB of those ahead of the first word. */
export function slimHtml(html: string, max: number): string {
  if (!/^\s*</.test(html)) return html.slice(0, max);
  return html
    .replace(/<(style|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs: string, body: string) => (body.length > 20_000 && !/ld\+json/i.test(attrs) ? " " : all))
    .slice(0, max);
}

/** <meta name="theme-color"> if it's a usable brand color */
export function themeColor(html: string): string | null {
  const m = html.match(/<meta[^>]+name=["']theme-color["'][^>]*content=["'](#[0-9a-f]{6})["']/i) ?? html.match(/<meta[^>]+content=["'](#[0-9a-f]{6})["'][^>]*name=["']theme-color["']/i);
  if (!m) return null;
  const hex = m[1].toUpperCase();
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const light = (r * 299 + g * 587 + b * 114) / 1000;
  return light > 235 || light < 20 ? null : hex;
}

const GENERIC = new Set([
  "the", "and", "llc", "inc", "co", "company", "group", "team", "services", "service", "real", "estate", "realty", "realtors", "home", "homes", "moving",
  "movers", "properties", "property", "management", "organizing", "organizer", "solutions", "staging", "design", "junk", "removal", "valley", "county",
  "area", "metro", "greater", "north", "south", "east", "west", "city", "local",
]);
const words = (s: string | null | undefined, min: number) =>
  (s ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= min && !GENERIC.has(w));

const STATES: Record<string, string> = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co", connecticut: "ct", delaware: "de", florida: "fl",
  georgia: "ga", hawaii: "hi", idaho: "id", illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la", maine: "me",
  maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn", mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv",
  "new hampshire": "nh", "new jersey": "nj", "new mexico": "nm", "new york": "ny", "north carolina": "nc", "north dakota": "nd", ohio: "oh", oklahoma: "ok",
  oregon: "or", pennsylvania: "pa", "rhode island": "ri", "south carolina": "sc", "south dakota": "sd", tennessee: "tn", texas: "tx", utah: "ut",
  vermont: "vt", virginia: "va", washington: "wa", "west virginia": "wv", wisconsin: "wi", wyoming: "wy",
};

/** The state named in an area ("Phoenix Valley, Arizona", "Gilberts, IL") */
export function stateOf(area: string): { name: string; abbr: string } | null {
  const a = area.toLowerCase();
  for (const [name, abbr] of Object.entries(STATES).sort((x, y) => y[0].length - x[0].length)) {
    if (new RegExp(`\\b${name}\\b`).test(a)) return { name, abbr };
  }
  const m = area.match(/(?:,|\s)\s*([A-Z]{2})\b\s*$/);
  if (m) {
    const abbr = m[1].toLowerCase();
    const name = Object.keys(STATES).find((k) => STATES[k] === abbr);
    if (name) return { name, abbr };
  }
  return null;
}

/**
 * The page is theirs and local: it names the business (a distinctive word of
 * its name, or the whole name squeezed together, as in a logo) and the area
 * or its state ("Arizona", "Mesa, AZ 85201"). Drops parked domains, look-alike
 * sites and companies from somewhere else. The city the model gave isn't
 * trusted for this: it's the city of the company it had in mind.
 */
export function pageMatches(pageText: string, lead: { name: string; city: string | null }, area: string): boolean {
  const t = pageText.toLowerCase();
  const squeezed = t.replace(/[^a-z0-9]/g, "");
  const nameWords = words(lead.name, 4);
  const whole = lead.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const named = nameWords.some((w) => t.includes(w)) || (whole.length >= 5 && squeezed.includes(whole));
  if (!named) return false;
  const state = stateOf(area);
  if (state) {
    if (t.includes(state.name)) return true;
    if (new RegExp(`[,\\s]${state.abbr}[\\s.,]+\\d{5}\\b|,\\s*${state.abbr}\\b`).test(t)) return true;
  }
  const places = words(area.replace(state ? new RegExp(state.name, "i") : /$^/, ""), 4);
  if (places.length === 0 && !state) return words(lead.city, 4).some((w) => t.includes(w)) || !lead.city;
  return places.some((w) => t.includes(w));
}

/** One lead per website across all groups, the first group that found it keeps it */
export function dedupeByHost<T extends { url: string | null }>(groups: T[][], ownHost: string | null): T[][] {
  const seen = new Set<string>(ownHost ? [ownHost] : []);
  return groups.map((leads) =>
    leads.filter((l) => {
      const h = hostOf(l.url);
      if (!h || seen.has(h)) return false;
      seen.add(h);
      return true;
    }),
  );
}

/** "Pretty Packed | Moving Totes AZ" → "prettypacked" */
export function slugIdea(name: string): string {
  return (
    name
      .split("|")[0]
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 30) || "yourbusiness"
  );
}

// ── Snapshots ─────────────────────────────────────────────────────────────
// A screenshot of a business (their Instagram or Facebook page, Google
// listing, website or a post) is read by the same model to fill in the
// name, website and area, plus anything else it shows.

export const SNAPSHOT_PROMPT = `These are screenshots of a tote rental or moving box rental business: their social media profile, Google listing, website or a post.
Read only what is visible. Reply with JSON only:
{"name":"","website":"","area":"","instagram":"","phone":"","color":"","packages":[{"name":"","totes":0,"price":"$0","period":""}],"highlights":[""]}

- name: the business name as shown.
- website: their own website if one is shown (in a bio, link or address bar), as a domain or URL. Not a linktree, Instagram, Facebook, Google or Yelp link. "" if none.
- area: the city or area they serve, with the state ("Phoenix, AZ", "Fox Valley, IL"). Use a state only if one is shown or the city makes it certain. "" if not shown.
- instagram: their Instagram handle if shown, "" otherwise.
- phone: if shown, "" otherwise.
- color: their main brand color as a hex code ("#E8649A") if clear from a logo or page, "" otherwise.
- packages: rental packages if shown (tote count, price, rental period), else [].
- highlights: up to 3 short sentences to the owner, each naming one of their packages or offers and the kind of local partner who'd send customers for it (listing agents, organizers and stagers, movers and remodelers, apartments and student housing). Use only what is shown; [] if nothing fits.
Never guess. Leave a field "" rather than make it up.`;

export interface SnapshotFacts {
  name: string;
  website: string | null;
  area: string;
  instagram: string | null;
  phone: string | null;
  color: string | null;
  packages: { name: string; totes: number; price: string; period: string | null }[];
  highlights: string[];
}

/** Social, link-in-bio and listing sites: never a business's own website */
const NOT_OWN_SITE = /(^|\.)(instagram|facebook|fb|tiktok|linktr|linktree|beacons|google|goo|maps\.app|yelp|nextdoor|thumbtack|x|twitter|youtube|threads|bit|tinyurl|square\.site|wa)\.(com|ee|ai|me|ly|net|app|gl|site)$/i;

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** What the model read off the snapshots, cleaned up; null when there's no name */
export function snapshotFacts(raw: unknown): SnapshotFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = text(r.name, 120);
  if (!name) return null;
  let site = text(r.website, 200).replace(/^@/, "");
  if (site && !/^https?:\/\//i.test(site)) site = `https://${site}`;
  const host = hostOf(site);
  const website = host && host.includes(".") && !NOT_OWN_SITE.test(host) && !isDirectory(host) ? `https://${host}/` : null;
  const handle = text(r.instagram, 60).replace(/^@/, "").replace(/^.*instagram\.com\//i, "").replace(/[/?#].*$/, "");
  const phone = text(r.phone, 30);
  const color = text(r.color, 7);
  const packages = (Array.isArray(r.packages) ? r.packages : [])
    .map((p) => (p && typeof p === "object" ? (p as Record<string, unknown>) : {}))
    .map((p) => ({ name: text(p.name, 60), totes: Math.round(Number(p.totes) || 0), price: text(p.price, 20), period: text(p.period, 30) || null }))
    .filter((p) => p.name && p.totes > 0 && priceCents(p.price))
    .slice(0, 6);
  return {
    name,
    website,
    area: text(r.area, 80),
    instagram: /^[a-z0-9._]{2,30}$/i.test(handle) ? handle : null,
    phone: phone.replace(/\D/g, "").length >= 10 ? phone : null,
    color: /^#[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : null,
    packages,
    highlights: (Array.isArray(r.highlights) ? r.highlights : []).map((h) => text(h, 240)).filter(Boolean).slice(0, 3),
  };
}
