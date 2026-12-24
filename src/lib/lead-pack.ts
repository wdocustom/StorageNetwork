// ═══════════════════════════════════════════════════════════════════════════
// Lead packs: the free, one-time sample of local leads Grokbot finds for a
// tote rental business we'd like to bring on. Shown on a private page
// (/rentals/for/<token>) with a mockup of their booking site on Storage
// Network, and links to /rentals. This is the shape Grokbot posts
// (POST /api/max-leads/pack) and the page reads, cleaned the same way for both.
// ═══════════════════════════════════════════════════════════════════════════

export interface LeadPackLead {
  name: string;
  /** Their website (or the page we found them on) */
  url: string | null;
  /** "Gilbert", "Scottsdale / Paradise Valley — luxury staging" */
  area: string | null;
  /** Why they're a fit, in a line */
  note: string | null;
  instagram: string | null;
  phone: string | null;
  email: string | null;
}

export interface LeadPackGroup {
  title: string;
  /** Why this kind of partner matters to this business */
  blurb: string | null;
  leads: LeadPackLead[];
}

/** A public post from someone about to move */
export interface LeadPackPost {
  title: string;
  url: string;
  /** "r/AskPhoenix", "Craigslist" */
  source: string | null;
  /** "Dec 18" as written */
  posted: string | null;
  note: string | null;
  /** Moving within the area (not confirmed: worth a look) */
  confirmed: boolean;
}

export interface LeadPackPackage {
  name: string;
  totes: number;
  price_cents: number;
  /** "1 week", "per week" */
  period: string | null;
  dollies?: number;
  description?: string | null;
}

export interface LeadPack {
  business: {
    name: string;
    website: string | null;
    /** "Phoenix Valley" */
    area: string;
    /** Their brand color for the site mockup, "#E8649A" */
    color: string | null;
    /** A subdomain idea for the mockup, "prettypacked" */
    slug: string | null;
  };
  /** What we noticed about them, a few short lines */
  highlights: string[];
  /** Small things worth fixing we spotted (a broken link, a typo'd email) */
  catches: string[];
  /** Their packages, for the site mockup */
  packages: LeadPackPackage[];
  /** "Dec 8–22" */
  window: string | null;
  posts: LeadPackPost[];
  groups: LeadPackGroup[];
  /** The plan they told us they want: highlighted in place of our own suggestion */
  plan?: "own_brand" | "max" | "outside" | null;
}

export const LEAD_PACK_LIMITS = { groups: 12, leadsPerGroup: 30, posts: 30, packages: 6, highlights: 8, catches: 5 };

