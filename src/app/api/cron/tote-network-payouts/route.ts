import { NextRequest, NextResponse } from "next/server";
import { processDueNetworkPayouts } from "@/lib/server/tote-networks";
import { NETWORK_PAYOUT_HOLD_DAYS } from "@/lib/tote-network";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/tote-network-payouts: the daily pass that pays tote rental
// networks their cut of their locations' card bookings, once each payment
// has cleared (NETWORK_PAYOUT_HOLD_DAYS). Voids cuts on cancelled bookings.
// Safe to re-run: every row is claimed before it's paid.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processDueNetworkPayouts();
    console.log("[Cron] Tote network payouts:", result);
    return NextResponse.json({ success: true, timestamp: new Date().toISOString(), holdDays: NETWORK_PAYOUT_HOLD_DAYS, ...result });
  } catch (error) {
    console.error("[Cron] Tote network payouts failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
