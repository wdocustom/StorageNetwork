import { NextRequest, NextResponse } from "next/server";
import { backfillPackDetails } from "@/lib/server/pack-details";
import { backfillLooks } from "@/lib/server/site-look";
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
  // Then what signup fills in, for packs that don't have it yet
  const details = await backfillPackDetails(6).catch((e) => (console.error("[Cron] pack details:", e), 0));
  // Then their sites' looks: own-brand businesses first, then packs
  const looks = await backfillLooks(8).catch((e) => (console.error("[Cron] site looks:", e), 0));
  const result = { ...built, details, looks };
  console.log("[Cron] Prospect packs:", result);
  return NextResponse.json({ success: true, ...result });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
