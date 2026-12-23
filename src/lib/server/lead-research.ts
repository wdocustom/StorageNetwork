import "server-only";
import {
  LEAD_RESEARCH_MODEL,
  RESEARCH_GROUPS,
  dedupeByHost,
  emailOnPage,
  groupPrompt,
  hostOf,
  instagramOnPage,
  isDirectory,
  groundingUrl,
  isGroundingRedirect,
  pageMatches,
  parseModelJson,
  phoneOnPage,
  priceCents,
  rawLeads,
  SNAPSHOT_PROMPT,
  sitePrompt,
  slugIdea,
  snapshotFacts,
  type SnapshotFacts,
  themeColor,
  type RawLead,
} from "@/lib/lead-research";
import { saveLeadPack } from "@/lib/server/lead-packs";

// Builds a business's first lead pack with Gemini (see src/lib/lead-research.ts)
// and saves it. About six model calls (one with the business's website, one
// search per kind of partner), then a fetch of each lead's website to check it.

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const UA = "Mozilla/5.0 (compatible; StorageNetworkBot/1.0; +https://storage-network.app)";
const PER_GROUP = 12;

interface GeminiReply {
  text: string;
  searched: boolean;
  sources: string[];
}

async function gemini(prompt: string, tool: "search" | "url"): Promise<GeminiReply> {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const r = await fetch(`${API}/${LEAD_RESEARCH_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      tools: tool === "search" ? [{ google_search: {} }] : [{ url_context: {} }, { google_search: {} }],
      generationConfig: { temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string } }[] } }[];
  };
  const c = j.candidates?.[0];
  const g = c?.groundingMetadata;
  return {
    text: (c?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
    searched: !!g?.webSearchQueries?.length || !!g?.groundingChunks?.length,
    sources: (g?.groundingChunks ?? []).map((x) => x.web?.uri ?? "").filter(Boolean),
  };
}

interface Page {
  url: string;
  status: number;
  html: string;
}

/** A page, following redirects; null when it doesn't answer */
async function getPage(url: string): Promise<Page | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
    const html = r.ok ? (await r.text()).slice(0, 800_000) : "";
    return { url: r.url || url, status: r.status, html };
  } catch {
    return null;
  }
}

/** Google's grounding link → the site it points to */
async function unredirect(url: string): Promise<string | null> {
  if (!isGroundingRedirect(url)) return url;
  try {
    const r = await fetch(groundingUrl(url), { redirect: "manual", signal: AbortSignal.timeout(6000) });
    return r.headers.get("location");
  } catch {
    return null;
  }
}

const telOnPage = (html: string) => html.match(/href=["']tel:([+\d().\s-]{10,20})["']/i)?.[1]?.trim() ?? null;
const mailOnPage = (html: string) => {
  for (const m of html.matchAll(/href=["']mailto:([^"'?\s]+@[^"'?\s]+)["'?]/gi)) {
    let e = m[1];
    try {
      e = decodeURIComponent(e);
    } catch {}
    e = e.toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) && !/example\.|sentry|wixpress|@domain\.com|@email\.com/.test(e)) return e;
  }
  return null;
};

export interface CheckedLead {
  name: string;
  url: string;
  area: string | null;
  note: string | null;
  instagram: string | null;
  phone: string | null;
  email: string | null;
}

/**
 * Their website has to load, name them, and name their city or the area. A phone or email is kept only if it's on their home or contact
 * page; when the model gave none, the page's own tel: and mailto: links are used.
 */
async function checkLead(l: RawLead, area: string): Promise<CheckedLead | null> {
  const real = await unredirect(l.url);
  const host = hostOf(real);
  if (!real || !host || isDirectory(host)) return null;
  const home = await getPage(real);
  if (!home || home.status >= 500 || home.status === 404 || home.status === 410) return null;
  const finalHost = hostOf(home.url) ?? host;
  if (isDirectory(finalHost)) return null;
  const base = `https://${new URL(home.url).host}`;
  const lead: CheckedLead = { name: l.name, url: `${base}/`, area: l.city, note: l.note, instagram: null, phone: null, email: null };
  if (!home.html) return null; // won't show us its page, so we can't check it
  if (!pageMatches(home.html.replace(/<[^>]+>/g, " "), { name: l.name, city: l.city }, area)) return null;

  let pages = [home.html];
  const want = (l.phone && !phoneOnPage(l.phone, home.html)) || (l.email && !emailOnPage(l.email, home.html)) || (!telOnPage(home.html) && !mailOnPage(home.html));
  if (want) {
    for (const path of ["/contact", "/contact-us"]) {
      const p = await getPage(`${base}${path}`);
      if (p?.html) {
        pages = [home.html, p.html];
        break;
      }
    }
  }
  const all = pages.join("\n");
  lead.phone = l.phone && phoneOnPage(l.phone, all) ? l.phone : telOnPage(all);
  lead.email = l.email && emailOnPage(l.email, all) ? l.email.toLowerCase() : mailOnPage(all);
  lead.instagram = instagramOnPage(all);
  return lead;
}

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

export interface ResearchInput {
  name: string;
  /** Optional: a business with only social pages gets a pack without the site read */
  website: string;
  area: string;
  color?: string | null;
  /** Read off a snapshot: used when their website doesn't give us these */
  known?: Pick<SnapshotFacts, "packages" | "highlights">;
}

export interface ResearchResult {
  ok: true;
  url: string;
  token: string;
  stats: { found: number; checked: number; withContact: number; searches: number; groups: number };
}

export async function researchLeadPack(input: ResearchInput): Promise<ResearchResult | { ok: false; error: string }> {
  const name = input.name.trim().slice(0, 120);
  const area = input.area.trim().slice(0, 80);
  let website = input.website.trim();
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  const ownHost = hostOf(website);
  if (!name || !area) return { ok: false, error: "Add the business name and the area it serves." };
  if (website && !ownHost) return { ok: false, error: "That website doesn't look right. Leave it empty if they only have social pages." };

  // Their site (read by Gemini, and by us for a brand color and Instagram) and
  // each kind of partner, all at once
  const [siteReply, ownPage, ...groupReplies] = await Promise.all([
    ownHost ? gemini(sitePrompt(name, website, area), "url").catch(() => null) : null,
    ownHost ? getPage(website) : null,
    ...RESEARCH_GROUPS.map((g) => gemini(groupPrompt(g, area, PER_GROUP), "search").catch(() => null)),
  ]);

  const site = siteReply ? parseModelJson<{ area?: string; packages?: { name?: string; totes?: number; price?: string; period?: string }[]; highlights?: string[]; catch?: string }>(siteReply.text, "object") : null;

  const found = groupReplies.map((r) => (r ? rawLeads(parseModelJson(r.text, "array")) : []));
  const unique = dedupeByHost(found, ownHost);
  const flat = unique.flatMap((leads, gi) => leads.map((l) => ({ gi, l })));
  const checked = await pool(flat, 8, async ({ gi, l }) => ({ gi, lead: await checkLead(l, area) }));
  const finalGroups = RESEARCH_GROUPS.map((g, gi) => ({
    title: g.title,
    blurb: g.blurb,
    leads: dedupeByHost([checked.filter((c) => c.gi === gi && c.lead).map((c) => c.lead!)], ownHost)[0],
  })).filter((g) => g.leads.length > 0);

  const leadCount = finalGroups.reduce((n, g) => n + g.leads.length, 0);
  if (leadCount < 3) return { ok: false, error: `Only ${leadCount} leads checked out for ${area}. Try a wider area (a metro or county).` };

  const fromSite = site?.packages?.length ? site.packages : (input.known?.packages ?? []);
  const packages = fromSite
    .map((p) => ({ name: String(p.name ?? "").trim(), totes: Math.round(Number(p.totes) || 0), price_cents: priceCents(p.price), period: p.period ? String(p.period).trim() : null }))
    .filter((p) => p.name && p.totes > 0 && p.price_cents)
    .slice(0, 6);

  const color = input.color && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color.toUpperCase() : ownPage?.html ? themeColor(ownPage.html) : null;

  const saved = await saveLeadPack(
    {
      business: { name, website: ownHost ? `https://${ownHost}/` : null, area: (site?.area || area).slice(0, 60), color, slug: slugIdea(name) },
      highlights: (site?.highlights?.length ? site.highlights : (input.known?.highlights ?? [])).filter((h) => typeof h === "string").slice(0, 4),
      catches: site?.catch && typeof site.catch === "string" && site.catch.trim() ? [site.catch.trim()] : [],
      packages,
      window: null,
      posts: [],
      groups: finalGroups,
    },
    { source: "gemini", website: ownHost ? `https://${ownHost}/` : null, area },
  );
  if (!saved.ok) return saved;
  return {
    ok: true,
    url: saved.url,
    token: saved.token,
    stats: {
      found: flat.length,
      checked: leadCount,
      withContact: finalGroups.reduce((n, g) => n + g.leads.filter((l) => l.phone || l.email).length, 0),
      searches: groupReplies.filter((r) => r?.searched).length,
      groups: finalGroups.length,
    },
  };
}

export interface SnapshotImage {
  /** image/png, image/jpeg or image/webp */
  mime: string;
  /** base64, no data: prefix */
  data: string;
}

/** Reads the business's name, website, area and anything else shown off 1 to 4 screenshots */
export async function readSnapshots(images: SnapshotImage[]): Promise<SnapshotFacts | null> {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const r = await fetch(`${API}/${LEAD_RESEARCH_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: SNAPSHOT_PROMPT }] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const out = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  return snapshotFacts(parseModelJson(out, "object"));
}
