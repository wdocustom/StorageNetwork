import { NextRequest, NextResponse } from "next/server";
import { backfillPackDetails } from "@/lib/server/pack-details";
import { backfillLooks } from "@/lib/server/site-look";
import { packWork } from "@/lib/site-look";
import { sendAskedPacks } from "@/lib/server/pack-requests";
import { buildQueuedPacks } from "@/lib/server/tote-prospects";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** A sketch or a pack takes 10 to 18 seconds */
const START_WITHIN_MS = 8_000;

// POST /api/cron/prospect-packs: hourly, builds free lead packs for the tote
// rental businesses Grokbot reported (platform outreach, 3 a run), so each
// link is ready before Grokbot offers it.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  // The hourly jobs pass the server's memory limit early on, and it's stopped
  // about 30 seconds later, whatever is running. So: short runs. Nothing new
  // starts late, and what's left waits for the next hour.
  const started = Date.now();
  const early = () => Date.now() - started < START_WITHIN_MS;
  const built = await buildQueuedPacks(3);
  // Whoever asked for theirs on /rentals and left before it was done
  const emailed = (await sendAskedPacks().catch((e) => (console.error("[Cron] asked packs:", e), []))).length;
  // Then what a pack shows of their website, and sketches of their site. They take turns going first.
  let details = 0;
  let looks = 0;
  for (const work of packWork(new Date().getUTCHours())) {
    if (!early()) break;
    if (work === "looks") looks = await backfillLooks(3).catch((e) => (console.error("[Cron] site looks:", e), 0));
    else details = await backfillPackDetails(6, early).catch((e) => (console.error("[Cron] pack details:", e), 0));
  }
  const result = { ...built, emailed, details, looks };
  console.log("[Cron] Prospect packs:", result);
  return NextResponse.json({ success: true, ...result });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
