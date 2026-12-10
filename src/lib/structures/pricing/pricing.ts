// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — pricing: takeoff × a store's prices
//
// The baseline is the checked-in Home Depot list (home-depot-baseline.ts,
// from a CSV collected for one store). A buyer's ZIP can lay prices looked
// up for their own store over it (api/structures/prices); any item the
// lookup didn't find keeps its baseline price, and every line says which
// it used. An installer signed in to the designer can set their own price
// for any item (in the shopping list); those win over both, for that installer only.
// Lines with no store price (MIDCO doors and windows, a box whose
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
  items: Record<string, PriceItem & { from: PriceFrom }>;
  /** The installer's own prices are laid over this book */
  installer?: boolean;
}

/** Where a line's price came from: the checked-in list, the buyer's area, or the installer's own price */
export type PriceFrom = "baseline" | "local" | "installer";

/** An installer's own prices, by price key: dollars for one unit as the store sells it */
export type InstallerPrices = Record<string, number>;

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

const cents = (n: number) => Math.round(n * 100) / 100;

/** The book with an installer's own prices laid over it (only for keys the baseline knows) */
export function withInstallerPrices(book: PriceBook, prices: InstallerPrices | null | undefined): PriceBook {
  const keys = Object.keys(prices ?? {}).filter((k) => book.items[k] && Number.isFinite(prices![k]) && prices![k] > 0);
  if (!keys.length) return book;
  const items = { ...book.items };
  for (const k of keys) {
    // Their price, for the store's item: no store link or SKU, since it isn't the store's price
    const { key, name, unit } = items[k];
    items[k] = { key, name, unit, price: cents(prices![k]), checked: "store", from: "installer" };
  }
  return { ...book, items, installer: true };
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
  /** How many priced lines used the installer's own prices */
  installerCount: number;
}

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
    installerCount: priced.filter((l) => l.item?.from === "installer").length,
  };
}

/** Every key the baseline prices, for a lookup to fill */
export const PRICE_KEYS = BASELINE_PRICES.map((p) => p.key);
