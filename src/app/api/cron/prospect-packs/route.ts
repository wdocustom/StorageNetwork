import { NextRequest, NextResponse } from "next/server";
import { backfillPackDetails } from "@/lib/server/pack-details";
import { backfillLooks } from "@/lib/server/site-look";
import { packWork } from "@/lib/site-look";
import { buildQueuedPacks } from "@/lib/server/tote-prospects";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// POST /api/cron/prospect-packs: hourly, builds free lead packs for the tote
// rental businesses Grokbot reported (platform outreach, 4 a run), so each
// link is ready before Grokbot offers it.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const built = await buildQueuedPacks(4);
  // Then one more kind of work, never two: reading websites and drawing in the
  // same run went over the server's memory (128 MB, half of it the app).
  // Even hours read what signup fills in, odd hours draw site looks; when one
  // has nothing to do, the other gets the hour.
  const read = () => backfillPackDetails(6).catch((e) => (console.error("[Cron] pack details:", e), 0));
  const draw = () => backfillLooks(5).catch((e) => (console.error("[Cron] site looks:", e), 0));
  let details = 0;
  let looks = 0;
  if (packWork(new Date().getUTCHours()) === "looks") {
    looks = await draw();
    if (!looks) details = await read();
  } else {
    details = await read();
    if (!details) looks = await draw();
  }
  const result = { ...built, details, looks };
  console.log("[Cron] Prospect packs:", result);
  return NextResponse.json({ success: true, ...result });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
