import "server-only";
import { randomBytes } from "node:crypto";
import { getServiceClient } from "@/lib/supabase-server";
import zipcodes from "@/lib/zipcodes";
import { normalizeLeadPack, shortPackName, suggestPackSlug, type LeadPack } from "@/lib/lead-pack";
import { stateOf } from "@/lib/lead-research";
import { packContacts, packPackageRows } from "@/lib/pack-signup";

// Lead packs (src/lib/lead-pack.ts): saved here, shown at /rentals/for/<token>.

const db = () => getServiceClient();
const BASE = "https://storage-network.app";
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export const leadPackUrl = (token: string) => `${BASE}/rentals/for/${token}`;

/** Save a pack (from Grokbot or an admin). Returns its private page. */
export async function saveLeadPack(
  raw: unknown,
  meta: { source?: "grokbot" | "gemini" | "admin"; website?: string | null; area?: string | null } = {},
): Promise<{ ok: true; url: string; token: string } | { ok: false; error: string }> {
  const n = normalizeLeadPack(raw);
  if (!n.ok) return n;
  const token = randomBytes(12).toString("base64url");
  const { error } = await db()
    .from("tote_lead_packs")
    .insert({
      token,
      business_name: n.pack.business.name,
      pack: n.pack,
      source: meta.source ?? "grokbot",
      website: meta.website ?? n.pack.business.website,
      area: meta.area ?? n.pack.business.area,
    });
  if (error) return { ok: false, error: "Couldn't save the pack." };
  return { ok: true, url: leadPackUrl(token), token };
}

/** The pack for its page, or null (unknown or expired). Counts the view. */
export async function viewLeadPack(token: string, count: boolean): Promise<LeadPack | null> {
  if (!TOKEN.test(token ?? "")) return null;
  const { data } = await db().from("tote_lead_packs").select("id, pack, expires_at, views, first_viewed_at").eq("token", token).maybeSingle();
  if (!data || new Date(data.expires_at as string).getTime() < Date.now()) return null;
  const n = normalizeLeadPack(data.pack);
  if (!n.ok) return null;
  if (count) {
    const now = new Date().toISOString();
    await db()
      .from("tote_lead_packs")
      .update({ views: ((data.views as number) ?? 0) + 1, last_viewed_at: now, ...(data.first_viewed_at ? {} : { first_viewed_at: now }) })
      .eq("id", data.id as string);
  }
  return n.pack;
}

/** They tapped through to see the platform. */
export async function countLeadPackClick(token: string): Promise<void> {
  if (!TOKEN.test(token ?? "")) return;
  const { data } = await db().from("tote_lead_packs").select("id, clicks").eq("token", token).maybeSingle();
  if (!data) return;
  await db().from("tote_lead_packs").update({ clicks: ((data.clicks as number) ?? 0) + 1, last_clicked_at: new Date().toISOString() }).eq("id", data.id as string);
}

export interface LeadPackSummary {
  token: string;
  url: string;
  business: string;
  website: string | null;
  area: string | null;
  source: string;
  created_at: string;
  expires_at: string;
  views: number;
  first_viewed_at: string | null;
  clicks: number;
  last_clicked_at: string | null;
  /** On Storage Network now: their business */
  signed_up: { slug: string; status: string } | null;
  leads: number;
}

type PackRow = {
  token: string;
  business_name: string;
  website: string | null;
  area: string | null;
  source: string;
  created_at: string;
  expires_at: string;
  views: number;
  first_viewed_at: string | null;
  clicks: number;
  last_clicked_at: string | null;
  pack: LeadPack;
  tote_businesses: { slug: string; status: string } | null;
};

/** Packs, newest first, with how they were received (and the pack itself when asked) */
export async function listLeadPacks(opts: { since?: string | null; limit?: number; withPack?: boolean } = {}): Promise<(LeadPackSummary & { pack?: LeadPack })[]> {
  let q = db()
    .from("tote_lead_packs")
    .select("token, business_name, website, area, source, created_at, expires_at, views, first_viewed_at, clicks, last_clicked_at, pack, tote_businesses(slug, status)")
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(opts.limit ?? 50, 1), 200));
  if (opts.since && !Number.isNaN(Date.parse(opts.since))) q = q.gte("created_at", new Date(opts.since).toISOString());
  const { data } = await q;
  return ((data ?? []) as unknown as PackRow[]).map((r) => ({
    token: r.token,
    url: leadPackUrl(r.token),
    business: r.business_name,
    website: r.website,
    area: r.area,
    source: r.source,
    created_at: r.created_at,
    expires_at: r.expires_at,
    views: r.views ?? 0,
    first_viewed_at: r.first_viewed_at,
    clicks: r.clicks ?? 0,
    last_clicked_at: r.last_clicked_at,
    signed_up: r.tote_businesses ?? null,
    leads: (r.pack?.groups ?? []).reduce((n, g) => n + (g.leads?.length ?? 0), 0),
    ...(opts.withPack ? { pack: r.pack } : {}),
  }));
}

