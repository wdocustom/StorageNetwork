// ═══════════════════════════════════════════════════════════════════════════
// Sheds & coops — the structure engine's presets (lib/structures/presets).
// Each opens the designer at that size; buying unlocks the design as made.
// ═══════════════════════════════════════════════════════════════════════════

import type { CatalogItem } from "@/lib/catalog/types";

const shed = (
  slug: string,
  start: string,
  title: string,
  summary: string,
  keywords: string[],
  popularity: number,
): CatalogItem => ({
  slug,
  status: "published",
  kind: "configurable",
  engine: "structure",
  preset: { start },
  categories: ["sheds-and-coops"],
  primaryCategory: "sheds-and-coops",
  tags: ["shed", "gable roof", "2x4 walls"],
  title,
  summary,
  seo: {
    title: `${title} Plans: Design in 3D | Storage Network`,
    description: `${summary} Change the size, doors and windows free in 3D with every board priced, then unlock the 3D build guide, cut list and PDF.`,
    keywords,
  },
  media: { thumb: `/images/catalog/${slug}.webp`, alt: `${title}, as the 3D designer draws it` },
  offer: "structure-design",
  facts: { skill: [2, 3], hours: [16, 40], time: "2–4 weekends" },
  popularity,
  added: "2026-12-13",
});

const coop = (
  slug: string,
  start: string,
  title: string,
  summary: string,
  keywords: string[],
  popularity: number,
): CatalogItem => ({
  ...shed(slug, start, title, summary, keywords, popularity),
  tags: ["chicken coop", "nesting boxes", "roosts"],
  facts: { skill: 2, hours: [8, 16], time: "1–2 weekends" },
});

export const SHED_AND_COOP_ITEMS: CatalogItem[] = [
  shed("8x10-garden-shed", "shed-8x10", "8×10 Garden Shed", "A gable-roof garden shed on gravel and skids, with a prehung door.", ["8x10 shed plans", "garden shed plans"], 60),
  shed("10x12-storage-shed", "shed-10x12", "10×12 Storage Shed", "A 10×12 gable shed with double doors and a window.", ["10x12 shed plans", "storage shed plans"], 70),
  shed("12x16-workshop-shed", "shed-12x16", "12×16 Workshop Shed", "A 12×16 workshop with wide double doors and a window on each side.", ["12x16 shed plans", "workshop shed plans"], 50),
  coop("portable-chicken-coop", "coop-4x6-portable", "Portable Chicken Coop", "A 4×6½ coop for 4–6 hens on 4×4 runners, built in one piece and moved finished.", ["portable chicken coop plans", "small chicken coop plans"], 55),
  coop("4x8-raised-chicken-coop", "coop-4x8", "4×8 Raised Chicken Coop", "A 4×8 coop on 24-inch legs for 4–6 hens, with exterior nest boxes and a clean-out door.", ["4x8 chicken coop plans", "raised chicken coop plans"], 65),
  coop("8x8-walk-in-chicken-coop", "coop-8x8", "8×8 Walk-In Chicken Coop", "A walk-in coop for 8–12 hens with a people door, pop door, nests and roosts.", ["8x8 chicken coop plans", "walk in chicken coop plans"], 60),
  coop("10x12-walk-in-chicken-coop", "coop-10x12", "10×12 Walk-In Chicken Coop", "A walk-in coop for 16–20 hens with five nests and two rows of roosts.", ["10x12 chicken coop plans", "large chicken coop plans"], 45),
];
