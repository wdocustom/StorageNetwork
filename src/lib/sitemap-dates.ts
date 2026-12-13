// ═══════════════════════════════════════════════════════════════════════════
// Sitemap lastmod dates — when each page's CONTENT last changed.
//
// Search engines only trust <lastmod> when it's accurate; stamping every URL
// with the generation time teaches them to ignore it. Bump a page's date here
// when you change what a visitor reads on it (not for refactors).
// /plans pages follow PLANS_UPDATED, which also feeds their JSON-LD.
// ═══════════════════════════════════════════════════════════════════════════

import { PLANS_UPDATED } from "@/lib/schema/plans";

export const PAGE_UPDATED = {
  "/": "2026-10-26",
  "/technology": "2026-06-11",
  "/features": "2026-10-22",
  "/join": "2026-06-11",
  "/partner/join": "2026-06-11",
  "/realtors/join": "2026-06-11",
  "/installer-network": "2026-06-11",
  "/invite": "2026-06-11",
  "/plans/tote-racks": PLANS_UPDATED,
  "/plans/jig": PLANS_UPDATED,
  /** /plans/[slug] pages (plan-pages.ts) */
  "/plans/[slug]": PLANS_UPDATED,
  "/about": "2026-10-06",
  "/veterans-day": "2026-11-12",
  "/about/scheduling": "2026-06-11",
  "/legal/privacy": "2026-06-11",
  "/legal/terms": "2026-06-11",
  "/rentals": "2026-12-06",
  /** The shed and coop designer's landing page */
  "/sheds-and-coops": "2026-12-09",
  /** Its DIY pages, one per kind */
  "/sheds-and-coops/chicken-coops": "2026-12-09",
  "/sheds-and-coops/sheds": "2026-12-09",
  /** The tote rental city directory (city pages follow their businesses) */
  "/tote-rentals": "2026-12-06",
  /** /become-installer/[region] template */
  "/become-installer": "2026-06-11",
} as const satisfies Record<string, string>;

export type DatedPage = keyof typeof PAGE_UPDATED;
