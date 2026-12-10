// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — Home Depot prices near a buyer's ZIP, looked up with Gemini
//
// Gemini searches the web (Google Search grounding) for each item at the
// Home Depot store nearest the ZIP and answers in JSON. What it says is
// checked before it's used:
//   • only keys we asked for, with a homedepot.com product URL
//   • a positive price within PLAUSIBLE × the baseline price; anything
//     outside is dropped (a wrong product, a bulk pack, a misread page)
// Items it doesn't find keep the baseline price; pricing.ts says which.
//
// Every answer is kept in the database (structure_area_prices) by area: the
// first three digits of the ZIP, since nearby ZIPs shop at the same stores.
// So an area's item is searched once a month for every visitor, not once
// per visit. Google bills each search, so the lookups are capped:
//   • claim_structure_price_lookups hands out only items that are due
//     (found: 30 days; not found: 7 days; errored: an hour; a lookup that
//     never reported back, cut off mid-search: 6 hours, so a request that keeps
//     getting cut off can't pay for the same searches over and over)
//     and only up to the day's batch cap, site-wide
//     (STRUCTURES_PRICE_BATCHES_PER_DAY, default DEFAULT_DAILY_BATCHES)
//   • STRUCTURES_ZIP_PRICES=off stops new lookups; stored prices still serve
//   • without the table (or with the database unreachable) nothing is
//     looked up at all
//
// What this can and can't do: the search sees homedepot.com pages as
// Google indexed them, priced for whatever store the page showed then. It
// is a current Home Depot listing price, not a promise of the price at the
// buyer's own store; the designer says so.
//
// Server only.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText } from "ai";
import { z } from "zod";
import { GEMINI_MODEL, describeAIError } from "@/lib/ai-provider";
import { getServiceClient } from "@/lib/supabase-server";
import { BASELINE_PRICES } from "@/lib/structures/pricing/home-depot-baseline";
import type { PriceItem } from "@/lib/structures/pricing/types";

/** A found price is searched again after this many days, and shown for up to STALE_DAYS while that waits on the cap */
export const FRESH_DAYS = 30;
const STALE_DAYS = 120;
/** A ZIP price is used only between these multiples of the baseline price */
export const PLAUSIBLE = { min: 0.4, max: 2.5 } as const;
/** Items per Gemini call; calls run in parallel */
const BATCH = 6;
/** Gemini calls a day across the site: 8 × 6 items, about half a new area a day (each call runs several billed searches) */
export const DEFAULT_DAILY_BATCHES = 8;

/** First three digits of a ZIP: the area prices are kept for */
export const areaOf = (zip: string) => zip.slice(0, 3);

export function dailyBatches(): number {
  const n = Number(process.env.STRUCTURES_PRICE_BATCHES_PER_DAY);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_DAILY_BATCHES;
}

export const lookupsOff = () => process.env.STRUCTURES_ZIP_PRICES === "off" || !process.env.GOOGLE_GENERATIVE_AI_API_KEY;

const BASE = new Map(BASELINE_PRICES.map((p) => [p.key, p]));

const AnswerSchema = z.array(
  z.object({
    key: z.string(),
    // Gemini sometimes answers "$7.98"
    price: z.union([z.number(), z.string().transform((v) => Number(v.replace(/[$,\s]/g, "")))]),
    product: z.string().max(300),
    url: z.string().max(500),
  }),
);

export interface LookupResult {
  zip: string;
  date: string;
  items: PriceItem[];
  /** Keys asked for with no area price to show (they keep the baseline) */
  missing: string[];
  /** Some keys are due a search that didn't start: lookups are off, or today's cap is used up */
  held: boolean;
}

type Row = { key: string; status: "found" | "missing" | "failed" | "pending"; item: (PriceItem & { date?: string }) | null; checked_at: string };

