import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPlanReviewRequestEmail, type PlanReviewRequestData } from "@/lib/emails/planReviewTemplates";
import { marketingUnsubscribeUrl } from "@/lib/emails/marketingLayout";
import { LADDER_JIG_PLAN_ID } from "@/lib/ladder-jig";
import { TOTE_PLAN_ID, TOTE_PLAN_MINI, parseTotePlanDesign, totePlanName } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// "Review your plans, get the Ladder Building Jig plans free": one email to
// everyone who bought plans before the campaign, built or not, who hasn't
// reviewed and doesn't own the jig. The review itself grants the jig and
// emails its link (submitPlanReview). Buyers after the cutoff get the same
// offer in their regular 7-day review email instead.
// One email per person (plan_buyer_campaigns); opted-out emails are skipped.
// Run hourly by /api/cron/review-for-jig: the first run sends, later runs
// only retry failed sends.
// ═══════════════════════════════════════════════════════════════════════════

export const REVIEW_JIG_CAMPAIGN = "review_for_jig_2026_12";
/** Bought before this: in the one-time email. */
export const REVIEW_JIG_BOUGHT_BEFORE = "2026-12-17T00:00:00Z";

export interface ReviewJigPurchase {
  email: string;
  plan_id: string;
  access_token: string;
  customer_name: string | null;
  build_config: unknown;
  purchased_at: string;
  stripe_session_id: string | null;
  included_from: string | null;
  review_request_sent_at?: string | null;
  review_reminder_sent_at?: string | null;
}

/** Asked to review in the last 10 days with the reminder still to come: the reminder carries the offer. */
const REMINDER_PENDING_DAYS = 10;

export interface ReviewJigRecipient {
  email: string;
  data: Omit<PlanReviewRequestData, "unsubscribeUrl">;
}

/**
 * Who gets the email: tote rack buyers (27-gal or Mini, a real purchase, not
 * plans that came free with something) before the cutoff, newest purchase
 * per email, minus anyone in `skip` (lower-case emails) and anyone whose
 * regular review reminder is still to come (it carries the same offer).
 */
export function pickReviewJigRecipients(purchases: ReviewJigPurchase[], skip: Set<string>, before = REVIEW_JIG_BOUGHT_BEFORE, now = Date.now()): ReviewJigRecipient[] {
  const cutoff = new Date(before).getTime();
  const reminderDue = new Set(
    purchases
      .filter((p) => p.review_request_sent_at && !p.review_reminder_sent_at && new Date(p.review_request_sent_at).getTime() > now - REMINDER_PENDING_DAYS * 86400_000)
      .map((p) => String(p.email ?? "").trim().toLowerCase()),
  );
  const out = new Map<string, ReviewJigPurchase>();
  for (const p of purchases) {
    const email = String(p.email ?? "").trim().toLowerCase();
    if (!email || !p.access_token || skip.has(email) || reminderDue.has(email)) continue;
    if (p.plan_id !== TOTE_PLAN_ID && p.plan_id !== TOTE_PLAN_MINI.id) continue;
    if (p.included_from || (p.stripe_session_id ?? "").startsWith("included")) continue;
    if (!(new Date(p.purchased_at).getTime() < cutoff)) continue;
    const seen = out.get(email);
    if (!seen || p.purchased_at > seen.purchased_at) out.set(email, p);
  }
  return [...out.entries()].map(([email, p]) => {
    const design = parseTotePlanDesign(p.build_config);
    return {
      email,
      data: {
        accessToken: p.access_token,
        designName: design ? totePlanName(design) : p.plan_id === TOTE_PLAN_MINI.id ? "mini tote rack" : "tote rack",
        customerName: p.customer_name,
        jigOffer: true,
        campaign: true,
      },
    };
  });
}

/** Everyone to leave out: owns the jig, already reviewed, already emailed, opted out. */
async function skipList(db: SupabaseClient): Promise<Set<string>> {
  const [jig, reviewed, already, optouts] = await Promise.all([
    db.from("public_plan_purchases").select("email").eq("plan_id", LADDER_JIG_PLAN_ID).limit(20000),
    db.from("plan_reviews").select("email").limit(20000),
    db.from("plan_buyer_campaigns").select("email").eq("campaign", REVIEW_JIG_CAMPAIGN).limit(20000),
    db.from("customer_marketing_optouts").select("email").limit(50000),
  ]);
  // Never guess: a failed lookup sends nothing this run
  for (const r of [jig, reviewed, already, optouts]) if (r.error) throw new Error(r.error.message);
  return new Set([jig, reviewed, already, optouts].flatMap((r) => (r.data ?? []).map((x) => String(x.email).trim().toLowerCase())));
}

export async function reviewJigRecipients(db: SupabaseClient): Promise<ReviewJigRecipient[]> {
  const [skip, purchases] = await Promise.all([
    skipList(db),
    db
      .from("public_plan_purchases")
      .select("email, plan_id, access_token, customer_name, build_config, purchased_at, stripe_session_id, included_from, review_request_sent_at, review_reminder_sent_at")
      .in("plan_id", [TOTE_PLAN_ID, TOTE_PLAN_MINI.id])
      .lt("purchased_at", REVIEW_JIG_BOUGHT_BEFORE)
      .limit(20000),
  ]);
  if (purchases.error) throw new Error(purchases.error.message);
  return pickReviewJigRecipients((purchases.data ?? []) as ReviewJigPurchase[], skip);
}

export interface ReviewJigResult {
  eligible: number;
  sent: number;
  errors: string[];
}

export async function processReviewForJig(
  db: SupabaseClient,
  send: typeof sendPlanReviewRequestEmail = sendPlanReviewRequestEmail,
  pause = 600,
): Promise<ReviewJigResult> {
  const recipients = await reviewJigRecipients(db);
  const result: ReviewJigResult = { eligible: recipients.length, sent: 0, errors: [] };
  for (const r of recipients) {
    // Claim first: a concurrent run can't email the same person twice.
    const sendId = crypto.randomUUID();
    const { error: claimError } = await db.from("plan_buyer_campaigns").insert({ id: sendId, email: r.email, campaign: REVIEW_JIG_CAMPAIGN });
    if (claimError) continue;
    const sent = await send(r.email, { ...r.data, unsubscribeUrl: marketingUnsubscribeUrl(sendId) }).catch((err) => ({ success: false, error: err instanceof Error ? err.message : String(err) }));
    if (sent.success) result.sent++;
    else {
      // Release the claim so the next run retries.
      await db.from("plan_buyer_campaigns").delete().eq("email", r.email).eq("campaign", REVIEW_JIG_CAMPAIGN);
      result.errors.push(`${r.email}: ${sent.error ?? "send failed"}`);
    }
    if (pause) await new Promise((res) => setTimeout(res, pause)); // stay under the email rate limit
  }
  console.log("[ReviewForJig]", { eligible: result.eligible, sent: result.sent, errors: result.errors.length });
  return result;
}
