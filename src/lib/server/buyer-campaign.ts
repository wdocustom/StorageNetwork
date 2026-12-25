import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SendEmailResult } from "@/lib/emails/core";
import { MARKETING_GAP_DAYS, MARKETING_PREFIX, campaignOn, marketingSenderName } from "@/lib/server/marketing-campaigns";
import { plansOpenedBy } from "@/lib/server/plan-usage";
import { TOTE_PLAN_ID, TOTE_PLAN_MINI, parseTotePlanDesign, totePlanName } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// What every offer to tote plan buyers shares: who can get one (opened their
// plans, not unsubscribed, doesn't get it free with a Pro account, no other
// offer this week) and sending it once.
// Each campaign adds its own timing and exclusions (mini-upsell.ts,
// inventory-upsell.ts).
// ═══════════════════════════════════════════════════════════════════════════

const DAY = 86400_000;
const PAGE = 1000;
const PAUSE_MS = 600;
/**
 * Hourly jobs share one server, which can be stopped for memory after about 30
 * seconds. Nobody new is claimed this late, so nobody is left claimed but not
 * emailed; the rest go out next run.
 */
const START_WITHIN_MS = 20_000;

export interface BuyerPurchase {
  email: string | null;
  plan_id: string;
  access_token: string | null;
  customer_name: string | null;
  build_config: unknown;
  purchased_at: string;
  stripe_session_id: string | null;
  included_from: string | null;
}

export interface Buyer {
  email: string;
  accessToken: string;
  customerName: string | null;
  designName: string | null;
  purchasedAt: string;
}

export const norm = (e: unknown) => String(e ?? "").trim().toLowerCase();

/** 27-gallon tote plan buyers not in `skip`. Timed from their first real purchase; named after their newest. */
export function toteBuyers(purchases: BuyerPurchase[], skip: Set<string>): Buyer[] {
  const byEmail = new Map<string, BuyerPurchase[]>();
  for (const p of purchases) {
    const email = norm(p.email);
    if (!email || !p.access_token || p.plan_id !== TOTE_PLAN_ID || skip.has(email)) continue;
    // Plans that came free with something else aren't a purchase
    if (p.included_from || (p.stripe_session_id ?? "").startsWith("included")) continue;
    byEmail.set(email, [...(byEmail.get(email) ?? []), p]);
  }
  return [...byEmail].map(([email, rows]) => {
    rows.sort((a, b) => Date.parse(a.purchased_at) - Date.parse(b.purchased_at));
    const newest = rows[rows.length - 1];
    const design = parseTotePlanDesign(newest.build_config);
    return {
      email,
      accessToken: newest.access_token as string,
      customerName: rows.map((r) => r.customer_name).filter(Boolean).pop() ?? null,
      designName: design ? totePlanName(design) : null,
      purchasedAt: rows[0].purchased_at,
    };
  });
}

/** Every row of a query, a page at a time. Throws on a failed lookup, so nobody is emailed on a guess. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}

export const totePurchases = (db: SupabaseClient) =>
  allRows<BuyerPurchase>((a, b) =>
    db
      .from("public_plan_purchases")
      .select("email, plan_id, access_token, customer_name, build_config, purchased_at, stripe_session_id, included_from")
      .in("plan_id", [TOTE_PLAN_ID, TOTE_PLAN_MINI.id])
      .order("id")
      .range(a, b),
  );

/** Admins and paying Pro installers: DIY plans and Smart Inventory come with their account (checkDIYPlanAccess). */
async function includedWithAccount(db: SupabaseClient): Promise<{ email: string }[]> {
  type Row = { email: string; is_pro: boolean | null; is_admin: boolean | null; stripe_subscription_id: string | null; pro_trial_ends_at: string | null };
  const rows = (flag: "is_pro" | "is_admin") =>
    allRows<Row>((a, b) => db.from("profiles").select("email, is_pro, is_admin, stripe_subscription_id, pro_trial_ends_at").eq(flag, true).order("id").range(a, b));
  const [pro, admin] = await Promise.all([rows("is_pro"), rows("is_admin")]);
  return [...admin, ...pro.filter((p) => p.stripe_subscription_id && !p.pro_trial_ends_at)];
}

/** Unsubscribed, gets it free with their account, already had this campaign, or had any offer in the last MARKETING_GAP_DAYS. */
export async function offLimits(db: SupabaseClient, campaign: string, now = Date.now()): Promise<Set<string>> {
  const since = new Date(now - MARKETING_GAP_DAYS * DAY).toISOString();
  const [optouts, included, had, recent] = await Promise.all([
    allRows<{ email: string }>((a, b) => db.from("customer_marketing_optouts").select("email").order("id").range(a, b)),
    includedWithAccount(db),
    allRows<{ email: string }>((a, b) => db.from("plan_buyer_campaigns").select("email").eq("campaign", campaign).order("email").range(a, b)),
    allRows<{ email: string }>((a, b) =>
      db.from("plan_buyer_campaigns").select("email").like("campaign", `${MARKETING_PREFIX}%`).gte("sent_at", since).order("email").range(a, b),
    ),
  ]);
  return new Set([...optouts, ...included, ...had, ...recent].map((r) => norm(r.email)));
}

export async function openedOnly(buyers: Buyer[]): Promise<Buyer[]> {
  const usage = await plansOpenedBy(buyers);
  return buyers.filter((b) => usage.get(b.email)?.opened);
}

export interface CampaignRun {
  on: boolean;
  eligible: number;
  sent: number;
  errors: string[];
}

/** Email each buyer once. While the campaign is switched off (marketing-campaigns.ts) this only counts them. */
export async function sendCampaign(
  db: SupabaseClient,
  campaign: string,
  buyers: Buyer[],
  send: (b: Buyer, sendId: string, senderName: string) => Promise<SendEmailResult>,
  pause = PAUSE_MS,
): Promise<CampaignRun> {
  const result: CampaignRun = { on: campaignOn(campaign), eligible: buyers.length, sent: 0, errors: [] };
  if (!result.on) return result;
  const senderName = marketingSenderName();
  if (!senderName) throw new Error("MARKETING_SENDER_NAME isn't set, so nothing was sent.");

  const started = Date.now();
  for (const b of buyers) {
    if (Date.now() - started > START_WITHIN_MS) break;
    // Claim first: a second run can't email the same person twice
    const { data: claim, error } = await db.from("plan_buyer_campaigns").insert({ email: b.email, campaign }).select("id").single();
    if (error || !claim) continue;
    const sent = await send(b, claim.id as string, senderName).catch((err: unknown): SendEmailResult => ({ success: false, error: err instanceof Error ? err.message : String(err) }));
    if (sent.success) {
      result.sent++;
      await db.from("plan_buyer_campaigns").update({ message_id: sent.messageId ?? null }).eq("id", claim.id);
    } else {
      // Give the claim back so the next run tries again
      await db.from("plan_buyer_campaigns").delete().eq("id", claim.id);
      result.errors.push(sent.error ?? "send failed");
    }
    if (pause) await new Promise((r) => setTimeout(r, pause));
  }
  return result;
}
