// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — lookups, URLs and the hub's rows (client-safe)
//
// URLs:
//   /plans                         the hub
//   /plans/<category>              a category (/plans/tote-racks is the tote designer itself)
//   /plans/<category>/<item>       a plan (e.g. /plans/outdoor/adirondack-chair)
// A plan has one URL, under its primary category; other categories list it
// and link there.
// ═══════════════════════════════════════════════════════════════════════════

import { CATEGORIES } from "@/content/plans/categories";
import { TOTE_RACK_ITEMS } from "@/content/plans/tote-racks";
import { SHED_AND_COOP_ITEMS } from "@/content/plans/sheds-and-coops";
import { OUTDOOR_ITEMS } from "@/content/plans/outdoor";
import { ENGINES } from "@/lib/catalog/engines";
import { OFFERS } from "@/lib/catalog/offers";
import type { CatalogItem, Category, Offer } from "@/lib/catalog/types";

export type { CatalogItem, Category, Offer } from "@/lib/catalog/types";

/** Every entry, drafts included. */
export const ALL_ITEMS: readonly CatalogItem[] = [...TOTE_RACK_ITEMS, ...SHED_AND_COOP_ITEMS, ...OUTDOOR_ITEMS];

/**
 * Pages that already live directly under /plans/: no category may take one
 * of these slugs (Next.js would serve the existing page, never the category).
 */
export const RESERVED_PLAN_SLUGS: readonly string[] = [
  "access", "adirondack-chair", "build", "builder", "checkout", "designs", "friend", "gift", "inventory",
  "jig", "library", "mini", "my", "open", "opengraph-image", "pro", "r", "search", "structures",
];

export function publishedItems(): CatalogItem[] {
  return ALL_ITEMS.filter((i) => i.status === "published");
}

export function getItem(slug: string): CatalogItem | undefined {
  return ALL_ITEMS.find((i) => i.slug === slug);
}

export function getCategory(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

export function offerFor(item: CatalogItem): Offer {
  return OFFERS[item.offer];
}

/** Categories with at least one published item, in order. */
export function visibleCategories(): Category[] {
  const used = new Set(publishedItems().flatMap((i) => i.categories));
  return [...CATEGORIES].filter((c) => used.has(c.slug)).sort((a, b) => a.order - b.order);
}

/** Every published item listed in a category, most built first. */
export function itemsInCategory(slug: string): CatalogItem[] {
  return publishedItems()
    .filter((i) => i.categories.includes(slug))
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
}

/** Whether "Get it built" shows: the item's own flag, else its primary category's. */
export function isInstallable(item: CatalogItem): boolean {
  return item.installable ?? getCategory(item.primaryCategory)?.installable ?? false;
}

/** The plan's page under the new URLs. */
export function itemPath(item: CatalogItem): string {
  return `/plans/${item.primaryCategory}/${item.slug}`;
}

export function categoryPath(category: Category | string): string {
  return `/plans/${typeof category === "string" ? category : category.slug}`;
}

export const PLANS_HUB_PATH = "/plans";

/** When the hub, category and plan pages' content last changed (sitemap lastmod) */
export const CATALOG_UPDATED = "2026-12-13";

/** Every plan page's URL */
export function planPagePathsAll(): string[] {
  return publishedItems().map(itemPath);
}

/**
 * Categories with a page of their own under src/app/plans/<slug>/ (and an
 * [item] route beside it): the tote rack designer and the sheds & coops
 * page. The rest share /plans/[category].
 */
export const CATEGORIES_WITH_OWN_PAGES: readonly string[] = ["tote-racks", "sheds-and-coops"];

/** The designer pre-loaded with the preset (null for fixed plans, which are bought on their page). */
export function designerHref(item: CatalogItem): string | null {
  return item.kind === "fixed" ? null : ENGINES[item.engine].designerHref(item.preset);
}

/** Published items whose primary category is this one: the plans that live under its URL. */
export function itemsUnder(categorySlug: string): CatalogItem[] {
  return publishedItems().filter((i) => i.primaryCategory === categorySlug);
}

/** Old path → new plan page: next.config.mjs redirects each permanently (a test keeps them in step). */
export function legacyRedirects(): { source: string; destination: string }[] {
  return publishedItems().flatMap((item) => (item.legacyPaths ?? []).map((source) => ({ source, destination: itemPath(item) })));
}

// ── The hub's rows ──────────────────────────────────────────────────────────
// Curated rows ("Most built", "Under $100", per-category…) only help once
// there are enough plans that they show different things. Until then the
// hub shows one grid of everything, so the same few cards don't repeat down
// the page. Past the threshold, a row still only shows if it has enough
// cards not already shown in a row above it.

export interface HubRowCandidate {
  id: string;
  title: string;
  slugs: string[];
}

export interface HubRow extends HubRowCandidate {
  /** Cards in this row that no row above has shown */
  fresh: number;
}

export interface HubRowRules {
  /** Below this many published items: one grid, no curated rows */
  minCatalog: number;
  /** A row needs at least this many cards */
  minRow: number;
  /** …and at least this share of them not shown above (0–1) */
  minFreshShare: number;
}

export const HUB_ROW_RULES: HubRowRules = { minCatalog: 24, minRow: 4, minFreshShare: 0.5 };

export type HubLayout = { kind: "grid"; slugs: string[] } | { kind: "rows"; rows: HubRow[] };

export function hubLayout(allSlugs: string[], candidates: HubRowCandidate[], rules: HubRowRules = HUB_ROW_RULES): HubLayout {
  if (allSlugs.length < rules.minCatalog) return { kind: "grid", slugs: allSlugs };
  const shown = new Set<string>();
  const rows: HubRow[] = [];
  for (const c of candidates) {
    const slugs = [...new Set(c.slugs)];
    if (slugs.length < rules.minRow) continue;
    const fresh = slugs.filter((s) => !shown.has(s)).length;
    if (fresh / slugs.length < rules.minFreshShare) continue;
    rows.push({ ...c, slugs, fresh });
    for (const s of slugs) shown.add(s);
  }
  // Every curated row collapsed: the grid is better than an empty hub.
  return rows.length ? { kind: "rows", rows } : { kind: "grid", slugs: allSlugs };
}
