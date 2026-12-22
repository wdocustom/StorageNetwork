import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// Plan purchase fulfilment — record a paid plan checkout and email the link
//
// One place for a paid plan session to become a purchase row + access email:
//   "diy_plan"     tote plan          "mini_plan"  Mini Tote Rack Plans
//   "ladder_jig"   the ladder jig     "public_plan" any fixed plan in
//                                     PUBLIC_PLANS (the chair, and every
//                                     fixed plan added to the catalog)
// Every DIY plan is a row in public_plan_purchases (plan_id = the plan), so
// a new fixed plan needs no table, no checkout type and no webhook branch.
// Three callers, so a sale is never lost to a closed tab:
//   • the buyer's return to /plans/build, the jig page or /plans/access
//   • the Stripe webhook (checkout.session.completed)
//   • the hourly reconcile job, for anything both of those missed
// Idempotent on stripe_session_id: whoever comes second gets the same row
// and no second email.
// ═══════════════════════════════════════════════════════════════════════════

import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { sendLadderJigAccessEmail, sendPlanAccessEmail, sendTotePlanAccessEmail } from "@/lib/emails/plansTemplates";
import { getPlanById } from "@/lib/plans-config";
import { FULFILLED_PLAN_TYPES } from "@/lib/plan-checkout-types";
import { LADDER_JIG_PLAN_ID } from "@/lib/ladder-jig";
import type { SendEmailResult } from "@/lib/emails/core";
import { sameEmail, whereEmail } from "@/lib/server/plan-buyer";
import { grantDiyInventory } from "@/lib/server/diy-inventory";
import { queueSmartInventoryFollowUp } from "@/lib/server/smart-inventory-follow-up";
import {
  TOTE_PLAN_ID,
  TOTE_PLAN_MINI,
  TOTE_PLAN_MINI_BUNDLE,
  decodeTotePlanDesign,
  isTotePlanTier,
  offerIncludesInventory,
  offerIncludesLadderJig,
  parseTotePlanDesign,
  type TotePlanDesign,
  type TotePlanTier,
} from "@/lib/tote-plans";

export { FULFILLED_PLAN_TYPES } from "@/lib/plan-checkout-types";

export const PLAN_ROW_COLUMNS =
  "access_token, email, tier, build_config, plan_id, customer_name, included_from, purchased_at";

export interface FulfilledRow {
  access_token: string;
  email: string;
  tier: string | null;
  build_config: unknown;
  plan_id: string;
  customer_name: string | null;
  included_from: string | null;
  purchased_at: string;
}

export type FulfilResult =
  | { ok: true; row: FulfilledRow; created: boolean; email: string }
  | { ok: false; error: string };

/** Design recorded on a paid session: compact `design` (current) or `config` JSON (single-unit legacy). */
export function designFromSessionMetadata(metadata: Stripe.Metadata): TotePlanDesign | null {
  if (metadata.design) return decodeTotePlanDesign(metadata.design, metadata.design_name);
  try {
    return parseTotePlanDesign(JSON.parse(metadata.config ?? "null"));
  } catch {
    return null;
  }
}

async function rowBySession(sessionId: string): Promise<FulfilledRow | null> {
  const { data } = await getServiceClient()
    .from("public_plan_purchases")
    .select(PLAN_ROW_COLUMNS)
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  return (data as FulfilledRow | null) ?? null;
}

