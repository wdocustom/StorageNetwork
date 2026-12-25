import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendInventoryUpsellEmail } from "@/lib/emails/inventoryUpsellTemplate";
import { allRows, norm, offLimits, openedOnly, sendCampaign, toteBuyers, totePurchases, type Buyer, type BuyerPurchase, type CampaignRun } from "@/lib/server/buyer-campaign";

// ═══════════════════════════════════════════════════════════════════════════
// Smart Inventory upsell ($5, once), to tote plan buyers around the time
// their rack is up.
//
// When: AFTER_DAYS after buying, or the day after they review their plans if
// that's sooner. Who: opened their plans, doesn't have Smart Inventory, didn't
// get the earlier Smart Inventory email in the last OLD_EMAIL_GAP_DAYS, and
// passes the shared rules in buyer-campaign.ts.
// Daily via /api/cron/inventory-upsell.
// ═══════════════════════════════════════════════════════════════════════════

export const INVENTORY_UPSELL_CAMPAIGN = "upsell_inventory";
/** The Smart Inventory email this replaced (Nov 16 to Dec 2026, sent on day 4) */
const OLD_CAMPAIGN = "smart_inventory_nov2026";
export const OLD_EMAIL_GAP_DAYS = 30;
const DAY = 86400_000;
/** Most reviews came 10 to 28 days after buying, so racks take a few weeks */
export const INVENTORY_UPSELL_AFTER_DAYS = 21;

/** `reviewed`: email → when they reviewed their plans. */
export function pickInventoryBuyers(purchases: BuyerPurchase[], skip: Set<string>, reviewed: Map<string, string>, now = Date.now()): Buyer[] {
  return toteBuyers(purchases, skip).filter((b) => {
    const review = reviewed.get(b.email);
    return now - Date.parse(b.purchasedAt) >= INVENTORY_UPSELL_AFTER_DAYS * DAY || (!!review && now - Date.parse(review) >= DAY);
  });
}

export async function inventoryUpsellAudience(db: SupabaseClient, now = Date.now()): Promise<Buyer[]> {
  const oldSince = new Date(now - OLD_EMAIL_GAP_DAYS * DAY).toISOString();
  const [purchases, skip, owners, old, reviews] = await Promise.all([
    totePurchases(db),
    offLimits(db, INVENTORY_UPSELL_CAMPAIGN, now),
    allRows<{ email: string }>((a, b) => db.from("diy_inventory_access").select("email").order("id").range(a, b)),
    allRows<{ email: string }>((a, b) => db.from("plan_buyer_campaigns").select("email").eq("campaign", OLD_CAMPAIGN).gte("sent_at", oldSince).order("email").range(a, b)),
    allRows<{ email: string; created_at: string }>((a, b) => db.from("plan_reviews").select("email, created_at").order("id").range(a, b)),
  ]);
  for (const r of [...owners, ...old]) skip.add(norm(r.email));
  return openedOnly(pickInventoryBuyers(purchases, skip, new Map(reviews.map((r) => [norm(r.email), r.created_at])), now));
}

export async function processInventoryUpsell(db: SupabaseClient, send: typeof sendInventoryUpsellEmail = sendInventoryUpsellEmail, pause?: number): Promise<CampaignRun> {
  return sendCampaign(db, INVENTORY_UPSELL_CAMPAIGN, await inventoryUpsellAudience(db), (b, sendId, senderName) => send(b.email, { ...b, sendId, senderName }), pause);
}
