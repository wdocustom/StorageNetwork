// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — pricing: takeoff × a store's prices
//
// The baseline is the checked-in Home Depot list (home-depot-baseline.ts,
// from a CSV collected for one store). A buyer's ZIP can lay prices looked
// up for their own store over it (api/structures/prices); any item the
// lookup didn't find keeps its baseline price, and every line says which
// it used. Lines with no store price (MIDCO doors and windows, a box whose
// count isn't listed) are left out of the total and listed beside it.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { BASELINE_DATE, BASELINE_PRICES, BASELINE_ZIP } from "@/lib/structures/pricing/home-depot-baseline";
import type { PriceItem, PriceSource, TakeoffLine } from "@/lib/structures/pricing/types";

export interface PriceBook {
  baseline: PriceSource;
  /** Prices for the buyer's ZIP, when looked up */
  local?: PriceSource;
  items: Record<string, PriceItem & { from: "baseline" | "local" }>;
}

export const BASELINE_SOURCE: PriceSource = { store: "Home Depot", zip: BASELINE_ZIP, date: BASELINE_DATE, how: "baseline" };

export function baselineBook(): PriceBook {
  return { baseline: BASELINE_SOURCE, items: Object.fromEntries(BASELINE_PRICES.map((p) => [p.key, { ...p, from: "baseline" as const }])) };
}

/** The baseline with a ZIP's prices laid over it (only for keys the baseline knows) */
export function withLocalPrices(local: { source: PriceSource; items: PriceItem[] }): PriceBook {
  const book = baselineBook();
  book.local = local.source;
  for (const item of local.items) {
    if (book.items[item.key]) book.items[item.key] = { ...item, from: "local" };
  }
  return book;
}

export interface PricedLine extends TakeoffLine {
  item?: PriceBook["items"][string];
  total?: number;
}

export interface PricedTakeoff {
  lines: PricedLine[];
  /** Dollars, rounded to cents */
  total: number;
  /** Lines the total leaves out */
  unpriced: PricedLine[];
  /** How many priced lines used the buyer's ZIP prices */
  localCount: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function priceTakeoff(lines: TakeoffLine[], book: PriceBook): PricedTakeoff {
  const priced: PricedLine[] = lines.map((line) => {
    const item = line.priceable ? book.items[line.key] : undefined;
    return item ? { ...line, item, total: cents(item.price * line.qty) } : { ...line };
  });
  return {
    lines: priced,
    total: cents(priced.reduce((s, l) => s + (l.total ?? 0), 0)),
    unpriced: priced.filter((l) => l.total === undefined),
    localCount: priced.filter((l) => l.item?.from === "local").length,
  };
}

/** Every key the baseline prices, for a lookup to fill */
export const PRICE_KEYS = BASELINE_PRICES.map((p) => p.key);
