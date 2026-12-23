import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { CATEGORIES_WITH_OWN_PAGES, categoryPath, planPagePathsAll, visibleCategories } from "@/lib/catalog";
import { liveStorefronts, toteRentalCitySlugs } from "@/lib/server/tote-rental-cities";
import { publishedGuides } from "@/lib/server/moving-guides";
import { publishedStorySlugs } from "@/lib/server/success-stories";
import { PAGE_UPDATED, type DatedPage } from "@/lib/sitemap-dates";
import {
  getInstallerDerivedRegions,
  loadActiveInstallerRows,
  regionSlugsWithInstallers,
  regionSlug as buildRegionSlug,
} from "@/lib/server/region-pages";

// ═══════════════════════════════════════════════════════════════════════════
// Dynamic Sitemap — Static Routes + Dynamic Installer Portfolios
//
// Queries Supabase for ALL profiles with slugs (including suspended
// installers whose portfolios still resolve to the inactive overlay).
// This ensures every /p/[slug] URL is indexed by search engines and
// AI crawlers for maximum GEO coverage.
// ═══════════════════════════════════════════════════════════════════════════

const BASE = "https://storage-network.app";

// ── Regional installer hubs for local AI search relevance ────────────────
const INSTALLER_REGIONS = [
  // ── Original regions ──────────────────────────────────────────────────
  { slug: "miami-fl" },
  { slug: "orlando-fl" },
  { slug: "omaha-ne" },
  { slug: "denver-co" },
  { slug: "salt-lake-city-ut" },
  { slug: "new-york-ny" },
  { slug: "new-jersey-nj" },
  { slug: "pennsylvania-pa" },
  // ── 50 additional metro areas ─────────────────────────────────────────
  { slug: "atlanta-ga" },
  { slug: "charlotte-nc" },
  { slug: "raleigh-nc" },
  { slug: "nashville-tn" },
  { slug: "dallas-tx" },
  { slug: "fort-worth-tx" },
  { slug: "houston-tx" },
  { slug: "san-antonio-tx" },
  { slug: "austin-tx" },
  { slug: "phoenix-az" },
  { slug: "scottsdale-az" },
  { slug: "tampa-fl" },
  { slug: "jacksonville-fl" },
  { slug: "indianapolis-in" },
  { slug: "columbus-oh" },
  { slug: "cincinnati-oh" },
  { slug: "cleveland-oh" },
  { slug: "minneapolis-mn" },
  { slug: "st-louis-mo" },
  { slug: "kansas-city-mo" },
  { slug: "milwaukee-wi" },
  { slug: "detroit-mi" },
  { slug: "grand-rapids-mi" },
  { slug: "louisville-ky" },
  { slug: "memphis-tn" },
  { slug: "richmond-va" },
  { slug: "virginia-beach-va" },
  { slug: "charleston-sc" },
  { slug: "greenville-sc" },
  { slug: "boise-id" },
  { slug: "portland-or" },
  { slug: "seattle-wa" },
  { slug: "sacramento-ca" },
  { slug: "las-vegas-nv" },
  { slug: "tucson-az" },
  { slug: "albuquerque-nm" },
  { slug: "oklahoma-city-ok" },
  { slug: "tulsa-ok" },
  { slug: "des-moines-ia" },
  { slug: "knoxville-tn" },
  { slug: "huntsville-al" },
  { slug: "birmingham-al" },
  { slug: "san-diego-ca" },
  { slug: "colorado-springs-co" },
  { slug: "spokane-wa" },
  { slug: "provo-ut" },
  { slug: "bakersfield-ca" },
  { slug: "reno-nv" },
  { slug: "wichita-ks" },
  { slug: "little-rock-ar" },
];

