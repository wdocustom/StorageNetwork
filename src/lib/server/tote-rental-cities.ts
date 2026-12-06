import zipcodes from "zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { fullStateName, parseRegionSlug, regionSlug } from "@/lib/server/region-pages";
import { billingAllowsLive, displayName, storefrontUrl, titleCase, type ToteBusinessPlan } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental city pages (/tote-rentals/<city-st>), generated from where live
// rental businesses deliver: a business's service ZIPs → the cities they
// sit in. New businesses (and new service areas) add their cities with no
// one writing a page.
// ═══════════════════════════════════════════════════════════════════════════

export interface CityRentalBusiness {
  name: string;
  slug: string;
  url: string;
  plan: ToteBusinessPlan;
  logoUrl: string | null;
  color: string;
  tagline: string | null;
  homeCity: string | null;
  /** Lowest package price, cents */
  fromCents: number | null;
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
  name: string;
  slug: string;
  plan: ToteBusinessPlan;
  logo_url: string | null;
  brand_color: string;
  tagline: string | null;
  city: string | null;
  subscription_status: string;
  billing: string;
  payments_enabled: boolean;
  service_zips: string[];
  tote_business_packages: { pricing_tiers: { price_cents: number }[]; active: boolean }[];
};

async function liveBusinesses(zips?: string[]): Promise<BizRow[]> {
  let q = getServiceClient()
    .from("tote_businesses")
    .select("name, slug, plan, logo_url, brand_color, tagline, city, subscription_status, billing, payments_enabled, service_zips, tote_business_packages ( pricing_tiers, active )")
    .eq("status", "live")
    .or("subscription_status.in.(active,trialing,past_due),and(billing.eq.per_booking,payments_enabled.eq.true)");
  if (zips) q = q.overlaps("service_zips", zips);
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as BizRow[]).filter(billingAllowsLive);
}

/** Live rental businesses that deliver anywhere in the city. */
export async function businessesForCity(city: ToteRentalCity): Promise<CityRentalBusiness[]> {
  const rows = await liveBusinesses(city.zips);
  return rows
    .map((b) => {
      const prices = (b.tote_business_packages ?? []).filter((p) => p.active).flatMap((p) => (p.pricing_tiers ?? []).map((t) => t.price_cents));
      return {
        name: displayName({ plan: b.plan, name: b.name, city: b.city }),
        slug: b.slug,
        url: storefrontUrl(b.slug),
        plan: b.plan,
        logoUrl: b.plan === "own_brand" ? b.logo_url : null,
        color: b.brand_color,
        tagline: b.tagline,
        homeCity: b.city ? titleCase(b.city) : null,
        fromCents: prices.length ? Math.min(...prices) : null,
      };
    })
    .sort((a, b) => Number(!!b.homeCity && b.homeCity.toLowerCase() === city.city.toLowerCase()) - Number(!!a.homeCity && a.homeCity.toLowerCase() === city.city.toLowerCase()));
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
  tagline: string | null;
  homeCity: string | null;
  /** Lowest package price, cents */
  fromCents: number | null;
  /** Cities it delivers to, home city first */
  cities: CityPageLink[];
}

/** Every live rental business's booking site (sitemap, llms.txt). */
export async function liveStorefronts(): Promise<LiveStorefront[]> {
  return (await liveBusinesses()).map((b) => {
    const prices = (b.tote_business_packages ?? []).filter((p) => p.active).flatMap((p) => (p.pricing_tiers ?? []).map((t) => t.price_cents));
    return {
      name: displayName({ plan: b.plan, name: b.name, city: b.city }),
      slug: b.slug,
      url: storefrontUrl(b.slug),
      tagline: b.tagline,
      homeCity: b.city ? titleCase(b.city) : null,
      fromCents: prices.length ? Math.min(...prices) : null,
      cities: cityPagesForZips(b.service_zips ?? []),
    };
  });
}
