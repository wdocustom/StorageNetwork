// ═══════════════════════════════════════════════════════════════════════════
// Sitemap lastmod dates — when each page's CONTENT last changed.
//
// Search engines only trust <lastmod> when it's accurate; stamping every URL
// with the generation time teaches them to ignore it. Bump a page's date here
// when you change what a visitor reads on it (not for refactors).
// /plans pages follow PLANS_UPDATED, which also feeds their JSON-LD.
// ═══════════════════════════════════════════════════════════════════════════

import { PLANS_UPDATED } from "@/lib/schema/plans";
import { CATALOG_UPDATED } from "@/lib/catalog";

export const PAGE_UPDATED = {
  "/": "2026-10-26",
  "/technology": "2026-06-11",
  "/features": "2026-10-22",
  "/join": "2026-06-11",
  "/partner/join": "2026-06-11",
  "/realtors/join": "2026-06-11",
  "/installer-network": "2026-06-11",
  "/invite": "2026-06-11",
  /** The plans hub */
  "/plans": CATALOG_UPDATED,
  "/plans/tote-racks": PLANS_UPDATED,
  /** Category pages without a folder of their own (lib/catalog) */
  "/plans/[category]": CATALOG_UPDATED,
  /** Every plan's page, /plans/<category>/<item> (the chair and the jig included) */
  "/plans/[category]/[item]": CATALOG_UPDATED,
  "/about": "2026-10-06",
  "/veterans-day": "2026-11-12",
  "/about/scheduling": "2026-06-11",
  "/legal/privacy": "2026-06-11",
  "/legal/terms": "2026-06-11",
  "/legal/refunds": "2026-12-23",
  "/rentals": "2026-12-06",
  "/rentals/scale": "2026-12-20",
  "/rentals/fit": "2026-12-22",
  "/max": "2026-12-22",
  /** The Sheds & Coops category (was /sheds-and-coops) */
  "/plans/sheds-and-coops": CATALOG_UPDATED,
  /** Its DIY pages, one per kind */
  "/plans/sheds-and-coops/chicken-coops": "2026-12-09",
  "/plans/sheds-and-coops/sheds": "2026-12-09",
  /** The shed and coop designer for installers (was /sheds-and-coops?for=installer) */
  "/pro": CATALOG_UPDATED,
  /** The tote rental city directory (city pages follow their businesses) */
  "/tote-rentals": "2026-12-06",
  /** /become-installer/[region] template */
  "/become-installer": "2026-06-11",
} as const satisfies Record<string, string>;

export type DatedPage = keyof typeof PAGE_UPDATED;
