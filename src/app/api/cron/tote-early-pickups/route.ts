import { NextRequest, NextResponse } from "next/server";
import { askEarlyPickups } from "@/lib/server/tote-gear";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// /api/cron/tote-early-pickups — daily. A booking in the next three days is
// short on totes or gear, and another customer's pickup is close: email that
// customer to ask if they're ready early. Only for businesses that turned it
// on (auto_early_pickup, migration 245), once per rental.

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, ...(await askEarlyPickups(new Date().toISOString().slice(0, 10))) });
  } catch (err) {
    console.error("[EarlyPickups] failed:", err);
    return NextResponse.json({ success: false, error: "Failed." }, { status: 500 });
  }
}

// The scheduler (cloudflare/worker.ts) sends GET.
export async function GET(req: NextRequest) {
  return POST(req);
}
