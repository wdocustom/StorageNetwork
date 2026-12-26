import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { runServiceAreaUpdates } from "@/lib/server/service-area-updates";

export const dynamic = "force-dynamic";

// One-time update of installers' booking areas (src/lib/server/service-area-updates.ts).
// Once the list is worked through, each run is one empty query.

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runServiceAreaUpdates(getServiceClient());
    if (result.changed || result.failed) console.log("[Cron:service-area-updates]", JSON.stringify(result));
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("[Cron:service-area-updates] Failed:", err);
    return NextResponse.json({ success: false, error: "Update failed" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
