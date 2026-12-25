import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMiniUpsellEmail } from "@/lib/emails/miniUpsellTemplate";
import { MARKETING_GAP_DAYS, MARKETING_PREFIX, campaignOn, marketingSenderName } from "@/lib/server/marketing-campaigns";
import { plansOpenedBy } from "@/lib/server/plan-usage";
import { TOTE_PLAN_ID, TOTE_PLAN_MINI, parseTotePlanDesign, totePlanName } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Mini Tote Rack Plans upsell ($9 owner price), once per person.
//
// Who: bought the 27-gallon tote plans at least AFTER_DAYS ago, has opened
// them, doesn't own the Mini plans, hasn't unsubscribed, and hasn't had a
// marketing email in the last MARKETING_GAP_DAYS.
// Daily via /api/cron/mini-upsell. While it's switched off
// (marketing-campaigns.ts) a run only counts who would get it.
// ═══════════════════════════════════════════════════════════════════════════

export const MINI_UPSELL_CAMPAIGN = "upsell_mini";
const DAY = 86400_000;
/** After the review request (days 7 to 9), so the two don't land together */
export const MINI_UPSELL_AFTER_DAYS = 10;
const PAGE = 1000;
const PAUSE_MS = 600;

/** From a published 5-star review of the 27-gallon plans, given without an incentive. */
const QUOTE_REVIEW_ID = "1b16983a-0ad0-460a-b55b-7d456d4761f9";
export const MINI_UPSELL_QUOTE = "They were easy to follow, and the 3-D portion really made it clear what I needed to do.";

export interface UpsellPurchase {
  email: string | null;
  plan_id: string;
  access_token: string | null;
  customer_name: string | null;
  build_config: unknown;
  purchased_at: string;
  stripe_session_id: string | null;
  included_from: string | null;
}

export interface MiniUpsellBuyer {
  email: string;
  accessToken: string;
  customerName: string | null;
  designName: string | null;
  purchasedAt: string;
}

const norm = (e: unknown) => String(e ?? "").trim().toLowerCase();

/**
 * Tote plan buyers old enough to ask, without the Mini plans, not in `skip`.
 * Timed from their first real purchase; named after their newest.
 */
export function pickMiniUpsellBuyers(purchases: UpsellPurchase[], skip: Set<string>, now = Date.now()): MiniUpsellBuyer[] {
  const ownsMini = new Set(purchases.filter((p) => p.plan_id === TOTE_PLAN_MINI.id).map((p) => norm(p.email)));
  const byEmail = new Map<string, UpsellPurchase[]>();
  for (const p of purchases) {
    const email = norm(p.email);
    if (!email || !p.access_token || p.plan_id !== TOTE_PLAN_ID) continue;
    // Plans that came free with something else aren't a purchase
    if (p.included_from || (p.stripe_session_id ?? "").startsWith("included")) continue;
    if (ownsMini.has(email) || skip.has(email)) continue;
    byEmail.set(email, [...(byEmail.get(email) ?? []), p]);
  }
  const out: MiniUpsellBuyer[] = [];
  for (const [email, rows] of byEmail) {
    rows.sort((a, b) => Date.parse(a.purchased_at) - Date.parse(b.purchased_at));
    if (now - Date.parse(rows[0].purchased_at) < MINI_UPSELL_AFTER_DAYS * DAY) continue;
    const newest = rows[rows.length - 1];
    const design = parseTotePlanDesign(newest.build_config);
    out.push({
      email,
      accessToken: newest.access_token as string,
      customerName: rows.map((r) => r.customer_name).filter(Boolean).pop() ?? null,
      designName: design ? totePlanName(design) : null,
      purchasedAt: rows[0].purchased_at,
    });
  }
  return out;
}

/** Every row of a query, a page at a time. Throws on a failed lookup, so nobody is emailed on a guess. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}

export async function miniUpsellAudience(db: SupabaseClient, now = Date.now()): Promise<MiniUpsellBuyer[]> {
  const since = new Date(now - MARKETING_GAP_DAYS * DAY).toISOString();
  const [purchases, optouts, had, recent] = await Promise.all([
    all<UpsellPurchase>((a, b) =>
      db
        .from("public_plan_purchases")
        .select("email, plan_id, access_token, customer_name, build_config, purchased_at, stripe_session_id, included_from")
        .in("plan_id", [TOTE_PLAN_ID, TOTE_PLAN_MINI.id])
        .order("id")
        .range(a, b),
    ),
    all<{ email: string }>((a, b) => db.from("customer_marketing_optouts").select("email").order("id").range(a, b)),
    all<{ email: string }>((a, b) => db.from("plan_buyer_campaigns").select("email").eq("campaign", MINI_UPSELL_CAMPAIGN).order("email").range(a, b)),
    all<{ email: string }>((a, b) =>
      db.from("plan_buyer_campaigns").select("email").like("campaign", `${MARKETING_PREFIX}%`).gte("sent_at", since).order("email").range(a, b),
    ),
  ]);
  const skip = new Set([...optouts, ...had, ...recent].map((r) => norm(r.email)));
  const buyers = pickMiniUpsellBuyers(purchases, skip, now);
  const usage = await plansOpenedBy(buyers);
  return buyers.filter((b) => usage.get(b.email)?.opened);
}

/** The quote, while its review is still published and still says it; and whose it is. */
async function reviewQuote(db: SupabaseClient): Promise<{ text: string; author: string } | null> {
  const { data } = await db.from("plan_reviews").select("email, comment, status").eq("id", QUOTE_REVIEW_ID).maybeSingle();
  const r = data as { email: string; comment: string | null; status: string } | null;
  return r?.status === "published" && r.comment?.includes(MINI_UPSELL_QUOTE) ? { text: MINI_UPSELL_QUOTE, author: norm(r.email) } : null;
}

export interface MiniUpsellResult {
  on: boolean;
  eligible: number;
  sent: number;
  errors: string[];
}

export async function processMiniUpsell(db: SupabaseClient, send: typeof sendMiniUpsellEmail = sendMiniUpsellEmail, pause = PAUSE_MS): Promise<MiniUpsellResult> {
  const buyers = await miniUpsellAudience(db);
  const result: MiniUpsellResult = { on: campaignOn(MINI_UPSELL_CAMPAIGN), eligible: buyers.length, sent: 0, errors: [] };
  if (!result.on) return result;
  const senderName = marketingSenderName();
  if (!senderName) throw new Error("MARKETING_SENDER_NAME isn't set, so nothing was sent.");

  const quote = await reviewQuote(db);
  for (const b of buyers) {
    // Claim first: a second run can't email the same person twice
    const { data: claim, error } = await db.from("plan_buyer_campaigns").insert({ email: b.email, campaign: MINI_UPSELL_CAMPAIGN }).select("id").single();
    if (error || !claim) continue;
    const sent = await send(b.email, {
      ...b,
      sendId: claim.id as string,
      senderName,
      quote: quote && quote.author !== b.email ? quote.text : null,
    }).catch((err: unknown) => ({ success: false, error: err instanceof Error ? err.message : String(err), messageId: undefined }));
    if (sent.success) {
      result.sent++;
      await db.from("plan_buyer_campaigns").update({ message_id: sent.messageId ?? null }).eq("id", claim.id);
    } else {
      // Give the claim back so tomorrow's run tries again
      await db.from("plan_buyer_campaigns").delete().eq("id", claim.id);
      result.errors.push(sent.error ?? "send failed");
    }
    if (pause) await new Promise((r) => setTimeout(r, pause));
  }
  return result;
}
