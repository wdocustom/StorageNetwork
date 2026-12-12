// ═══════════════════════════════════════════════════════════════════════════
// HOME DEPOT LINKS — "Shop this list at Home Depot" on a plan's shopping list
//
// Home Depot has no public way for another site to fill a customer's cart,
// so each line opens Home Depot's own search for that exact item (or the
// product page when we know it). The buyer adds it to their cart there, and
// ticks it off on our list. Search pages also pick up the buyer's local store
// and stock, which a fixed product link can't.
//
// Keyed by the shopping-list item names generate-plan.ts and
// generate-mini-plan.ts emit. Anything else falls back to a search for the
// item's own name, so a new item never ends up without a link.
// ═══════════════════════════════════════════════════════════════════════════

import { MINI_TOTE_URL } from "@/lib/plan-product-links";

const SEARCH = "https://www.homedepot.com/s/";

/** Exact Home Depot product pages we know (opened as-is). */
const PRODUCT_PAGES: Record<string, string> = {
  "HDX 6.5 qt Totes": MINI_TOTE_URL,
};

/** Search terms that land on the right product, in Home Depot's own wording. */
const SEARCHES: Record<string, string> = {
  "2x4 Lumber": "2 in. x 4 in. x 8 ft. stud",
  "2x3 Lumber": "2 in. x 3 in. x 8 ft. stud",
  "2×3 Lumber": "2 in. x 3 in. x 8 ft. stud",
  Plywood: "3/4 in. x 4 ft. x 8 ft. plywood",
  '3/4" Plywood Sheet': "3/4 in. x 4 ft. x 8 ft. plywood",
  '3/4" Plywood Half Sheet': "3/4 in. x 4 ft. x 4 ft. plywood",
  '3/4" Plywood Panel': "3/4 in. x 2 ft. x 4 ft. plywood project panel",
  "Caster Kits": "5 in. swivel plate caster 4 pack",
  '1/4" × 1" Structural Screws': "1/4 in. x 1 in. structural screw star drive",
  '#9 × 3" Star-Drive Screws': "#9 x 3 in. star drive wood screws",
  '#9 × 2-1/2" Star-Drive Screws': "#9 x 2-1/2 in. star drive wood screws",
  '#9 × 1-5/8" Star-Drive Screws': "#9 x 1-5/8 in. star drive wood screws",
  '#8 × 1-1/4" Star-Drive Screws': "#8 x 1-1/4 in. star drive wood screws",
  Totes: "27 gal. tough storage tote",
};

/** Our item name in plain search words: × → x, 3" → 3 in. */
function plainSearch(name: string): string {
  return name
    .replace(/×/g, "x")
    .replace(/(\d)"/g, "$1 in.")
    .replace(/\s+/g, " ")
    .trim();
}

/** Where to find this shopping-list item at Home Depot. */
export function homeDepotLink(itemName: string): string {
  const page = PRODUCT_PAGES[itemName];
  if (page) return page;
  const terms = SEARCHES[itemName] ?? plainSearch(itemName);
  return SEARCH + encodeURIComponent(terms);
}

export const HOME_DEPOT_NOTE =
  "Opens Home Depot for each item. Check your store's stock there, add it to your cart, and tick it off here.";
