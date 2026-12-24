import "server-only";
import { readLook, type StoredLook } from "@/lib/site-look";
import { randomBytes } from "node:crypto";
import { getServiceClient } from "@/lib/supabase-server";
import zipcodes from "@/lib/zipcodes";
import { normalizeLeadPack, shortPackName, suggestPackSlug, type LeadPack } from "@/lib/lead-pack";
import { stateOf } from "@/lib/lead-research";
import { packContacts, packPackageRows } from "@/lib/pack-signup";
import { mergeDetails, recommendPlan, storedDetails, type PackDetails } from "@/lib/pack-details";
import { ensurePackDetails, fillBusiness } from "@/lib/server/pack-details";

// Lead packs (src/lib/lead-pack.ts): saved here, shown at /rentals/for/<token>.

const db = () => getServiceClient();
const BASE = "https://storage-network.app";
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export const leadPackUrl = (token: string) => `${BASE}/rentals/for/${token}`;

/** Save a pack (from Grokbot or an admin). Returns its private page. */
export async function saveLeadPack(
  raw: unknown,
  meta: { source?: "grokbot" | "gemini" | "admin"; website?: string | null; area?: string | null; details?: PackDetails | null } = {},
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
      ...(meta.details ? { details: meta.details } : {}),
    });
  if (error) return { ok: false, error: "Couldn't save the pack." };
  return { ok: true, url: leadPackUrl(token), token };
}

export interface PackWithDetails extends LeadPack {
  details: PackDetails | null;
  /** Their site's look, once made */
  look: StoredLook | null;
}

/** Their site's packages, dollies and color, where the pack didn't have them */
function withDetails(pack: LeadPack, details: PackDetails | null, look: StoredLook | null): PackWithDetails {
  if (!details) return { ...pack, details, look };
  const known = (p: { name: string; totes: number }) => details.packages.find((d) => d.totes === p.totes && d.name.toLowerCase() === p.name.toLowerCase()) ?? details.packages.find((d) => d.totes === p.totes);
  const packages = pack.packages.length ? pack.packages.map((p) => ({ ...p, period: p.period ?? known(p)?.period ?? null, dollies: known(p)?.dollies ?? 0, description: known(p)?.description ?? null })) : details.packages;
  return { ...pack, business: { ...pack.business, color: pack.business.color ?? details.color }, packages, details, look };
}

/** The pack for its page, or null (unknown or expired). Counts the view. */
export async function viewLeadPack(token: string, count: boolean): Promise<PackWithDetails | null> {
  if (!TOKEN.test(token ?? "")) return null;
  const { data } = await db().from("tote_lead_packs").select("id, pack, details, look, expires_at, views, first_viewed_at").eq("token", token).maybeSingle();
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
  return withDetails(n.pack, storedDetails(data.details), readLook(data.look));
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
  /** Their website and what we know for the /max form */
  website: string | null;
  email: string | null;
  phone: string | null;
  zip: string | null;
  radiusMiles: number | null;
  fromCents: number | null;
  /** The plan the pack page pointed out */
  recommended: "own_brand" | "max" | "outside" | null;
}

/** What signup fills in from a pack, or null (unknown, expired, or already used). Doesn't count a view. */
export async function packSignup(token: string): Promise<PackSignup | null> {
  if (!TOKEN.test(token ?? "")) return null;
  const { data } = await db().from("tote_lead_packs").select("business_id").eq("token", token).maybeSingle();
  if (!data || data.business_id) return null;
  const pack = await viewLeadPack(token, false);
  if (!pack) return null;
  const d = pack.details;
  return {
    name: shortPackName(pack),
    slug: pack.business.slug ?? suggestPackSlug(pack.business.name),
    ...(d?.city && d.state ? { city: d.city, state: d.state } : packPlace(pack.business.area)),
    partners: pack.groups.reduce((n, g) => n + g.leads.length, 0),
    website: pack.business.website,
    email: d?.email ?? null,
    phone: d?.phone ?? null,
    zip: d?.zip ?? null,
    radiusMiles: d?.radiusMiles ?? null,
    fromCents: pack.packages.length ? Math.min(...pack.packages.map((p) => p.price_cents)) : null,
    recommended: recommendPlan(d, pack.business.website, pack.plan)?.plan ?? null,
  };
}

/**
 * A new business signed up from its pack: tie the pack to it (first signup
 * only), and carry over what the pack showed: color, website, packages, and the
 * partners as Sales contacts. Nobody is contacted. Returns false when the
 * pack can't be used, so signup seeds the starter packages instead.
 */
export async function claimPackForBusiness(token: string, businessId: string): Promise<boolean> {
  // The full read of their website, usually done while they filled in the form. If it's slow, the quick one fills in.
  await Promise.race([ensurePackDetails(token, "full").catch(() => null), new Promise((r) => setTimeout(r, 25_000))]);
  const pack = await viewLeadPack(token, false);
  if (!pack) return false;
  let { data: claimed } = await db().from("tote_lead_packs").update({ business_id: businessId }).eq("token", token).is("business_id", null).select("id").maybeSingle();
  if (!claimed) {
    // Theirs since they started on marketing only, and nothing carried over yet
    const { data: theirs } = await db().from("tote_lead_packs").select("id, imported_contacts").eq("token", token).eq("business_id", businessId).maybeSingle();
    const { count } = await db().from("tote_business_packages").select("id", { count: "exact", head: true }).eq("business_id", businessId);
    if (!theirs || theirs.imported_contacts || count) return false;
    claimed = { id: theirs.id };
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
  // The site they saw in the pack is the site they get
  if (pack.look) await db().from("tote_businesses").update({ look: pack.look }).eq("id", businessId).is("look", null);
  const details = mergeDetails(pack.details, { color: pack.business.color ?? pack.details?.color ?? pack.look?.color ?? null });
  await fillBusiness(businessId, { ...details, color: pack.business.color ?? details.color }, {
    fresh: true,
    website: pack.business.website,
    also: !error && pack.packages.length ? ["packages"] : [],
    samplePrices: !pack.packages.length,
  }).catch((e) => console.error("[LeadPack] details carry-over failed:", e));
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
