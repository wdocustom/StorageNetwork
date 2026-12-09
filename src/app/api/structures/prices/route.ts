import { NextRequest, NextResponse } from "next/server";
import { RateLimitError, enforceActionRateLimit } from "@/lib/server/action-rate-limit";
import { pricesForZip } from "@/lib/structures/pricing/lookup.server";
import type { PriceItem, PriceSource } from "@/lib/structures/pricing/types";

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/structures/prices?zip=68137&keys=2x4-8,osb-7/16,…
//
// Home Depot prices near a ZIP for the shed designer's materials list. Keys
// are the takeoff's price keys; unknown ones are ignored. Cached answers
// come back at once; a ZIP and item not seen this week is looked up with
// Gemini + Google Search (lookup.server.ts), which takes several seconds
// and is rate limited per IP. The client keeps the baseline price for
// anything in `missing`.
//
// The live lookup is off unless STRUCTURES_ZIP_PRICES=on: each one runs
// several Google searches through Gemini, billed per search. While it's
// off, prices already cached are still served and everything else stays
// at the baseline.
// ═══════════════════════════════════════════════════════════════════════════

export const maxDuration = 60;

export interface ZipPricesResponse {
  source: PriceSource;
  items: PriceItem[];
  missing: string[];
  /** Live lookups are switched off: only prices already cached came back */
  paused?: boolean;
}

export async function GET(req: NextRequest) {
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const keys = (req.nextUrl.searchParams.get("keys") ?? "").split(",").filter(Boolean).slice(0, 120);
  if (!keys.length) return NextResponse.json({ error: "No items asked for." }, { status: 400 });

  try {
    let result = await pricesForZip(zip, keys, { allowLookup: false });
    const paused = result.needsLookup && process.env.STRUCTURES_ZIP_PRICES !== "on";
    if (result.needsLookup && !paused) {
      if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return NextResponse.json({ error: "Price lookup isn't set up." }, { status: 503 });
      await enforceActionRateLimit({ action: "api.structures.prices", limit: 12, window: "1 h", identify: "ip" });
      result = await pricesForZip(zip, keys, { allowLookup: true });
    }
    const body: ZipPricesResponse = {
      source: { store: "Home Depot", zip, date: result.date || new Date().toISOString().slice(0, 10), how: "search" },
      items: result.items,
      missing: result.missing,
      ...(paused ? { paused: true } : {}),
    };
    return NextResponse.json(body, { headers: { "Cache-Control": result.needsLookup ? "no-store" : "public, max-age=3600" } });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429, headers: { "Retry-After": String(err.retryAfterSeconds) } });
    }
    console.error("[structures/prices]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't look up prices for that ZIP right now." }, { status: 502 });
  }
}