export async function fulfilPlanSession(session: Stripe.Checkout.Session): Promise<FulfilResult> {
  const type = session.metadata?.type ?? "";
  if (!FULFILLED_PLAN_TYPES.has(type)) return { ok: false, error: "Not a plan purchase." };

  const existing = await rowBySession(session.id);
  if (existing) {
    // A bundle whose mini grant failed the first time: every caller retries it (idempotent)
    await grantBundleIfPaid(session, existing);
    return { ok: true, row: existing, created: false, email: existing.email };
  }

  if (session.payment_status !== "paid") return { ok: false, error: "We couldn't confirm that payment." };
  const email = (session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  const metadata = session.metadata ?? {};

  const isMini = type === "mini_plan";
  const isTote = type === "diy_plan" || isMini;
  const design = isTote ? designFromSessionMetadata(metadata) : null;
  // A fixed plan: the one the checkout was for (/api/plans/checkout)
  const fixed = type === "public_plan" ? getPlanById(metadata.plan_id ?? "") : undefined;
  if (type === "public_plan" && !fixed) {
    console.error("[PlanFulfilment] Paid session for an unknown plan:", session.id, metadata.plan_id);
    return { ok: false, error: "Your payment went through but the order is incomplete. Reply to your receipt and we'll sort it out." };
  }
  // Sessions created before tiers existed carry no tier: they bought the PDF.
  const tier: TotePlanTier = isTotePlanTier(metadata.tier) ? metadata.tier : "pdf";
  if (!email || (isTote && !design)) {
    console.error("[PlanFulfilment] Paid session missing design or email:", session.id);
    return { ok: false, error: "Your payment went through but the order is incomplete. Reply to your receipt and we'll sort it out." };
  }

  // When they paid, not when this ran (the reconcile job can be hours late).
  const purchasedAt = new Date((session.created || Date.now() / 1000) * 1000).toISOString();
  const db = getServiceClient();
  const { data: inserted, error } = await db
    .from("public_plan_purchases")
    .insert(
      isTote
        ? {
            email,
            plan_id: isMini ? TOTE_PLAN_MINI.id : TOTE_PLAN_ID,
            tier,
            build_config: design,
            stripe_session_id: session.id,
            customer_name: session.customer_details?.name?.trim() || null,
            email_sent: false,
            referred_by_promoter_id: metadata.promoter_id || null,
            promoter_referral_code_snapshot: metadata.promoter_referral_code || null,
            // Retention offer or promo code it was bought with (FRIDAY is once per email).
            offer_code: metadata.offer ? metadata.offer.slice(0, 40) : null,
            // Bought through a plan buyer's share link (/plans/friend/<code>)
            ...(metadata.friend_code ? { friend_code: metadata.friend_code.slice(0, 12) } : {}),
            purchased_at: purchasedAt,
          }
        : fixed
          ? {
              email,
              plan_id: fixed.id,
              stripe_session_id: session.id,
              customer_name: session.customer_details?.name?.trim() || null,
              email_sent: false,
              referred_by_promoter_id: metadata.promoter_id || null,
              promoter_referral_code_snapshot: metadata.promoter_referral_code || null,
              purchased_at: purchasedAt,
            }
          : { email, plan_id: LADDER_JIG_PLAN_ID, stripe_session_id: session.id, email_sent: false, purchased_at: purchasedAt },
    )
    .select(PLAN_ROW_COLUMNS)
    .single();

  if (error || !inserted) {
    // Lost a race with another caller for the same session: use its row.
    if ((error as { code?: string } | null)?.code === "23505") {
      const winner = await rowBySession(session.id);
      if (winner) return { ok: true, row: winner, created: false, email: winner.email };
    }
    console.error("[PlanFulfilment] Insert error:", session.id, error);
    return { ok: false, error: "We couldn't record your purchase. Please refresh the page." };
  }

  const row = inserted as FulfilledRow;
  // Last-chance offer: Smart Inventory included free (idempotent per email).
  if (isTote && offerIncludesInventory(metadata.offer)) {
    await grantDiyInventory(email, session.id, 0).catch((err) =>
      console.error("[PlanFulfilment] Smart Inventory grant failed:", session.id, err)
    );
  } else if (isTote && !isMini) {
    // The purchase email doesn't pitch Smart Inventory: a follow-up does, 4–5 days on.
    await queueSmartInventoryFollowUp(email, row.access_token);
  }
  // Awaited: a send left running after the response can be dropped by the
  // serverless runtime, and email_sent must only be true when it went out.
  const sent = await (isTote
    ? sendTotePlanAccessEmail(email, design!, tier, row.access_token, offerIncludesInventory(metadata.offer))
    : fixed
      ? sendPlanAccessEmail(email, fixed, row.access_token)
      : sendLadderJigAccessEmail(email, row.access_token)
  ).catch((err) => {
    console.error("[PlanFulfilment] Email error:", err);
    return null;
  });
  if (sent?.success) {
    await db.from("public_plan_purchases").update({ email_sent: true }).eq("access_token", row.access_token);
  } else if (sent) {
    console.error("[PlanFulfilment] Email not sent:", sent.error);
  }
  // Bundle: the Mini Tote Rack Plans were bought with it ($3 off)
  await grantBundleIfPaid(session, row);
  // Come-back offer: the Ladder Building Jig plans come with it.
  if (isTote && offerIncludesLadderJig(metadata.offer)) {
    await grantIncludedLadderJig(email, row.access_token).catch((err) =>
      console.error("[PlanFulfilment] Ladder jig grant failed:", session.id, err)
    );
  }
  console.log(`[PlanFulfilment] Recorded ${type} ${session.id}`);
  return { ok: true, row, created: true, email };
}

/**
 * Free Ladder Building Jig plans with a come-back offer purchase: a jig row
 * for the buyer's email (unless they already own the jig), marked as
 * included with the tote purchase (included_from = its access token) so it
 * never counts as a sale or a giveaway entry, and its own access email.
 * Idempotent per tote purchase.
 */
export async function grantIncludedLadderJig(
  email: string,
  toteAccessToken: string,
  send: (email: string, accessToken: string) => Promise<SendEmailResult> = sendLadderJigAccessEmail,
): Promise<"granted" | "owned"> {
  const db = getServiceClient();
  if (await ownsLadderJig(email)) return "owned";

  const { data, error } = await db
    .from("public_plan_purchases")
    .insert({
      email,
      plan_id: LADDER_JIG_PLAN_ID,
      stripe_session_id: `included_jig_${toteAccessToken}`,
      included_from: toteAccessToken,
      email_sent: false,
      purchased_at: new Date().toISOString(),
    })
    .select("access_token")
    .single();
  const token = (data as { access_token: string } | null)?.access_token;
  if (!token) {
    if ((error as { code?: string } | null)?.code === "23505") return "owned"; // another caller granted it
    throw new Error(error?.message ?? "insert failed");
  }
  const sent = await send(email, token).catch(() => null);
  if (sent?.success) await db.from("public_plan_purchases").update({ email_sent: true }).eq("access_token", token);
  return "granted";
}

/** Has this email got the Ladder Building Jig plans (bought, or free with something)? */
/** The mini's purchase row for a bundle: one per paid session, so retries never add a second. */
export const bundleMiniSessionId = (stripeSessionId: string) => `bundle_mini_${stripeSessionId}`;

async function grantBundleIfPaid(session: Stripe.Checkout.Session, toteRow: FulfilledRow): Promise<void> {
  if (session.metadata?.type !== "diy_plan" || session.metadata?.bundle_mini !== "1") return;
  const done = await grantBundledMini(session, toteRow).catch((err) => {
    console.error("[PlanFulfilment] Bundle mini grant failed:", session.id, err);
    return null;
  });
  // Already owned the mini: they paid for it twice. Flag it for a refund of the mini line.
  if (done === "owned") console.warn(JSON.stringify({ tag: "PlanFulfilment", bundleOwnedMini: true, session: session.id, email: toteRow.email.replace(/(.).*@/, "$1***@") }));
}

/**
 * Bundle: the Mini Tote Rack Plans paid for in the same checkout as the
 * 27-gallon plans. Its own purchase row (a paid product: reviews, check-ins
 * and the library treat it like any mini purchase; offer_code "bundle" marks
 * it), starting on a 4x4 mini, and its own access email. Idempotent per
 * session; a buyer who already owns the mini gets nothing new.
 */
export async function grantBundledMini(
  session: Stripe.Checkout.Session,
  toteRow: FulfilledRow,
  send: typeof sendTotePlanAccessEmail = sendTotePlanAccessEmail,
): Promise<"granted" | "owned" | "exists"> {
  const db = getServiceClient();
  const sessionId = bundleMiniSessionId(session.id);
  const { data: already } = await db.from("public_plan_purchases").select("access_token").eq("stripe_session_id", sessionId).maybeSingle();
  if (already) return "exists";
  if (await ownsMini(toteRow.email)) return "owned";
  const design = decodeTotePlanDesign(TOTE_PLAN_MINI_BUNDLE.starterDesign);
  if (!design) throw new Error("bundle starter design didn't decode");
  const tier: TotePlanTier = isTotePlanTier(toteRow.tier) ? toteRow.tier : "interactive";
  const { data, error } = await db
    .from("public_plan_purchases")
    .insert({
      email: toteRow.email,
      plan_id: TOTE_PLAN_MINI.id,
      tier,
      build_config: design,
      stripe_session_id: sessionId,
      customer_name: toteRow.customer_name,
      email_sent: false,
      offer_code: "bundle",
      referred_by_promoter_id: session.metadata?.promoter_id || null,
      promoter_referral_code_snapshot: session.metadata?.promoter_referral_code || null,
      purchased_at: toteRow.purchased_at,
    })
    .select("access_token")
    .single();
  const token = (data as { access_token: string } | null)?.access_token;
  if (!token) {
    if ((error as { code?: string } | null)?.code === "23505") return "exists"; // another caller granted it
    throw new Error(error?.message ?? "insert failed");
  }
  const sent = await send(toteRow.email, design, tier, token).catch(() => null);
  if (sent?.success) await db.from("public_plan_purchases").update({ email_sent: true }).eq("access_token", token);
  return "granted";
}

/** Owns the Mini Tote Rack Plans already (bought, bundled or included). */
export async function ownsMini(email: string): Promise<boolean> {
  const q = getServiceClient().from("public_plan_purchases").select("email").eq("plan_id", TOTE_PLAN_MINI.id);
  const { data } = await whereEmail(q, "email", email).limit(20);
  return ((data ?? []) as { email: string }[]).some((r) => sameEmail(r.email, email));
}

export async function ownsLadderJig(email: string): Promise<boolean> {
  const q = getServiceClient().from("public_plan_purchases").select("email").eq("plan_id", LADDER_JIG_PLAN_ID);
  const { data } = await whereEmail(q, "email", email).limit(20);
  return ((data ?? []) as { email: string }[]).some((r) => sameEmail(r.email, email));
}

/** The buyer is back from checkout with the session id: trust this device for a fresh purchase. */
export function isFreshPurchase(row: Pick<FulfilledRow, "purchased_at">, withinMs = 2 * 60 * 60 * 1000): boolean {
  return Date.now() - new Date(row.purchased_at).getTime() < withinMs;
}
