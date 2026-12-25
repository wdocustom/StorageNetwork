import Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { recordBusinessStep } from "@/lib/server/rentals-funnel";
import { stripeConfig } from "@/lib/stripe/http";
import { INTRO_OFFER, introMonthsLeft, maxIncludesPlan, subscriptionAllowsLive } from "@/lib/tote-business";

let _stripe: Stripe | null = null;
function billingStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental business subscriptions — Stripe → tote_businesses.
// These subscriptions carry metadata.toteBusinessId (never userId), so the
// Pro-subscription webhook handlers, which key on userId, never touch them.
// ═══════════════════════════════════════════════════════════════════════════

type OurStatus = "none" | "trialing" | "active" | "past_due" | "canceled";

export function mapSubscriptionStatus(s: Stripe.Subscription.Status): OurStatus {
  switch (s) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      // incomplete, paused: not paid for yet
      return "none";
  }
}

/** Record a subscription's state on its business; a lapsed one takes the storefront offline. */
export async function syncToteBusinessSubscription(sub: Stripe.Subscription): Promise<void> {
  const businessId = sub.metadata?.toteBusinessId;
  if (!businessId) return;
  const status = mapSubscriptionStatus(sub.status);
  // The tote manager add-on is its own subscription; it never touches the plan.
  if (sub.metadata?.addon === "totes") {
    const { error } = await getServiceClient()
      .from("tote_businesses")
      .update({ totes_addon_status: status, totes_subscription_id: sub.id, updated_at: new Date().toISOString() })
      .eq("id", businessId);
    if (error) console.error("[ToteBusinessBilling] add-on sync failed:", businessId, error.message);
    return;
  }
  // MAX Marketing: its own subscription too.
  if (sub.metadata?.addon === "max_marketing") {
    const interval = sub.items?.data?.[0]?.price?.recurring?.interval;
    const { data: cur } = await getServiceClient()
      .from("tote_businesses")
      .select(
        "name, slug, contact_email, stripe_customer_id, max_marketing_status, max_only, prefilled, max_link_token, network_covers_plan, subscription_status, stripe_subscription_id, billing, payments_enabled, status"
      )
      .eq("id", businessId)
      .maybeSingle();
    const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    const { error } = await getServiceClient()
      .from("tote_businesses")
      .update({
        max_marketing_status: status,
        max_marketing_subscription_id: sub.id,
        // Half-off months agreed with them are on the subscription now
        ...(subscriptionAllowsLive(status) && cur && !cur.max_only ? { max_intro_months: null } : {}),
        ...(interval ? { max_marketing_plan: interval === "year" ? "annual" : "monthly" } : {}),
        ...(!cur?.stripe_customer_id && customer ? { stripe_customer_id: customer } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", businessId);
    if (error) console.error("[ToteBusinessBilling] MAX Marketing sync failed:", businessId, error.message);
    // MAX with Marketing includes the plan: it takes the plan over, or hands it back.
    if (!error && cur) await maxPlanHandover(businessId, sub.id, cur, status);
    if (!error && subscriptionAllowsLive(status) && !cur?.max_only) {
      await recordBusinessStep(businessId, "plan_started", { detail: "max" });
      await recordBusinessStep(businessId, "max_started", { detail: interval === "year" ? "annual" : "monthly" });
    }
    // An outside client who came from a lead pack: the pack is theirs now
    const packToken = cur?.max_only ? (cur.prefilled as { packToken?: string } | null)?.packToken : null;
    if (!error && packToken && subscriptionAllowsLive(status)) {
      await getServiceClient().from("tote_lead_packs").update({ business_id: businessId }).eq("token", packToken).is("business_id", null);
    }
    // Newly on (paid, or starting the free first month): tell the team to get their campaigns going.
    const live = (s: unknown) => s === "active" || s === "trialing";
    if (!error && cur && live(status) && !live(cur.max_marketing_status)) {
      const { emailMaxMarketingUnlock } = await import("@/lib/server/tote-business-emails");
      await emailMaxMarketingUnlock(cur, interval === "year" ? "annual" : "monthly", status === "trialing").catch((e) =>
        console.error("[ToteBusinessBilling] MAX Marketing email failed:", e)
      );
    }
    return;
  }
  const update: Record<string, unknown> = {
    subscription_status: status,
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    updated_at: new Date().toISOString(),
  };
  const { data: cur } = await getServiceClient()
    .from("tote_businesses")
    .select("billing, billing_changed_at, network_covers_plan, max_marketing_status, max_only")
    .eq("id", businessId)
    .maybeSingle();
  // The parent network pays this location's plan, or MAX with Marketing
  // includes it: its own old subscription (cancelled when the plan moved)
  // no longer decides anything.
  if (cur?.network_covers_plan || (cur && maxIncludesPlan(cur))) return;
  if (subscriptionAllowsLive(status)) {
    update.billing = "monthly";
    if (cur?.billing !== "monthly" || !cur?.billing_changed_at) update.billing_changed_at = new Date().toISOString();
  } else {
    // Every business is on a flat plan: no plan, no bookings
    update.status = "draft";
  }
  const { error } = await getServiceClient().from("tote_businesses").update(update).eq("id", businessId);
  if (error) console.error("[ToteBusinessBilling] sync failed:", businessId, error.message);
  else if (subscriptionAllowsLive(status)) await recordBusinessStep(businessId, "plan_started");
}

type MaxCur = {
  max_marketing_status?: string | null;
  max_only?: boolean | null;
  network_covers_plan?: boolean | null;
  subscription_status?: string | null;
  stripe_subscription_id?: string | null;
  billing?: string | null;
  payments_enabled?: boolean | null;
  status?: string | null;
};

/**
 * MAX with Marketing ($249) includes the Storage Network plan.
 *   Turning on: the plan's status follows MAX (so the site stays live and
 *   no separate plan is charged) and the business's own monthly plan is
 *   cancelled now, prorated, so the unused part is credited to the
 *   customer and comes off its MAX invoices.
 *   While on: the plan's status keeps following MAX (past due included).
 *   Lapsing: the plan is handed back as when a network stops covering a
 *   location: offline until it
 *   picks a plan.
 * Outside MAX-only clients and network locations keep their own billing.
 */
export async function maxPlanHandover(businessId: string, maxSubId: string, cur: MaxCur, status: string, stripe: Stripe | null = billingStripe()): Promise<void> {
  if (cur.max_only || cur.network_covers_plan) return;
  const was = maxIncludesPlan(cur);
  const now = new Date().toISOString();
  if (subscriptionAllowsLive(status)) {
    const update: Record<string, unknown> = { subscription_status: status, billing: "monthly", updated_at: now };
    if (cur.billing !== "monthly") update.billing_changed_at = now;
    // Only when it first takes over: cancel the old plan (it's not this MAX subscription)
    const own = cur.stripe_subscription_id;
    if (!was && own && own !== maxSubId && subscriptionAllowsLive(cur.subscription_status ?? "none")) {
      if (stripe) {
        try {
          await stripe.subscriptions.cancel(own, { prorate: true, invoice_now: true });
        } catch (err) {
          // Already gone is fine; anything else, the team needs to cancel it by hand
          console.error(JSON.stringify({ tag: "ToteBusinessBilling", maxPlanCancelFailed: true, businessId, subscription: own, error: String((err as Error)?.message ?? err) }));
        }
      } else {
        console.error(JSON.stringify({ tag: "ToteBusinessBilling", maxPlanCancelFailed: true, businessId, subscription: own, error: "no Stripe key" }));
      }
    }
    const { error } = await getServiceClient().from("tote_businesses").update(update).eq("id", businessId);
    if (error) console.error("[ToteBusinessBilling] MAX plan takeover failed:", businessId, error.message);
    return;
  }
  if (!was) return;
  // MAX ended: hand the plan back
  const update: Record<string, unknown> = { subscription_status: "canceled", updated_at: now };
  if (cur.status === "live") update.status = "draft";
  const { error } = await getServiceClient().from("tote_businesses").update(update).eq("id", businessId);
  if (error) console.error("[ToteBusinessBilling] MAX plan hand-back failed:", businessId, error.message);
}

/**
 * The intro offer as a Stripe coupon for a new subscription: 50% off for the
 * months of the offer that are left. Null once the offer's over.
 */
export async function introCoupon(stripe: Stripe, introEndsAt: string | null | undefined): Promise<string | null> {
  const months = introMonthsLeft(introEndsAt);
  if (!months) return null;
  const coupon = await stripe.coupons.create({
    percent_off: INTRO_OFFER.percentOff,
    duration: "repeating",
    duration_in_months: months,
    max_redemptions: 1,
    name: `Intro offer: ${INTRO_OFFER.percentOff}% off`,
  });
  return coupon.id;
}
