import zipcodes from "@/lib/zipcodes";
import { lookFor, type SiteLook } from "@/lib/site-look";
import { getServiceClient } from "@/lib/supabase-server";
import { fullStateName, parseRegionSlug, regionSlug } from "@/lib/server/region-pages";
import type { CoveredCity } from "@/lib/moving-guides";
import { billingAllowsLive, displayName, isDemoSlug, storefrontUrl, titleCase, type ToteBusinessPlan } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental city pages (/tote-rentals/<city-st>), generated from where live
// rental businesses deliver: a business's service ZIPs → the cities they
// sit in. New businesses (and new service areas) add their cities with no
// one writing a page.
// ═══════════════════════════════════════════════════════════════════════════

export interface ProviderPackage {
  name: string;
  toteCount: number;
  description: string | null;
  tiers: { duration_days: number; price_cents: number }[];
}

export interface CityRentalBusiness {
  name: string;
  slug: string;
  /** Booking site (<slug>.storage-network.app) */
  url: string;
  /** SEO profile on the main domain */
  profileUrl: string;
  plan: ToteBusinessPlan;
  logoUrl: string | null;
  color: string;
  /** How its site looks */
  look: SiteLook;
  tagline: string | null;
  homeCity: string | null;
  state: string | null;
  phone: string | null;
  /** Lowest package price, cents */
  fromCents: number | null;
  packages: ProviderPackage[];
  /** Delivery and pickup windows the business offers ("8–10am") */
  timeWindows: string[];
  minNoticeDays: number;
  /** Rentals picked up and finished */
  completedJobs: number;
  /** Shown reviews only (the business chooses), when it shows any */
  rating: { value: number; count: number } | null;
  /** The city's ZIPs it delivers to (on a city page; else all of them) */
  zipsHere: string[];
  zipsCovered: number;
  /** Based in this city (on a city page) */
  local: boolean;
  googleUrl: string | null;
  sameAs: string[];
  /** Last change to its profile or prices */
  updatedAt: string;
}

export interface ToteRentalCity {
  slug: string;
  city: string;
  stateCode: string;
  stateName: string;
  zips: string[];
}

/** "omaha-ne" → Omaha, NE and its ZIP codes (null if it isn't a real city). */
export function resolveToteRentalCity(slug: string): ToteRentalCity | null {
  const parsed = parseRegionSlug((slug ?? "").toLowerCase());
  if (!parsed) return null;
  const state = parsed.stateCode.toUpperCase();
  const cityGuess = parsed.citySlugPart.replace(/-/g, " ");
  const rows = (zipcodes.lookupByName(cityGuess, state) ?? []).filter((z) => regionSlug(z.city, z.state) === slug.toLowerCase());
  if (!rows.length) return null;
  return {
    slug: slug.toLowerCase(),
    city: titleCase(rows[0].city),
    stateCode: state,
    stateName: fullStateName(state),
    zips: Array.from(new Set(rows.map((r) => String(r.zip)))),
  };
}

type BizRow = {
  id: string;
  custom_domain?: string | null;
  name: string;
  slug: string;
  plan: ToteBusinessPlan;
  logo_url: string | null;
  brand_color: string;
  tagline: string | null;
  city: string | null;
  state: string | null;
  home_zip: string | null;
  contact_phone: string | null;
  subscription_status: string;
  billing: string;
  payments_enabled: boolean;
  show_reviews: boolean;
  service_zips: string[];
  time_windows: string[] | null;
  min_notice_days: number | null;
  website_url: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  google_url: string | null;
  updated_at: string;
  look: unknown;
  max_marketing_status: string | null;
  tote_business_packages: { name: string; description: string | null; tote_count: number; pricing_tiers: { duration_days: number; price_cents: number }[]; active: boolean; sort_order: number | null; updated_at: string | null }[];
};

const BIZ_SELECT =
  "id, name, slug, plan, logo_url, brand_color, tagline, city, state, home_zip, contact_phone, subscription_status, billing, payments_enabled, show_reviews, service_zips, time_windows, min_notice_days, website_url, instagram_url, facebook_url, google_url, updated_at, look, custom_domain, max_marketing_status, tote_business_packages ( name, description, tote_count, pricing_tiers, active, sort_order, updated_at )";

/** Live, paid-up, real (not demo) rental businesses; those delivering to any of `zips` if given. */
async function liveBusinesses(zips?: string[]): Promise<BizRow[]> {
  let q = getServiceClient()
    .from("tote_businesses")
    .select(BIZ_SELECT)
    .eq("status", "live")
    .in("subscription_status", ["active", "trialing", "past_due"]);
  if (zips) q = q.overlaps("service_zips", zips);
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as BizRow[]).filter((b) => billingAllowsLive(b) && !isDemoSlug(b.slug));
}

