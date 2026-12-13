// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — how facts and prices read on cards and plan pages
// (client-safe)
// ═══════════════════════════════════════════════════════════════════════════

import type { CatalogItem, Offer, PlanFacts } from "@/lib/catalog/types";

/** 78 → 6′6″, 96 → 8′ */
export function feetInches(inches: number): string {
  const ft = Math.floor(inches / 12);
  const rest = Math.round(inches - ft * 12);
  if (rest === 12) return `${ft + 1}′`;
  if (!ft) return `${rest}″`;
  return rest ? `${ft}′${rest}″` : `${ft}′`;
}

/**
 * The size people shop by: a shed or coop by its floor (8′ × 10′), anything
 * else by width × depth × height in inches.
 */
export function sizeLabel(item: CatalogItem, facts: PlanFacts): string | null {
  const f = facts.footprintIn;
  if (!f) return null;
  if (item.engine === "structure") return `${feetInches(f.w)} × ${feetInches(f.d)}`;
  return `${f.w}″ W × ${f.d}″ D × ${f.h}″ H`;
}

export function priceLabel(offer: Offer): string {
  const dollars = offer.priceCents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
}

/** What the price buys, in a few words */
export function scopeNote(offer: Offer): string {
  if (offer.scope === "engine_all_access") return "every size, for life";
  if (offer.scope === "site_all_access") return "every plan";
  return offer.id === "structure-design" ? "per design" : "one-time";
}