/** "Mesa, AZ" → the city and state. "Phoenix Valley" → neither: they fill it in. */
export function packPlace(area: string): { city: string; state: string } {
  const state = stateOf(area)?.abbr.toUpperCase() ?? "";
  const m = /^([^,&/]+),\s*([A-Za-z .]+)$/.exec(area.trim());
  const city = m?.[1].trim() ?? "";
  return { city: city && state && zipcodes.lookupByName(city, state).length ? city : "", state };
}

export interface PackSignup {
  name: string;
  slug: string;
  city: string;
  state: string;
  partners: number;
}

/** What signup fills in from a pack, or null (unknown, expired, or already used). Doesn't count a view. */
export async function packSignup(token: string): Promise<PackSignup | null> {
  if (!TOKEN.test(token ?? "")) return null;
  const { data } = await db().from("tote_lead_packs").select("business_id").eq("token", token).maybeSingle();
  if (!data || data.business_id) return null;
  const pack = await viewLeadPack(token, false);
  if (!pack) return null;
  return {
    name: shortPackName(pack),
    slug: pack.business.slug ?? suggestPackSlug(pack.business.name),
    ...packPlace(pack.business.area),
    partners: pack.groups.reduce((n, g) => n + g.leads.length, 0),
  };
}

/**
 * A new business signed up from its pack: tie the pack to it (first signup
 * only), and carry over what the pack showed: color, website, packages, and the
 * partners as Sales contacts. Nobody is contacted. Returns false when the
 * pack can't be used, so signup seeds the starter packages instead.
 */
export async function claimPackForBusiness(token: string, businessId: string, plan: "network" | "own_brand"): Promise<boolean> {
  const pack = await viewLeadPack(token, false);
  if (!pack) return false;
  const { data: claimed } = await db().from("tote_lead_packs").update({ business_id: businessId }).eq("token", token).is("business_id", null).select("id").maybeSingle();
  if (!claimed) return false;

  if (plan === "own_brand") {
    const brand = { ...(pack.business.color ? { brand_color: pack.business.color.toUpperCase() } : {}), ...(pack.business.website ? { website_url: pack.business.website } : {}) };
    if (Object.keys(brand).length) {
      const { error } = await db().from("tote_businesses").update(brand).eq("id", businessId);
      if (error) console.error("[LeadPack] brand carry-over failed:", error.message);
    }
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const contacts = packContacts(pack, today);
  if (contacts.length) {
    const { error } = await db().from("tote_business_contacts").insert(contacts.map((c) => ({ ...c, business_id: businessId })));
    if (error) console.error("[LeadPack] contact import failed:", error.message);
    else await db().from("tote_lead_packs").update({ imported_contacts: contacts.length }).eq("id", claimed.id as string);
  }

  const { error } = await db()
    .from("tote_business_packages")
    .insert(packPackageRows(pack).map((p, i) => ({ ...p, business_id: businessId, sort_order: i })));
  if (error) console.error("[LeadPack] package carry-over failed:", error.message);
  return !error;
}

/** They signed up: tie the pack to their business (by slug), so Grokbot carries on for them */
export async function linkLeadPack(token: string, slug: string | null): Promise<{ ok: boolean; error?: string }> {
  if (!TOKEN.test(token ?? "")) return { ok: false, error: "Unknown pack." };
  let businessId: string | null = null;
  if (slug) {
    const { data } = await db().from("tote_businesses").select("id").eq("slug", slug.trim().toLowerCase()).maybeSingle();
    if (!data) return { ok: false, error: `No business with the address ${slug}.` };
    businessId = data.id as string;
  }
  const { error } = await db().from("tote_lead_packs").update({ business_id: businessId }).eq("token", token);
  return error ? { ok: false, error: "Couldn't save that." } : { ok: true };
}