/** The SEO profile's address on the main domain. */
export function providerPath(slug: string): string {
  return `/providers/${slug}`;
}

type Stats = { completed: Map<string, number>; ratings: Map<string, { sum: number; count: number }> };

/** Finished rentals and shown-review ratings for these businesses, in two queries. */
async function statsFor(rows: BizRow[]): Promise<Stats> {
  const ids = rows.map((r) => r.id);
  const completed = new Map<string, number>();
  const ratings = new Map<string, { sum: number; count: number }>();
  if (!ids.length) return { completed, ratings };
  const db = getServiceClient();
  const showing = rows.filter((r) => r.show_reviews).map((r) => r.id);
  const [done, rated] = await Promise.all([
    db.from("tote_business_bookings").select("business_id").in("business_id", ids).eq("status", "returned").eq("is_seed", false).limit(20000),
    showing.length
      ? db.from("tote_business_reviews").select("business_id, rating").in("business_id", showing).eq("shown", true).limit(20000)
      : Promise.resolve({ data: [] as { business_id: string; rating: number }[] }),
  ]);
  for (const r of (done.data ?? []) as { business_id: string }[]) completed.set(r.business_id, (completed.get(r.business_id) ?? 0) + 1);
  for (const r of (rated.data ?? []) as { business_id: string; rating: number }[]) {
    if (!(r.rating >= 1 && r.rating <= 5)) continue;
    const x = ratings.get(r.business_id) ?? { sum: 0, count: 0 };
    x.sum += r.rating;
    x.count += 1;
    ratings.set(r.business_id, x);
  }
  return { completed, ratings };
}

function toListing(b: BizRow, stats: Stats, city?: ToteRentalCity): CityRentalBusiness {
  const packages: ProviderPackage[] = (b.tote_business_packages ?? [])
    .filter((p) => p.active)
    .sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0))
    .map((p) => ({ name: p.name, toteCount: p.tote_count, description: p.description, tiers: [...(p.pricing_tiers ?? [])].sort((x, y) => x.duration_days - y.duration_days) }));
  const prices = packages.flatMap((p) => p.tiers.map((t) => t.price_cents));
  const r = stats.ratings.get(b.id);
  const homeCity = b.city ? titleCase(b.city) : null;
  const cityZips = city ? new Set(city.zips) : null;
  const zipsHere = (b.service_zips ?? []).filter((z) => !cityZips || cityZips.has(z)).sort();
  const updatedAt = [b.updated_at, ...(b.tote_business_packages ?? []).map((p) => p.updated_at)].filter((x): x is string => !!x).sort().at(-1) ?? b.updated_at;
  return {
    name: displayName({ plan: b.plan, name: b.name, city: b.city }),
    slug: b.slug,
    url: storefrontUrl(b.slug, b.custom_domain),
    profileUrl: providerPath(b.slug),
    plan: b.plan,
    logoUrl: b.plan === "own_brand" ? b.logo_url : null,
    ...(() => {
      const { look, color } = lookFor(b);
      return { look, color };
    })(),
    tagline: b.tagline,
    homeCity,
    state: b.state ? b.state.toUpperCase().slice(0, 2) : null,
    phone: b.contact_phone,
    fromCents: prices.length ? Math.min(...prices) : null,
    packages,
    timeWindows: b.time_windows ?? [],
    minNoticeDays: b.min_notice_days ?? 0,
    completedJobs: stats.completed.get(b.id) ?? 0,
    rating: r && r.count ? { value: Math.round((r.sum / r.count) * 10) / 10, count: r.count } : null,
    zipsHere,
    zipsCovered: zipsHere.length,
    local: !!city && !!b.home_zip && citySlugForZip(b.home_zip) === city.slug,
    googleUrl: b.google_url,
    sameAs: [b.google_url, b.instagram_url, b.facebook_url, b.plan === "own_brand" ? b.website_url : null].filter((x): x is string => !!x),
    updatedAt,
  };
}

/**
 * Live rental businesses that deliver anywhere in the city, the featured one
 * first: based in the city, then covering more of its ZIPs, then rated and
 * proven (finished rentals).
 */
export async function businessesForCity(city: ToteRentalCity): Promise<CityRentalBusiness[]> {
  const rows = await liveBusinesses(city.zips);
  const stats = await statsFor(rows);
  return rows
    .map((b) => toListing(b, stats, city))
    .sort(
      (a, b) =>
        Number(b.local) - Number(a.local) ||
        b.zipsCovered - a.zipsCovered ||
        (b.rating?.count ?? 0) - (a.rating?.count ?? 0) ||
        b.completedJobs - a.completedJobs ||
        a.name.localeCompare(b.name),
    );
}

export interface AreaReview {
  business: string;
  businessSlug: string;
  name: string;
  rating: number;
  body: string | null;
  date: string;
}

