// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — stored Home Depot prices near a buyer's ZIP
//
// Prices are kept in the database (structure_area_prices) by area: the
// first three digits of the ZIP. This only reads them. The Gemini web search
// that used to fill the table was removed on Dec 11, 2026 for cost: nothing
// here calls Gemini or any other paid service, and no setting turns it back
// on. Items with no stored price keep the baseline price; pricing.ts says
// which.
//
// Server only.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { BASELINE_PRICES } from "@/lib/structures/pricing/home-depot-baseline";
import type { PriceItem } from "@/lib/structures/pricing/types";

const STALE_DAYS = 120;
const DAY = 24 * 60 * 60 * 1000;

/** First three digits of a ZIP: the area prices are kept for */
export const areaOf = (zip: string) => zip.slice(0, 3);

const BASE = new Map(BASELINE_PRICES.map((p) => [p.key, p]));

export interface LookupResult {
  zip: string;
  date: string;
  items: PriceItem[];
  /** Keys asked for with no area price to show (they keep the baseline) */
  missing: string[];
}

type Row = { key: string; status: string; item: (PriceItem & { date?: string }) | null; checked_at: string };

/** A stored item worth showing: a checked price no older than STALE_DAYS */
function showable(row: Row, now = Date.now()): (PriceItem & { date: string }) | null {
  const it = row.item;
  if (!it || typeof it.price !== "number" || !it.date) return null;
  if (now - new Date(it.date).getTime() > STALE_DAYS * DAY) return null;
  return it as PriceItem & { date: string };
}

async function readArea(area: string, keys: string[]): Promise<Map<string, Row> | null> {
  const { data, error } = await getServiceClient().from("structure_area_prices").select("key, status, item, checked_at").eq("area", area).in("key", keys);
  if (error) {
    console.error("[structures/prices] read failed:", error.message);
    return null;
  }
  return new Map((data as Row[]).map((r) => [r.key, r]));
}

/** Stored prices for these keys near this ZIP */
export async function pricesForZip(zip: string, keys: string[]): Promise<LookupResult> {
  const wanted = [...new Set(keys.filter((k) => BASE.has(k)))];
  const rows = await readArea(areaOf(zip), wanted);
  if (!rows) return { zip, date: "", items: [], missing: wanted };
  const items: PriceItem[] = [];
  let date = "";
  for (const k of wanted) {
    const row = rows.get(k);
    const it = row && showable(row);
    if (!it) continue;
    const { date: d, ...item } = it;
    items.push(item);
    if (d > date) date = d;
  }
  const have = new Set(items.map((i) => i.key));
  return { zip, date, items, missing: wanted.filter((k) => !have.has(k)) };
}
