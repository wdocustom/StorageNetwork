import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { assignFulfillmentInstaller } from "@/app/actions/realtor-gift-fulfillment";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/gift-assign: hourly, tries again to find a local tote rental
// business for scheduled realtor gifts nobody could take yet (no stock, no
// room, or nobody new in the area). Assigning is idempotent.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const { data } = await getServiceClient()
    .from("tote_rental_gifts")
    .select("id")
    .eq("status", "scheduled")
    .is("installer_id", null)
    .order("delivery_window_start", { ascending: true })
    .limit(25);
  let assigned = 0;
  for (const g of data ?? []) {
    const r = await assignFulfillmentInstaller(g.id as string).catch(() => ({ ok: false }));
    if (r.ok) assigned++;
  }
  const result = { waiting: (data ?? []).length, assigned };
  console.log("[Cron] Gift assign:", result);
  return NextResponse.json({ success: true, ...result });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
