// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — offers: what buying unlocks, and its list price
//
// Read from each product's own constants, so a price changes in one place.
// Checkout still prices every sale on the server from the product, never
// from this list.
// ═══════════════════════════════════════════════════════════════════════════

import type { Offer, OfferId } from "@/lib/catalog/types";
import { TOTE_PLAN_ALL_ACCESS, TOTE_PLAN_ID, TOTE_PLAN_MINI } from "@/lib/tote-plans";
import { DESIGN_UNLOCK_CENTS, DESIGN_UNLOCK_INCLUDES } from "@/lib/structures/design-unlock";
import { LADDER_JIG_INCLUDES, LADDER_JIG_PLAN_ID, LADDER_JIG_PRICE } from "@/lib/ladder-jig";
import { getPlanById } from "@/lib/plans-config";

const chair = getPlanById("adirondack-chair");

export const OFFERS: Record<OfferId, Offer> = {
  "tote-all-access": {
    id: "tote-all-access",
    name: TOTE_PLAN_ALL_ACCESS.name,
    priceCents: TOTE_PLAN_ALL_ACCESS.price,
    scope: "engine_all_access",
    family: "tote-rack",
    purchase: { table: "public_plan_purchases", planId: TOTE_PLAN_ID, checkoutType: "diy_plan" },
    tagline: TOTE_PLAN_ALL_ACCESS.tagline,
    includes: TOTE_PLAN_ALL_ACCESS.includes,
  },
  "mini-all-access": {
    id: "mini-all-access",
    name: TOTE_PLAN_MINI.name,
    priceCents: TOTE_PLAN_MINI.price,
    scope: "engine_all_access",
    family: "mini-tote-rack",
    purchase: { table: "public_plan_purchases", planId: TOTE_PLAN_MINI.id, checkoutType: "mini_plan" },
    tagline: TOTE_PLAN_MINI.tagline,
    includes: TOTE_PLAN_MINI.includes,
  },
  "structure-design": {
    id: "structure-design",
    name: "Shed or coop design",
    priceCents: DESIGN_UNLOCK_CENTS,
    scope: "single_item",
    purchase: { table: "structure_designs", checkoutType: "structure_design" },
    tagline: "The design you made: 3D build guide, cut list and printable plans.",
    includes: DESIGN_UNLOCK_INCLUDES,
  },
  "ladder-jig": {
    id: "ladder-jig",
    name: "Ladder Building Jig Plans",
    priceCents: LADDER_JIG_PRICE,
    scope: "single_item",
    purchase: { table: "public_plan_purchases", planId: LADDER_JIG_PLAN_ID, checkoutType: "ladder_jig" },
    tagline: "Every tote rack ladder frame square and identical.",
    includes: LADDER_JIG_INCLUDES,
  },
  "adirondack-chair": {
    id: "adirondack-chair",
    name: chair?.name ?? "Low Boy Adirondack Chair",
    priceCents: chair?.price ?? 1800,
    scope: "single_item",
    purchase: { table: "public_plan_purchases", planId: "adirondack-chair", checkoutType: "public_plan" },
    tagline: chair?.tagline ?? "Complete DIY build plans.",
    includes: chair?.includes ?? [],
  },
};