/** Recent shown reviews from rentals delivered in the city, by businesses that show reviews. */
export async function reviewsForCity(city: ToteRentalCity, businesses: CityRentalBusiness[], limit = 6): Promise<AreaReview[]> {
  if (!businesses.length) return [];
  const db = getServiceClient();
  const { data: biz } = await db.from("tote_businesses").select("id, slug, show_reviews").in("slug", businesses.map((b) => b.slug));
  const showing = (biz ?? []).filter((b) => b.show_reviews);
  if (!showing.length) return [];
  const slugOf = new Map(showing.map((b) => [b.id as string, b.slug as string]));
  const { data } = await db
    .from("tote_business_reviews")
    .select("business_id, customer_name, rating, body, created_at, tote_business_bookings!inner ( delivery_zip )")
    .in("business_id", [...slugOf.keys()])
    .eq("shown", true)
    .in("tote_business_bookings.delivery_zip", city.zips)
    .order("created_at", { ascending: false })
    .limit(limit);
  const nameOf = new Map(businesses.map((b) => [b.slug, b.name]));
  return ((data ?? []) as unknown as { business_id: string; customer_name: string; rating: number; body: string | null; created_at: string }[]).map((r) => {
    const slug = slugOf.get(r.business_id)!;
    return { business: nameOf.get(slug) ?? slug, businessSlug: slug, name: r.customer_name, rating: r.rating, body: r.body, date: r.created_at };
  });
}

export interface ProviderProfile extends CityRentalBusiness {
  /** Cities it delivers to, home city first */
  cities: CityPageLink[];
  serviceZips: string[];
  reviews: { name: string; rating: number; body: string | null; date: string }[];
}

/** A live business's profile (null for drafts, unpaid and demo businesses). */
export async function providerProfile(slug: string): Promise<ProviderProfile | null> {
  const s = (slug ?? "").toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(s) || isDemoSlug(s)) return null;
  const { data, error } = await getServiceClient().from("tote_businesses").select(BIZ_SELECT).eq("slug", s).eq("status", "live").maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as BizRow;
  if (!billingAllowsLive(row)) return null;
  const stats = await statsFor([row]);
  const { data: reviews } = row.show_reviews
    ? await getServiceClient()
        .from("tote_business_reviews")
        .select("customer_name, rating, body, created_at")
        .eq("business_id", row.id)
        .eq("shown", true)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: [] };
  return {
    ...toListing(row, stats),
    cities: cityPagesForZips(row.service_zips ?? [], row.home_zip),
    serviceZips: [...(row.service_zips ?? [])].sort(),
    reviews: (reviews ?? []).map((r) => ({ name: r.customer_name as string, rating: r.rating as number, body: (r.body as string | null) ?? null, date: r.created_at as string })),
  };
}

/** One live business's listing by id (packages, rating, finished jobs), or null if it isn't live. */
export async function listingById(id: string): Promise<CityRentalBusiness | null> {
  const { data, error } = await getServiceClient().from("tote_businesses").select(BIZ_SELECT).eq("id", id).eq("status", "live").maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as BizRow;
  if (!billingAllowsLive(row) || isDemoSlug(row.slug)) return null;
  return toListing(row, await statsFor([row]));
}

export interface CityPageLink {
  slug: string;
  city: string;
  stateCode: string;
  /** How many of the business's service ZIPs are in this city */
  zipCount: number;
}

/**
 * The city pages a set of service ZIPs puts a business on: home city first,
 * then the cities it covers most of.
 */
export function cityPagesForZips(zips: string[], homeZip?: string | null): CityPageLink[] {
  const byCity = new Map<string, CityPageLink>();
  for (const zip of zips) {
    const info = zipcodes.lookup(zip);
    if (!info) continue;
    const slug = regionSlug(info.city, info.state);
    const hit = byCity.get(slug);
    if (hit) hit.zipCount++;
    else byCity.set(slug, { slug, city: titleCase(info.city), stateCode: info.state, zipCount: 1 });
  }
  const home = homeZip ? zipcodes.lookup(homeZip) : undefined;
  const homeSlug = home ? regionSlug(home.city, home.state) : null;
  return [...byCity.values()].sort(
    (a, b) => Number(b.slug === homeSlug) - Number(a.slug === homeSlug) || b.zipCount - a.zipCount || a.city.localeCompare(b.city),
  );
}

/** Every city a live rental business delivers to (for the sitemap). */
export async function toteRentalCitySlugs(): Promise<string[]> {
  const slugs = new Set<string>();
  for (const b of await liveBusinesses()) {
    for (const zip of b.service_zips ?? []) {
      const info = zipcodes.lookup(zip);
      if (info) slugs.add(regionSlug(info.city, info.state));
    }
  }
  return [...slugs];
}

