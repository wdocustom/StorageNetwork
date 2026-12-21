import { NextRequest, NextResponse } from "next/server";
import { runBusinessSnapshots } from "@/lib/server/business-snapshots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/cron/business-snapshots — daily. Each tote rental business's
// numbers: where it started (once) and each full week (once). For success
// stories. Safe to rerun.

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runBusinessSnapshots();
    if (summary.errors.length) console.error("[cron/business-snapshots]", summary.errors);
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    console.error("[cron/business-snapshots] failed:", err);
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