/** A page's real content date (see sitemap-dates.ts) — never the generation time */
const updated = (page: DatedPage) => PAGE_UPDATED[page];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ── Static pages ─────────────────────────────────────────────────────
  const staticPages: MetadataRoute.Sitemap = [
    // Core pages
    { url: BASE, lastModified: updated("/"), changeFrequency: "weekly", priority: 1.0 },
    { url: `${BASE}/technology`, lastModified: updated("/technology"), changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/features`, lastModified: updated("/features"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/join`, lastModified: updated("/join"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/partner/join`, lastModified: updated("/partner/join"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/realtors/join`, lastModified: updated("/realtors/join"), changeFrequency: "monthly", priority: 0.8 },

    // Public pages
    { url: `${BASE}/installer-network`, lastModified: updated("/installer-network"), changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/invite`, lastModified: updated("/invite"), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/veterans-day`, lastModified: updated("/veterans-day"), changeFrequency: "yearly", priority: 0.6 },

    // DIY plans: the hub, its categories and every plan's page (build / library /
    // access are token-gated + noindex)
    { url: `${BASE}/plans`, lastModified: updated("/plans"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE}/plans/tote-racks`, lastModified: updated("/plans/tote-racks"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE}/plans/sheds-and-coops`, lastModified: updated("/plans/sheds-and-coops"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/plans/sheds-and-coops/chicken-coops`, lastModified: updated("/plans/sheds-and-coops/chicken-coops"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/plans/sheds-and-coops/sheds`, lastModified: updated("/plans/sheds-and-coops/sheds"), changeFrequency: "monthly", priority: 0.8 },
    ...visibleCategories()
      .filter((c) => !CATEGORIES_WITH_OWN_PAGES.includes(c.slug))
      .map((c) => ({ url: `${BASE}${categoryPath(c)}`, lastModified: updated("/plans/[category]"), changeFrequency: "monthly" as const, priority: 0.7 })),
    ...planPagePathsAll().map((path) => ({
      url: `${BASE}${path}`,
      lastModified: updated("/plans/[category]/[item]"),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    // The shed and coop designer for installers
    { url: `${BASE}/pro`, lastModified: updated("/pro"), changeFrequency: "monthly", priority: 0.7 },
    // Recruiting tote rental businesses
    { url: `${BASE}/rentals`, lastModified: updated("/rentals"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/rentals/scale`, lastModified: updated("/rentals/scale"), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/rentals/fit`, lastModified: updated("/rentals/fit"), changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/max`, lastModified: updated("/max"), changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/blueprint`, changeFrequency: "monthly", priority: 0.7 },

    // About / E-E-A-T cluster
    { url: `${BASE}/about`, lastModified: updated("/about"), changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/about/scheduling`, lastModified: updated("/about/scheduling"), changeFrequency: "monthly", priority: 0.7 },

    // Legal
    { url: `${BASE}/legal/privacy`, lastModified: updated("/legal/privacy"), changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/legal/refunds`, lastModified: updated("/legal/refunds"), changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/legal/terms`, lastModified: updated("/legal/terms"), changeFrequency: "yearly", priority: 0.3 },
  ];

  // ── Regional installer hub pages ─────────────────────────────────────
  // Union of curated metros + every (city, state) covered by an active
  // installer's service_zips, so any city an installer joins shows up in
  // the sitemap on the next regeneration (Next.js fetches this on demand).
  //
  // Empty regions are SKIPPED — pre-GSC-Tier-2 we emitted every curated
  // metro regardless of whether anyone actually serviced it, which gave
  // Google a stream of thin / "Crawled, not indexed" pages and pulled
  // crawl budget away from real ones. /installers/[region] now returns a
  // proper 404 when the region exists but resolveRegion can't match it;
  // here we skip regions whose installer count is zero so we don't ask
  // Google to index pages with nothing on them.
  const dynamicRegionSlugs = await getInstallerDerivedRegions()
    .then((rows) => rows.map((r) => buildRegionSlug(r.city, r.stateCode)))
    .catch((err) => {
      console.error("[sitemap] Failed to derive installer regions:", err);
      return [] as string[];
    });
  const regionSlugs = Array.from(
    new Set([...INSTALLER_REGIONS.map((r) => r.slug), ...dynamicRegionSlugs]),
  );

  // "Does this region have installers?" — load the installer list once and
  // map every service zip to its region in one pass. (Querying per region
  // meant ~80 identical full-table reads, then re-scanning every installer
  // for each of ~2,000 regions; together 20-30s on Cloudflare Workers.)
  const installerRows = await loadActiveInstallerRows().catch((err) => {
    console.error("[sitemap] Failed to load installers:", err);
    return [];
  });
  const servedSlugs = regionSlugsWithInstallers(installerRows);
  const populatedRegionSlugs = regionSlugs.filter((slug) => servedSlugs.has(slug));

  // No lastmod: these list live installers, and nothing records when a
  // region's list last changed — omitting beats claiming "changed now".
  const installerPages: MetadataRoute.Sitemap = populatedRegionSlugs.map((slug) => ({
    url: `${BASE}/installers/${slug}`,
    changeFrequency: "weekly" as const,
    priority: 0.8,
    // The tote rack render each city page shows (image search)
    images: [`${BASE}/images/tote-rack-3d-design-12-totes.webp`],
  }));

  // Become-installer landing pages stay scoped to the curated 58 — those
  // are recruiting-focused content, not auto-derived from installer coverage.
  const becomeInstallerPages: MetadataRoute.Sitemap = INSTALLER_REGIONS.map(
    (region) => ({
      url: `${BASE}/become-installer/${region.slug}`,
      lastModified: updated("/become-installer"),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })
  );

  // ── Dynamic installer portfolio pages (/p/[slug]) ───────────────────
  let portfolioPages: MetadataRoute.Sitemap = [];

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Only include actual installer portfolios:
    //   - has a slug
    //   - is_realtor=false (realtor accounts get auto-generated slugs but
    //     /p/[slug] for a realtor renders a thin page Google flags as
    //     "Crawled, not indexed")
    //   - has at least a business name or trade name so the page has real
    //     content instead of a placeholder skeleton
    const { data: profiles } = await supabase
      .from("profiles")
      .select("slug, updated_at, business_name, trade_name, is_realtor")
      .not("slug", "is", null)
      .neq("is_realtor", true);

    if (profiles && profiles.length > 0) {
      portfolioPages = profiles
        .filter(
          (p) =>
            !!p.slug &&
            p.slug.trim() !== "" &&
            (!!p.business_name || !!p.trade_name)
        )
        .map((p) => ({
          url: `${BASE}/p/${p.slug}`,
          // Profile edits change the portfolio page; no date beats a fake one
          ...(p.updated_at ? { lastModified: p.updated_at } : {}),
          changeFrequency: "weekly" as const,
          priority: 0.7,
        }));
    }
  } catch (err) {
    // Sitemap generation should never break the build — degrade gracefully
    console.error("[sitemap] Failed to fetch installer profiles:", err);
  }

  // ── Tote rental city pages ───────────────────────────────────────────
  // Only cities a live rental business delivers to: an empty city's page is
  // a recruiting page and stays out of search (noindex).
  const toteRentalPages: MetadataRoute.Sitemap = (
    await toteRentalCitySlugs().catch((err) => {
      console.error("[sitemap] Failed to load tote rental cities:", err);
      return [] as string[];
    })
  ).map((slug) => ({ url: `${BASE}/tote-rentals/${slug}`, changeFrequency: "weekly" as const, priority: 0.7 }));
  toteRentalPages.unshift({ url: `${BASE}/tote-rentals`, lastModified: updated("/tote-rentals"), changeFrequency: "weekly" as const, priority: 0.8 });

  // ── Tote rental booking sites (<slug>.storage-network.app) and their ──
  // profiles here (/providers/<slug>). Live, paid-up, non-demo businesses
  // only; lastmod is the last change to the business or its prices, so a
  // new business or a price change is picked up on the next crawl. Each
  // site's own robots.txt lists this sitemap too, which is what lets it
  // name URLs on those subdomains.
  const storefronts = await liveStorefronts().catch((err) => {
    console.error("[sitemap] Failed to load tote rental booking sites:", err);
    return [];
  });
  const storefrontPages: MetadataRoute.Sitemap = storefronts.flatMap((s) => [
    { url: `${BASE}/providers/${s.slug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 },
    { url: s.url, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 },
  ]);

  // ── Moving guides (/moving-guides/...): written by the guide engine for
  // markets with a live rental business. Retired guides aren't listed.
  const guides = await publishedGuides().catch((err) => {
    console.error("[sitemap] Failed to load moving guides:", err);
    return [];
  });
  const latestByMarket = new Map<string, string>();
  for (const g of guides) if ((latestByMarket.get(g.market) ?? "") < g.updatedAt) latestByMarket.set(g.market, g.updatedAt);
  const guidePages: MetadataRoute.Sitemap = guides.length
    ? [
        { url: `${BASE}/moving-guides`, lastModified: [...latestByMarket.values()].sort().at(-1), changeFrequency: "daily" as const, priority: 0.7 },
        ...[...latestByMarket.entries()].map(([m, at]) => ({ url: `${BASE}/moving-guides/${m}`, lastModified: at, changeFrequency: "weekly" as const, priority: 0.6 })),
        ...guides.map((g) => ({ url: `${BASE}/moving-guides/${g.market}/${g.slug}`, lastModified: g.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
      ]
    : [];

  // ── Success stories (/success-stories/...): published ones only ──────
  const stories = await publishedStorySlugs().catch((err) => {
    console.error("[sitemap] Failed to load success stories:", err);
    return [] as Array<{ slug: string; updatedAt: string }>;
  });
  const storyPages: MetadataRoute.Sitemap = stories.length
    ? [
        { url: `${BASE}/success-stories`, lastModified: stories.map((s) => s.updatedAt).sort().at(-1), changeFrequency: "weekly" as const, priority: 0.6 },
        ...stories.map((s) => ({ url: `${BASE}/success-stories/${s.slug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.6 })),
      ]
    : [];

  return [...staticPages, ...installerPages, ...becomeInstallerPages, ...toteRentalPages, ...guidePages, ...storyPages, ...storefrontPages, ...portfolioPages];
}
