import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { isBotAgent } from "@/lib/tote-visits";
import { readFunnelEvent } from "@/lib/rentals-funnel";
import { enforceActionRateLimit } from "@/lib/server/action-rate-limit";

export const dynamic = "force-dynamic";

// POST /api/rentals-funnel: a step on /rentals or in signup, from the
// browser. One row per visitor per step per day. Best effort: always 204.
export async function POST(req: NextRequest) {
  const ok = new NextResponse(null, { status: 204 });
  try {
    if (isBotAgent(req.headers.get("user-agent"))) return ok;
    const body = (await req.json().catch(() => null)) as { automated?: unknown } | null;
    const row = readFunnelEvent(body);
    if (!row || body?.automated === true) return ok;
    await enforceActionRateLimit({ action: "rentals-funnel", limit: 120, window: "60 s", identify: "ip" });
    await getServiceClient().from("rentals_funnel_events").upsert(row, { onConflict: "visitor_id,day,event,detail", ignoreDuplicates: true });
  } catch (err) {
    console.error("[rentals-funnel]", err);
  }
  return ok;
}
