import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { processReviewForJig } from "@/lib/server/review-for-jig";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/review-for-jig — the one-time "review your plans, get the
// Ladder Building Jig plans free" email to past plan buyers. Safe to re-run:
// each person is emailed once (plan_buyer_campaigns).
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processReviewForJig(getServiceClient());
    return NextResponse.json({ success: true, timestamp: new Date().toISOString(), ...result, errors: result.errors.length ? result.errors : undefined });
  } catch (error) {
    console.error("[Cron] Review for jig failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
