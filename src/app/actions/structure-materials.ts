"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop materials, worked out on the server
//
// The takeoff (what a design takes: lumber packed onto boards, sheets laid
// out, nails counted joint by joint from IRC Table R602.3(1)) and the budget
// build (cheaper framing that still passes every check) run here, so their
// rules never ship in page JavaScript. The browser gets the list itself, the
// same list the free designer has always shown, and prices it with the
// buyer's ZIP or the installer's own prices (pricing.ts, a multiplication).
// ═══════════════════════════════════════════════════════════════════════════

import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { budgetBuild, type BudgetResult } from "@/lib/structures/budget";
import { frameStructure } from "@/lib/structures/framing";
import { baselineBook, type PriceBook } from "@/lib/structures/pricing/pricing";
import { takeoff, type TakeoffResult } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { parseSpec } from "@/lib/structures/spec";

export type MaterialsResult = { ok: true; materials: TakeoffResult } | { ok: false; error: string };
export type BudgetActionResult = { ok: true; budget: BudgetResult } | { ok: false; error: string };

// Every design edit asks (debounced in the browser): generous, but not a scraper's budget
const LIMIT = { limit: 240, window: "10 m" as const, identify: "ip" as const };

async function limited(action: string): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, ...LIMIT });
    return null;
  } catch (e) {
    if (e instanceof RateLimitError) return e.message;
    throw e;
  }
}

/** The design's materials list. */
export async function getStructureMaterials(rawSpec: unknown): Promise<MaterialsResult> {
  const spec = parseSpec(rawSpec);
  if (!spec) return { ok: false, error: "The design couldn't be read." };
  const slow = await limited("structure-materials");
  if (slow) return { ok: false, error: slow };
  const framing = frameStructure(spec);
  return { ok: true, materials: takeoff(spec, framing, buildSurfaces(spec, framing)) };
}

/**
 * The budget build at the buyer's prices: `prices` is the price book the
 * browser is showing (ZIP and installer prices laid over the baseline), by
 * key, dollars. Only keys the baseline knows are used.
 */
export async function getStructureBudget(rawSpec: unknown, prices: unknown): Promise<BudgetActionResult> {
  const spec = parseSpec(rawSpec);
  if (!spec) return { ok: false, error: "The design couldn't be read." };
  const slow = await limited("structure-budget");
  if (slow) return { ok: false, error: slow };
  return { ok: true, budget: budgetBuild(spec, bookFrom(prices)) };
}

function bookFrom(prices: unknown): PriceBook {
  const book = baselineBook();
  if (!prices || typeof prices !== "object") return book;
  for (const [key, value] of Object.entries(prices as Record<string, unknown>)) {
    const item = book.items[key];
    if (!item || typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 100_000) continue;
    book.items[key] = { ...item, price: Math.round(value * 100) / 100 };
  }
  return book;
}
