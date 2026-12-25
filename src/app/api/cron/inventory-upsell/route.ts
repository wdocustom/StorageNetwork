import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { processInventoryUpsell } from "@/lib/server/inventory-upsell";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST /api/cron/inventory-upsell: the Smart Inventory offer to tote plan buyers, once
// each. Sends only while "upsell_inventory" is in MARKETING_CAMPAIGNS_ON.
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await processInventoryUpsell(getServiceClient());
    console.log("[InventoryUpsell]", { ...result, errors: result.errors.length });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[Cron] Inventory upsell failed:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
