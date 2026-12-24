import { NextRequest, NextResponse } from "next/server";
import { checkDueDomains } from "@/lib/server/site-domains";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// /api/cron/site-domains: hourly, checks businesses' own domains being set up,
// and that connected ones still point here (src/lib/server/site-domains.ts).
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ success: true, ...(await checkDueDomains()) });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
