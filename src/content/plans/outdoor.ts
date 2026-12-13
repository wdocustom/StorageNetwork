// ═══════════════════════════════════════════════════════════════════════════
// Outdoor — fixed plans (lib/plans-config, lib/plan-pages).
// ═══════════════════════════════════════════════════════════════════════════

import type { CatalogItem } from "@/lib/catalog/types";

export const OUTDOOR_ITEMS: CatalogItem[] = [
  {
    slug: "adirondack-chair",
    status: "published",
    kind: "fixed",
    engine: "fixed",
    currentHref: "/plans/adirondack-chair",
    legacyPaths: ["/plans/adirondack-chair"],
    categories: ["outdoor"],
    primaryCategory: "outdoor",
    tags: ["chair", "2x6", "pocket holes", "patio"],
    title: "Low Boy Adirondack Chair",
    summary: "A low-slung Adirondack chair from five 2×6s and one 2×8, with exact cut profiles.",
    seo: {
      title: "Low Adirondack Chair Plans (2×6 Build, PDF Cut List) | Storage Network",
      description: "Low boy Adirondack chair plans built from five 2×6s and one 2×8: full cut list, point-to-point cut profiles with exact angles, and a 6-step photo assembly guide.",
      keywords: ["adirondack chair plans", "low adirondack chair plans", "2x6 adirondack chair plans"],
    },
    media: { thumb: "/images/chair-plans/low-back-adirondack-preview.png", alt: "Low boy Adirondack chair built from 2×6 lumber" },
    offer: "adirondack-chair",
    facts: {},
    popularity: 20,
    added: "2026-09-01",
  },
];
