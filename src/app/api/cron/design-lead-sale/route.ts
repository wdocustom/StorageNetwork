import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { processDesignLeadSale } from "@/lib/server/design-lead-sale";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/design-lead-sale — the flash-sale email to each person who
// emailed themselves a design and hasn't bought. Hourly; sends only while
// the sale runs, once per person (plan_buyer_campaigns). Safe to re-run.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processDesignLeadSale(getServiceClient());
    return NextResponse.json({ success: true, timestamp: new Date().toISOString(), ...result, errors: result.errors.length ? result.errors : undefined });
  } catch (error) {
    console.error("[Cron] Design lead sale email failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
