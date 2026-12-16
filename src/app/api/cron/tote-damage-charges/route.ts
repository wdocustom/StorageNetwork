import { NextRequest, NextResponse } from "next/server";
import { processDueDamageCharges } from "@/lib/server/tote-damage";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/tote-damage-charges: the hourly pass that charges damaged-
// tote fees to the last customer's card on file once their notice period
// (DAMAGE_NOTICE_HOURS) is up. Safe to re-run: each charge is idempotent.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processDueDamageCharges();
    console.log("[Cron] Tote damage charges:", result);
    return NextResponse.json({ success: true, timestamp: new Date().toISOString(), ...result });
  } catch (error) {
    console.error("[Cron] Tote damage charges failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
