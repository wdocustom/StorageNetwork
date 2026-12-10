import { NextRequest, NextResponse } from "next/server";
import { RateLimitError, enforceActionRateLimit } from "@/lib/server/action-rate-limit";
import { lookupsOff, pricesForZip } from "@/lib/structures/pricing/lookup.server";
import type { PriceItem, PriceSource } from "@/lib/structures/pricing/types";

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/structures/prices?zip=68137&keys=2x4-8,osb-7/16,…
//
// Home Depot prices near a ZIP for the shed designer's materials list. Keys
// are the takeoff's price keys; unknown ones are ignored. Prices are kept in
// the database by area (lookup.server.ts), so most answers are a quick read.
// Items the area hasn't had searched lately are looked up with Gemini and
// Google Search, within a site-wide daily cap, which takes several seconds
// and is rate limited per IP. The client keeps the baseline price for
// anything in `missing`.
//
// STRUCTURES_ZIP_PRICES=off stops new lookups; stored prices still serve.
// ═══════════════════════════════════════════════════════════════════════════

export const maxDuration = 60;

export interface ZipPricesResponse {
  source: PriceSource;
  items: PriceItem[];
  missing: string[];
  /** Some items are due a lookup that can't run now (switched off or today's cap reached): they show the baseline */
  paused?: boolean;
}

export async function GET(req: NextRequest) {
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const keys = (req.nextUrl.searchParams.get("keys") ?? "").split(",").filter(Boolean).slice(0, 120);
  if (!keys.length) return NextResponse.json({ error: "No items asked for." }, { status: 400 });

  try {
    let result = await pricesForZip(zip, keys, { allowLookup: false });
    if (result.held && !lookupsOff()) {
      try {
        await enforceActionRateLimit({ action: "api.structures.prices", limit: 12, window: "1 h", identify: "ip" });
        result = await pricesForZip(zip, keys, { allowLookup: true });
      } catch (err) {
        // Over this visitor's limit: answer with the stored prices
        if (!(err instanceof RateLimitError)) throw err;
      }
    }
    const paused = result.held;
    const body: ZipPricesResponse = {
      source: { store: "Home Depot", zip, date: result.date || new Date().toISOString().slice(0, 10), how: "search" },
      items: result.items,
      missing: result.missing,
      ...(paused ? { paused: true } : {}),
    };
    return NextResponse.json(body, { headers: { "Cache-Control": paused || result.missing.length ? "no-store" : "public, max-age=3600" } });
  } catch (err) {
    console.error("[structures/prices]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't look up prices for that ZIP right now." }, { status: 502 });
  }
}
