import { NextRequest, NextResponse } from "next/server";
import { runMaxLeads } from "@/lib/server/max-leads/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/cron/max-leads — hourly. MAX Marketing leads for every live
// business with it on: listing agents once a day, moving posts every few
// hours (src/lib/server/max-leads/engine.ts). Safe to rerun.
//
// ?dry=1 fetches, matches and drafts without writing or sending, and
// returns what it would have done. ?business=<id> runs one business;
// ?force=1 ignores the once-a-day / every-few-hours spacing.
// ═══════════════════════════════════════════════════════════════════════════

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const q = req.nextUrl.searchParams;
  try {
    const summary = await runMaxLeads({
      dryRun: q.get("dry") === "1",
      businessId: q.get("business") ?? undefined,
      force: q.get("force") === "1",
    });
    if (summary.errors.length) console.error("[cron/max-leads]", summary.errors);
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    console.error("[cron/max-leads] failed:", err);
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