const str = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  return s || null;
};
const httpsUrl = (v: unknown): string | null => {
  let s = str(v, 500);
  if (!s) return null;
  if (/^http:\/\//i.test(s)) s = s.replace(/^http:/i, "https:");
  if (!/^https:\/\//i.test(s) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
};
const email = (v: unknown): string | null => {
  const s = str(v, 200)?.replace(/^["'<]+|["'>]+$/g, "").toLowerCase() ?? null;
  return s && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(s) ? s : null;
};
/** Digits for tel: links, kept as written for display */
const phone = (v: unknown): string | null => {
  const s = str(v, 40)?.replace(/^["']+|["']+$/g, "") ?? null;
  return s && (s.match(/\d/g) ?? []).length >= 10 ? s : null;
};
const instagram = (v: unknown): string | null => {
  const s = str(v, 200);
  if (!s) return null;
  const handle = s.match(/^@?([A-Za-z0-9._]{1,30})$/)?.[1];
  if (handle) return `https://www.instagram.com/${handle}/`;
  const u = httpsUrl(s);
  return u && /(^|\.)instagram\.com$/i.test(new URL(u).hostname) ? u : null;
};
const lines = (v: unknown, n: number, max = 300): string[] =>
  (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter((x): x is string => !!x).slice(0, n);

/** "tel:+14809304397" for a phone as written */
export function telHref(p: string): string {
  const d = p.replace(/\D/g, "");
  return `tel:+${d.length === 10 ? `1${d}` : d}`;
}

/** Instagram handle for display: "@openshawrealestategroup" */
export function igHandle(url: string): string {
  const h = url.match(/instagram\.com\/([^/?#]+)/i)?.[1];
  return h ? `@${h}` : "Instagram";
}

/** Domain for display: "prettypackedtotes.com" */
export function siteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** A posted pack, cleaned. null with a reason when there's nothing usable. */
export function normalizeLeadPack(raw: unknown): { ok: true; pack: LeadPack } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Send the pack as a JSON object." };
  const r = raw as Record<string, unknown>;
  const b = (r.business && typeof r.business === "object" ? r.business : {}) as Record<string, unknown>;
  const name = str(b.name, 80);
  if (!name) return { ok: false, error: "business.name is required." };
  const area = str(b.area, 60) ?? str(b.city, 60);
  if (!area) return { ok: false, error: "business.area is required (e.g. \"Phoenix Valley\")." };
  const color = str(b.color, 7);
  const slug = str(b.slug, 40)?.toLowerCase() ?? null;

  const lead = (x: unknown): LeadPackLead | null => {
    const l = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const n = str(l.name, 100);
    if (!n) return null;
    return { name: n, url: httpsUrl(l.url ?? l.website), area: str(l.area, 140), note: str(l.note, 300), instagram: instagram(l.instagram), phone: phone(l.phone), email: email(l.email) };
  };
  const groups = (Array.isArray(r.groups) ? r.groups : [])
    .map((g: Record<string, unknown>) => ({
      title: str(g?.title, 100) ?? "",
      blurb: str(g?.blurb, 300),
      leads: (Array.isArray(g?.leads) ? g.leads : []).map(lead).filter((l): l is LeadPackLead => !!l).slice(0, LEAD_PACK_LIMITS.leadsPerGroup),
    }))
    .filter((g) => g.title && g.leads.length)
    .slice(0, LEAD_PACK_LIMITS.groups);
  const posts = (Array.isArray(r.posts) ? r.posts : [])
    .map((p: Record<string, unknown>) => {
      const url = httpsUrl(p?.url);
      const title = str(p?.title, 160);
      return url && title ? { title, url, source: str(p?.source, 60), posted: str(p?.posted, 30), note: str(p?.note, 300), confirmed: p?.confirmed !== false } : null;
    })
    .filter((p): p is LeadPackPost => !!p)
    .slice(0, LEAD_PACK_LIMITS.posts);
  if (!groups.length && !posts.length) return { ok: false, error: "The pack has no leads: send groups[].leads or posts." };
  const packages = (Array.isArray(r.packages) ? r.packages : [])
    .map((p: Record<string, unknown>) => ({ name: str(p?.name, 60) ?? "", totes: Math.round(Number(p?.totes)), price_cents: Math.round(Number(p?.price_cents)), period: str(p?.period, 20) }))
    .filter((p) => p.name && p.totes > 0 && p.totes <= 500 && p.price_cents > 0 && p.price_cents <= 500_000)
    .slice(0, LEAD_PACK_LIMITS.packages);

  return {
    ok: true,
    pack: {
      business: {
        name,
        website: httpsUrl(b.website),
        area,
        color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
        slug: slug && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) ? slug : null,
      },
      highlights: lines(r.highlights, LEAD_PACK_LIMITS.highlights),
      catches: lines(r.catches, LEAD_PACK_LIMITS.catches),
      packages,
      window: str(r.window, 40),
      posts,
      groups,
      plan: r.plan === "own_brand" || r.plan === "max" || r.plan === "outside" ? r.plan : null,
    },
  };
}

/** Shown (and carried into signup) when we don't know their own packages */
const SAMPLE_PACKAGES: LeadPackPackage[] = [
  { name: "Apartment", totes: 15, price_cents: 9900, period: "1 week" },
  { name: "Home", totes: 30, price_cents: 14900, period: "1 week" },
  { name: "Large home", totes: 50, price_cents: 22900, period: "1 week" },
];

/** The packages on the pack's booking-page preview: theirs, else a sample */
export function packPackages(p: LeadPack): LeadPackPackage[] {
  return p.packages.length ? p.packages : SAMPLE_PACKAGES;
}

/** How many leads in a pack (posts + partners) */
export function leadPackCount(p: LeadPack): number {
  return p.posts.length + p.groups.reduce((n, g) => n + g.leads.length, 0);
}

/** A subdomain idea from the business name: "Pretty Packed | Moving Totes AZ" → "prettypacked" */
export function suggestPackSlug(name: string): string {
  const first = name.split(/[|–—:-]/)[0] ?? name;
  return (
    first
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 30) || "yourname"
  );
}

/** "Pretty Packed | Moving Totes AZ" → "Pretty Packed" */
export function shortPackName(p: LeadPack): string {
  return (p.business.name.split(/\s[|–—]\s/)[0] ?? p.business.name).trim();
}
