import { NextRequest, NextResponse } from "next/server";
import { runGuideEngine } from "@/lib/server/moving-guides";

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/cron/moving-guides — hourly. Writes the next moving guide (up to
// the daily cap set on /dashboard/admin/moving-guides), rewrites one whose
// facts changed, retires guides for markets that lost coverage, routes
// waiting leads to businesses that now cover them, and pings IndexNow.
// ═══════════════════════════════════════════════════════════════════════════

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runGuideEngine();
    if (summary.errors.length) console.error("[cron/moving-guides]", summary.errors);
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    console.error("[cron/moving-guides] failed:", err);
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
