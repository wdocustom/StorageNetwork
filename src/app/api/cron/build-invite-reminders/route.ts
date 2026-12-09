import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { sendInviteReminders } from "@/lib/server/build-requests";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/build-invite-reminders — one reminder to each builder a
// homeowner invited to build their shed or coop, a few days on, if they
// haven't joined. Safe to re-run (reminded_at is claimed before sending).
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await sendInviteReminders(getServiceClient());
    return NextResponse.json({ success: true, timestamp: new Date().toISOString(), ...result, errors: result.errors.length ? result.errors : undefined });
  } catch (error) {
    console.error("[Cron] Build invite reminders failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
