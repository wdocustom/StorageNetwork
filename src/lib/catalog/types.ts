// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — types
//
// Two layers, so hundreds of plans don't mean hundreds of codebases:
//
//   ENGINES (code, src/lib/catalog/engines.ts) — the parametric builders:
//     tote racks, sheds & coops, and "fixed" plans (a finished document).
//     An engine validates its parameters, knows its designer, and works
//     out the facts a card shows (footprint, material cost) on the server.
//
//   CATALOG ITEMS (data, src/content/plans/*.ts) — what people browse: a
//     slug, categories, SEO copy, media, and the preset parameters that
//     pre-load an engine. Adding a plan is adding an entry, not a page.
//
// OFFERS say what buying unlocks and for how much; PURCHASE SCOPES are the
// shape every purchase records, so a site-wide membership can be switched
// on later without a migration. Client-safe: no prices from the server, no
// plan contents.
// ═══════════════════════════════════════════════════════════════════════════

/** The parametric builders. "scene" (the Custom Builder) is registered but no item uses it yet. */
export type EngineId = "tote-rack" | "structure" | "scene" | "fixed";

/**
 * What a purchase unlocks:
 *   single_item       — one design or one fixed plan (a $29 shed design, the chair)
 *   engine_all_access — every design of one engine family, for life (tote All-Access, Mini)
 *   site_all_access   — every plan on the site (a future membership)
 */
export type PurchaseScope = "single_item" | "engine_all_access" | "site_all_access";

export type OfferId = "tote-all-access" | "mini-all-access" | "structure-design" | "ladder-jig" | "adirondack-chair";

export interface Offer {
  id: OfferId;
  name: string;
  /** Cents: the list price (sales and promo codes are applied at checkout, on the server) */
  priceCents: number;
  scope: PurchaseScope;
  /** For engine_all_access: the family it covers */
  family?: string;
  /** The `plan_id` existing purchases of this offer carry (public_plan_purchases), if any */
  legacyPlanId?: string;
  /** One line under the price */
  tagline: string;
}

export type Skill = 1 | 2 | 3;
export const SKILL_LABEL: Record<Skill, string> = { 1: "Beginner", 2: "Intermediate", 3: "Advanced" };

/** What a card and a plan page show, free: never a dimension the buyer pays for. */
export interface PlanFacts {
  /** Overall size in inches: width × depth × height */
  footprintIn?: { w: number; d: number; h: number };
  /** Typical material cost at the store, whole dollars (national average) */
  materialsUsd?: number;
  skill?: Skill;
  /** Build time in hours, [low, high] */
  hours?: [number, number];
}

export interface Category {
  slug: string;
  name: string;
  /** Short line under the name on pills and category headers */
  blurb: string;
  /** Lower comes first */
  order: number;
  seo: { title: string; description: string };
  /** When true, "Get it built" shows on this category's items unless an item says otherwise */
  installable: boolean;
}

interface ItemBase {
  slug: string;
  /** Old public URLs of this item (paths), permanently redirected to its new page */
  legacyPaths?: string[];
  status: "draft" | "published";
  /** Every category it's listed in; primaryCategory is the one in its URL */
  categories: string[];
  primaryCategory: string;
  tags: string[];
  title: string;
  /** One line for cards */
  summary: string;
  seo: { title: string; description: string; keywords: string[] };
  media: {
    /** Path under public/. Optional while engine-rendered thumbnails are built. */
    thumb?: string;
    alt: string;
  };
  offer: OfferId;
  /** Overrides the category's installable flag */
  installable?: boolean;
  /** Facts the engine can't work out (skill, time); configurable items get footprint and cost from the engine */
  facts: PlanFacts;
  /** Higher shows first in "Most built" and default sort */
  popularity?: number;
  /** ISO date it was added (for "Newest") */
  added: string;
}

/** Opens a parametric designer, pre-loaded with `preset`. */
export interface ConfigurableItem extends ItemBase {
  kind: "configurable";
  engine: Exclude<EngineId, "fixed">;
  /** The engine's own parameters, validated by the engine (engines.ts) */
  preset: unknown;
}

/** A finished plan, sold as is. */
export interface FixedItem extends ItemBase {
  kind: "fixed";
  engine: "fixed";
  /** Where the plan's page lives today (until it moves under /plans/<category>/<slug>) */
  currentHref: string;
}

export type CatalogItem = ConfigurableItem | FixedItem;
