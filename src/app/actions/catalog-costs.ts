"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Plan cards' material cost near a ZIP
//
// Cards show the designers' default prices (one Home Depot's list, labelled
// "est.", not a US average) so pages
// can be cached and read the same to everyone. A visitor who enters a ZIP
// gets the shed and coop costs at the Home Depot prices stored for that
// area (lookup.server: read only, no web search). Tote racks have no
// area prices yet, so they keep the default figure. Only totals leave
// the server.
// ═══════════════════════════════════════════════════════════════════════════

import { publishedItems } from "@/lib/catalog";
import { structureMaterialsUsd } from "@/lib/server/catalog-facts";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { pricesForZip } from "@/lib/structures/pricing/lookup.server";
import { PRICE_KEYS, withLocalPrices } from "@/lib/structures/pricing/pricing";

export type LocalCostsResult =
  | { ok: true; zip: string; /** Slug → whole dollars, for items with local prices */ costs: Record<string, number> }
  | { ok: false; error: string };

export async function localMaterialCosts(zip: string): Promise<LocalCostsResult> {
  if (typeof zip !== "string" || !/^\d{5}$/.test(zip)) return { ok: false, error: "Enter a 5-digit ZIP code." };
  try {
    await enforceActionRateLimit({ action: "catalog-local-costs", limit: 30, window: "10 m", identify: "ip" });
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  try {
    const local = await pricesForZip(zip, PRICE_KEYS);
    // Nothing stored for this area: the national figures already showing are the answer
    if (!local.items.length) return { ok: true, zip, costs: {} };
    const book = withLocalPrices({
      source: { store: "Home Depot", zip, date: local.date || new Date().toISOString().slice(0, 10), how: "search" },
      items: local.items,
    });
    const costs: Record<string, number> = {};
    for (const item of publishedItems()) {
      const usd = structureMaterialsUsd(item, book);
      if (usd !== null) costs[item.slug] = usd;
    }
    return { ok: true, zip, costs };
  } catch (err) {
    console.error("[catalog-costs]", err instanceof Error ? err.message : err);
    return { ok: false, error: "Couldn't look up prices for that ZIP right now." };
  }
}