/** Pull the JSON array out of a model reply (it may wrap it in a code fence or a sentence) */
export function parseAnswer(text: string): z.infer<typeof AnswerSchema> {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = AnswerSchema.safeParse(JSON.parse(text.slice(start, end + 1)));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** Keep an answer only if it's a Home Depot product page for a key we asked about, at a believable price */
export function checkAnswer(a: z.infer<typeof AnswerSchema>[number], asked: Set<string>): PriceItem | null {
  const base = BASE.get(a.key);
  if (!base || !asked.has(a.key)) return null;
  if (!Number.isFinite(a.price) || a.price <= 0) return null;
  if (a.price < base.price * PLAUSIBLE.min || a.price > base.price * PLAUSIBLE.max) return null;
  let url: URL;
  try {
    url = new URL(a.url);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/(^|\.)homedepot\.com$/.test(url.hostname)) return null;
  return { key: a.key, name: a.product.trim() || base.name, price: Math.round(a.price * 100) / 100, unit: base.unit, url: url.toString(), checked: "listing" };
}

function prompt(zip: string, keys: string[]): string {
  const lines = keys.map((k) => {
    const b = BASE.get(k)!;
    return `- ${k}: ${b.name} (sold per ${b.unit}; the same product or this store's nearest equal)`;
  });
  return [
    `Find the current price at the Home Depot store nearest US ZIP code ${zip} for each item below. Use homedepot.com product pages only.`,
    "Report only prices you actually see on homedepot.com: never estimate, average or remember a price. Skip any item you can't find.",
    "Use the price for one unit as listed (one board, sheet, bundle, box or roll), not a bulk or pallet price.",
    "",
    ...lines,
    "",
    'Reply with only a JSON array, no other text: [{"key": "...", "price": 0.00, "product": "name as listed", "url": "https://www.homedepot.com/p/..."}]',
  ].join("\n");
}

async function searchBatch(zip: string, keys: string[]): Promise<Map<string, PriceItem>> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const google = createGoogleGenerativeAI({ apiKey });
  const { text } = await generateText({
    model: google(GEMINI_MODEL),
    // Cast: @ai-sdk/google's tool type comes from an older provider-utils than ai's; the runtime shape is the same
    tools: { google_search: google.tools.googleSearch({}) as never },
    prompt: prompt(zip, keys),
    temperature: 0,
    // Thinking is billed as output: reading prices off search results needs little ("minimal" is refused by 3.8 Flash)
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
  });
  const asked = new Set(keys);
  const found = new Map<string, PriceItem>();
  for (const a of parseAnswer(text)) {
    const item = checkAnswer(a, asked);
    if (item && !found.has(item.key)) found.set(item.key, item);
  }
  return found;
}

const DAY = 24 * 60 * 60 * 1000;
const DUE_AFTER: Record<Row["status"], number> = { found: FRESH_DAYS * DAY, missing: 7 * DAY, failed: 60 * 60 * 1000, pending: 6 * 60 * 60 * 1000 };

/** Same rule as claim_structure_price_lookups: is this key due a search? */
export function isDue(row: Pick<Row, "status" | "checked_at"> | undefined, now = Date.now()): boolean {
  if (!row) return true;
  return now - new Date(row.checked_at).getTime() > DUE_AFTER[row.status];
}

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

/** Search the claimed keys and store every answer: found, not found, or errored */
async function lookUp(area: string, zip: string, keys: string[]): Promise<void> {
  const batches: string[][] = [];
  for (let i = 0; i < keys.length; i += BATCH) batches.push(keys.slice(i, i + BATCH));
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const db = getServiceClient();
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const found = await searchBatch(zip, batch);
        const rows = batch.map((key) => {
          const item = found.get(key);
          return item ? { area, key, zip, status: "found", item: { ...item, date: today }, checked_at: now } : { area, key, zip, status: "missing", item: null, checked_at: now };
        });
        const { error } = await db.from("structure_area_prices").upsert(rows, { onConflict: "area,key" });
        if (error) console.error("[structures/prices] save failed:", error.message);
      } catch (err) {
        console.error("[structures/prices] lookup failed:", describeAIError(err));
        // Keep any older price; try again in an hour
        const { error } = await db.from("structure_area_prices").update({ status: "failed", checked_at: now }).eq("area", area).in("key", batch);
        if (error) console.error("[structures/prices] save failed:", error.message);
      }
    }),
  );
}

/**
 * Prices for these keys near this ZIP. `allowLookup` false: stored prices
 * only (with `held` saying whether a search is due). True: claim what's due
 * within today's cap, search it, then answer.
 */
export async function pricesForZip(zip: string, keys: string[], opts: { allowLookup: boolean }): Promise<LookupResult> {
  const wanted = [...new Set(keys.filter((k) => BASE.has(k)))];
  const area = areaOf(zip);
  let rows = await readArea(area, wanted);
  if (!rows) return { zip, date: "", items: [], missing: wanted, held: false };

  let due = wanted.filter((k) => isDue(rows!.get(k)));
  if (due.length && opts.allowLookup && !lookupsOff()) {
    const { data, error } = await getServiceClient().rpc("claim_structure_price_lookups", {
      p_area: area,
      p_zip: zip,
      p_keys: due,
      p_batch_size: BATCH,
      p_daily_batches: dailyBatches(),
    });
    if (error) console.error("[structures/prices] claim failed:", error.message);
    const claimed = ((data as string[] | null) ?? []).filter((k) => BASE.has(k));
    if (claimed.length) {
      await lookUp(area, zip, claimed);
      rows = (await readArea(area, wanted)) ?? rows;
      due = wanted.filter((k) => isDue(rows!.get(k)));
    }
  }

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
  return { zip, date, items, missing: wanted.filter((k) => !have.has(k)), held: due.length > 0 };
}
