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

/**
 * Where buying an offer is recorded. Every DIY plan is a row in
 * public_plan_purchases, made by lib/server/plan-fulfilment from a paid
 * checkout of `checkoutType` (lib/plan-checkout-types): a new plan needs no
 * new table and no webhook branch. A new fixed plan is a "public_plan": a
 * PUBLIC_PLANS entry (lib/plans-config) plus its HTML in private/.
 *
 * $29 shed and coop designs stay in structure_designs (one row per design,
 * which is also the design's page); My Builds lists both (lib/server/plan-buyer).
 */
export type OfferPurchase =
  | { table: "public_plan_purchases"; planId: string; checkoutType: "diy_plan" | "mini_plan" | "ladder_jig" | "public_plan" }
  | { table: "structure_designs"; checkoutType: "structure_design" };

export interface Offer {
  id: OfferId;
  name: string;
  /** Cents: the list price (sales and promo codes are applied at checkout, on the server) */
  priceCents: number;
  scope: PurchaseScope;
  /** For engine_all_access: the family it covers */
  family?: string;
  /** Where a purchase of it is recorded (see OfferPurchase) */
  purchase: OfferPurchase;
  /** One line under the price */
  tagline: string;
  /** What buying gets you, from the product's own copy */
  includes: readonly string[];
}

export type Skill = 1 | 2 | 3;
export const SKILL_LABEL: Record<Skill, string> = { 1: "Beginner", 2: "Intermediate", 3: "Advanced" };

/** What a card and a plan page show, free: never a dimension the buyer pays for. */
export interface PlanFacts {
  /** Overall size in inches: width × depth × height */
  footprintIn?: { w: number; d: number; h: number };
  /** Typical material cost at the store, whole dollars (the designers' default store prices) */
  materialsUsd?: number;
  /** One level, or a range ([1, 2] is "Beginner–Intermediate") */
  skill?: Skill | [Skill, Skill];
  /** Build time in hours, [low, high] */
  hours?: [number, number];
  /** How the time reads to a builder when hours alone don't ("1–2 weekends") */
  time?: string;
}

/** "Beginner", "Beginner–Intermediate" */
export function skillLabel(skill: PlanFacts["skill"]): string | null {
  if (!skill) return null;
  const [lo, hi] = Array.isArray(skill) ? skill : [skill, skill];
  return lo === hi ? SKILL_LABEL[lo] : `${SKILL_LABEL[lo]}–${SKILL_LABEL[hi]}`;
}

/** "2–4 hrs", "1–2 weekends (8–16 hrs)" */
export function timeLabel(facts: Pick<PlanFacts, "hours" | "time">): string | null {
  const hrs = facts.hours ? (facts.hours[0] === facts.hours[1] ? `${facts.hours[0]} hrs` : `${facts.hours[0]}–${facts.hours[1]} hrs`) : null;
  if (facts.time) return hrs ? `${facts.time} (${hrs})` : facts.time;
  return hrs;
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

/** A finished plan, sold as is, on its own page (/plans/<category>/<slug>). */
export interface FixedItem extends ItemBase {
  kind: "fixed";
  engine: "fixed";
}

export type CatalogItem = ConfigurableItem | FixedItem;
