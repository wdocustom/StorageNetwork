import { NextRequest, NextResponse } from "next/server";
import { pricesForZip } from "@/lib/structures/pricing/lookup.server";
import type { PriceItem, PriceSource } from "@/lib/structures/pricing/types";

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/structures/prices?zip=68137&keys=2x4-8,osb-7/16,…
//
// Stored Home Depot prices near a ZIP for the shed designer's materials
// list, read from the database (lookup.server.ts). Nothing here searches
// the web or calls Gemini. The client keeps the baseline price for anything
// in `missing`.
// ═══════════════════════════════════════════════════════════════════════════

export interface ZipPricesResponse {
  source: PriceSource;
  items: PriceItem[];
  missing: string[];
}

export async function GET(req: NextRequest) {
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const keys = (req.nextUrl.searchParams.get("keys") ?? "").split(",").filter(Boolean).slice(0, 120);
  if (!keys.length) return NextResponse.json({ error: "No items asked for." }, { status: 400 });

  try {
    const result = await pricesForZip(zip, keys);
    const body: ZipPricesResponse = {
      source: { store: "Home Depot", zip, date: result.date || new Date().toISOString().slice(0, 10), how: "search" },
      items: result.items,
      missing: result.missing,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (err) {
    console.error("[structures/prices]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't look up prices for that ZIP right now." }, { status: 502 });
  }
}
