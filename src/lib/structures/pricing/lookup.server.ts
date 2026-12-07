// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — Home Depot prices for a buyer's ZIP, looked up with Gemini
//
// Gemini searches the web (Google Search grounding) for each item at the
// Home Depot store nearest the ZIP and answers in JSON. What it says is
// checked before it's used:
//   • only keys we asked for, with a homedepot.com product URL
//   • a positive price within PLAUSIBLE × the baseline price; anything
//     outside is dropped (a wrong product, a bulk pack, a misread page)
// Items it doesn't find keep the baseline price; pricing.ts says which.
//
// Results are cached per ZIP and item for CACHE_TTL_MS, so a ZIP is looked
// up once a week however many buyers use it.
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
import { TtlCache } from "@/lib/cache";
import { BASELINE_PRICES } from "@/lib/structures/pricing/home-depot-baseline";
import type { PriceItem } from "@/lib/structures/pricing/types";

export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** An item the lookup didn't find is asked again sooner: a search can miss one day and find it the next */
const MISS_TTL_MS = 24 * 60 * 60 * 1000;
/** A ZIP price is used only between these multiples of the baseline price */
export const PLAUSIBLE = { min: 0.4, max: 2.5 } as const;
/** Items per Gemini call; calls run in parallel */
const BATCH = 6;

/** One cached answer: the item, or null when the lookup didn't find it (so it isn't asked again all week) */
type Cached = { item: PriceItem | null; date: string };
const cache = new TtlCache<Cached>(CACHE_TTL_MS, "structures:hd-price");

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
  /** Keys asked for that weren't found or didn't pass the checks */
  missing: string[];
}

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

/** Lookups running in this worker, so two buyers asking for the same ZIP at once share one search */
const inFlight = new Map<string, Promise<Map<string, PriceItem>>>();

function lookupBatch(zip: string, keys: string[]): Promise<Map<string, PriceItem>> {
  const id = `${zip}:${keys.join(",")}`;
  let running = inFlight.get(id);
  if (!running) {
    running = searchBatch(zip, keys).finally(() => inFlight.delete(id));
    inFlight.set(id, running);
  }
  return running;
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
  });
  const asked = new Set(keys);
  const found = new Map<string, PriceItem>();
  for (const a of parseAnswer(text)) {
    const item = checkAnswer(a, asked);
    if (item && !found.has(item.key)) found.set(item.key, item);
  }
  return found;
}

/** Prices for these keys near this ZIP: cached ones first, the rest looked up (`allowLookup` false: cache only) */
export async function pricesForZip(zip: string, keys: string[], opts: { allowLookup: boolean }): Promise<LookupResult & { needsLookup: boolean }> {
  const wanted = [...new Set(keys.filter((k) => BASE.has(k)))];
  const cached = await Promise.all(wanted.map(async (k) => [k, await cache.get(`${zip}:${k}`)] as const));
  const items: PriceItem[] = [];
  let date = "";
  const todo: string[] = [];
  for (const [k, hit] of cached) {
    if (!hit) todo.push(k);
    else {
      if (hit.item) items.push(hit.item);
      date = date > hit.date ? date : hit.date;
    }
  }

  if (todo.length && opts.allowLookup) {
    const today = new Date().toISOString().slice(0, 10);
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    const results = await Promise.allSettled(batches.map((b) => lookupBatch(zip, b)));
    results.forEach((r, i) => {
      if (r.status === "rejected") {
        // Not cached: the next buyer tries again
        console.error("[structures/prices] lookup failed:", describeAIError(r.reason));
        return;
      }
      for (const k of batches[i]) {
        const item = r.value.get(k) ?? null;
        if (item) items.push(item);
        void cache.set(`${zip}:${k}`, { item, date: today }, item ? CACHE_TTL_MS : MISS_TTL_MS);
      }
      date = today;
    });
    todo.length = 0;
    for (const [i, r] of results.entries()) if (r.status === "rejected") todo.push(...batches[i]);
  }

  const have = new Set(items.map((i) => i.key));
  return { zip, date, items, missing: wanted.filter((k) => !have.has(k)), needsLookup: todo.length > 0 };
}
