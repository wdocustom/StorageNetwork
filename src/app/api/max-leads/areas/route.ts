import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { marketsFor, maxBusinesses } from "@/lib/server/max-leads/engine";

export const dynamic = "force-dynamic";

// GET /api/max-leads/areas — where our outside finder should look: every
// city (and its ZIPs) that a live business with MAX Marketing delivers to.
// Changes as businesses join, expand or turn MAX Marketing off. No business
// names or details. Same key as /api/max-leads/ingest.

export async function GET(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const markets = marketsFor(await maxBusinesses());
    return NextResponse.json({ success: true, updatedAt: new Date().toISOString(), lookbackDays: 7, markets });
  } catch (err) {
    console.error("[max-leads/areas] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't load areas." }, { status: 500 });
  }
}
