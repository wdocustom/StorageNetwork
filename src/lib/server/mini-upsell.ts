import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMiniUpsellEmail } from "@/lib/emails/miniUpsellTemplate";
import { norm, offLimits, openedOnly, sendCampaign, toteBuyers, totePurchases, type Buyer, type BuyerPurchase, type CampaignRun } from "@/lib/server/buyer-campaign";
import { TOTE_PLAN_MINI } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Mini Tote Rack Plans upsell ($9 owner price), once per person.
//
// Who: bought the 27-gallon tote plans at least AFTER_DAYS ago, has opened
// them, doesn't own the Mini plans, and passes the shared rules in
// buyer-campaign.ts. Hourly via /api/cron/mini-upsell.
// ═══════════════════════════════════════════════════════════════════════════

export const MINI_UPSELL_CAMPAIGN = "upsell_mini";
const DAY = 86400_000;
/** After the review request (days 7 to 9), so the two don't land together */
export const MINI_UPSELL_AFTER_DAYS = 10;

/** From a published 5-star review of the 27-gallon plans, given without an incentive. */
const QUOTE_REVIEW_ID = "1b16983a-0ad0-460a-b55b-7d456d4761f9";
export const MINI_UPSELL_QUOTE = "They were easy to follow, and the 3-D portion really made it clear what I needed to do.";

/** Tote plan buyers old enough to ask, without the Mini plans, not in `skip`. */
export function pickMiniUpsellBuyers(purchases: BuyerPurchase[], skip: Set<string>, now = Date.now()): Buyer[] {
  const ownsMini = purchases.filter((p) => p.plan_id === TOTE_PLAN_MINI.id).map((p) => norm(p.email));
  return toteBuyers(purchases, new Set([...skip, ...ownsMini])).filter((b) => now - Date.parse(b.purchasedAt) >= MINI_UPSELL_AFTER_DAYS * DAY);
}

export async function miniUpsellAudience(db: SupabaseClient, now = Date.now()): Promise<Buyer[]> {
  const [purchases, skip] = await Promise.all([totePurchases(db), offLimits(db, MINI_UPSELL_CAMPAIGN, now)]);
  return openedOnly(pickMiniUpsellBuyers(purchases, skip, now));
}

/** The quote, while its review is still published and still says it; and whose it is. */
async function reviewQuote(db: SupabaseClient): Promise<{ text: string; author: string } | null> {
  const { data } = await db.from("plan_reviews").select("email, comment, status").eq("id", QUOTE_REVIEW_ID).maybeSingle();
  const r = data as { email: string; comment: string | null; status: string } | null;
  return r?.status === "published" && r.comment?.includes(MINI_UPSELL_QUOTE) ? { text: MINI_UPSELL_QUOTE, author: norm(r.email) } : null;
}

export async function processMiniUpsell(db: SupabaseClient, send: typeof sendMiniUpsellEmail = sendMiniUpsellEmail, pause?: number): Promise<CampaignRun> {
  const [buyers, quote] = await Promise.all([miniUpsellAudience(db), reviewQuote(db)]);
  return sendCampaign(
    db,
    MINI_UPSELL_CAMPAIGN,
    buyers,
    (b, sendId, senderName) => send(b.email, { ...b, sendId, senderName, quote: quote && quote.author !== b.email ? quote.text : null }),
    pause,
  );
}