export interface DirectoryCity {
  slug: string;
  city: string;
  stateCode: string;
  stateName: string;
  /** Live businesses delivering anywhere in it */
  businesses: number;
}

/** Every city with a live rental business, for the /tote-rentals directory. */
export async function toteRentalDirectory(): Promise<DirectoryCity[]> {
  const byCity = new Map<string, DirectoryCity & { seen: Set<string> }>();
  for (const b of await liveBusinesses()) {
    for (const zip of b.service_zips ?? []) {
      const info = zipcodes.lookup(zip);
      if (!info) continue;
      const slug = regionSlug(info.city, info.state);
      let c = byCity.get(slug);
      if (!c) {
        c = { slug, city: titleCase(info.city), stateCode: info.state, stateName: fullStateName(info.state), businesses: 0, seen: new Set() };
        byCity.set(slug, c);
      }
      if (!c.seen.has(b.slug)) {
        c.seen.add(b.slug);
        c.businesses++;
      }
    }
  }
  return [...byCity.values()]
    .map(({ seen: _seen, ...c }) => c)
    .sort((a, b) => a.stateName.localeCompare(b.stateName) || a.city.localeCompare(b.city));
}

/** The city page for a ZIP code ("68102" → "omaha-ne"). */
export function citySlugForZip(zip: string): string | null {
  if (!/^\d{5}$/.test(zip ?? "")) return null;
  const info = zipcodes.lookup(zip);
  return info ? regionSlug(info.city, info.state) : null;
}

export interface LiveStorefront {
  name: string;
  slug: string;
  url: string;
  /** Last change to its profile or prices (sitemap lastmod) */
  updatedAt: string;
  tagline: string | null;
  homeCity: string | null;
  /** Lowest package price, cents */
  fromCents: number | null;
  /** Cities it delivers to, home city first */
  cities: CityPageLink[];
}

/** Every live rental business's booking site (sitemap, llms.txt). */
export async function liveStorefronts(): Promise<LiveStorefront[]> {
  const none: Stats = { completed: new Map(), ratings: new Map() };
  return (await liveBusinesses()).map((b) => {
    const l = toListing(b, none);
    return {
      name: l.name,
      slug: l.slug,
      url: l.url,
      updatedAt: l.updatedAt,
      tagline: l.tagline,
      homeCity: l.homeCity,
      fromCents: l.fromCents,
      cities: cityPagesForZips(b.service_zips ?? [], b.home_zip),
    };
  });
}

/**
 * Every city a live business delivers to, with where it is and how much of
 * it is covered: what the moving-guide engine groups into markets.
 */
export async function coveredCities(): Promise<CoveredCity[]> {
  const byCity = new Map<string, CoveredCity & { zipSet: Set<string> }>();
  for (const b of await liveBusinesses()) {
    const home = b.home_zip ? citySlugForZip(b.home_zip) : null;
    for (const zip of b.service_zips ?? []) {
      const info = zipcodes.lookup(zip);
      if (!info) continue;
      const slug = regionSlug(info.city, info.state);
      let c = byCity.get(slug);
      if (!c) {
        c = {
          slug,
          city: titleCase(info.city),
          stateCode: info.state,
          lat: Number(info.latitude),
          lng: Number(info.longitude),
          coveredZips: 0,
          totalZips: (zipcodes.lookupByName(info.city, info.state) ?? []).length || 1,
          businesses: [],
          home: false,
          zipSet: new Set(),
        };
        byCity.set(slug, c);
      }
      c.zipSet.add(zip);
      if (!c.businesses.includes(b.slug)) c.businesses.push(b.slug);
      if (home === slug) c.home = true;
    }
  }
  return [...byCity.values()]
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng))
    .map(({ zipSet, ...c }) => ({ ...c, coveredZips: zipSet.size }));
}

/** Live businesses delivering to this ZIP, best first: based in its city, then covering more of it. */
export async function businessesForZip(zip: string): Promise<(CityRentalBusiness & { id: string })[]> {
  const slug = citySlugForZip(zip);
  const city = slug ? resolveToteRentalCity(slug) : null;
  if (!city) return [];
  const rows = await liveBusinesses([zip]);
  const stats = await statsFor(rows);
  return rows
    .map((b) => ({ ...toListing(b, stats, city), id: b.id }))
    .sort((a, b) => Number(b.local) - Number(a.local) || b.zipsCovered - a.zipsCovered || b.completedJobs - a.completedJobs || a.name.localeCompare(b.name));
}

/** Which of these ZIPs some live business now delivers to. */
export async function coveredZipsAmong(zips: string[]): Promise<Set<string>> {
  if (!zips.length) return new Set();
  const want = new Set(zips);
  const out = new Set<string>();
  for (const b of await liveBusinesses(zips)) for (const z of b.service_zips ?? []) if (want.has(z)) out.add(z);
  return out;
}
