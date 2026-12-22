import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { INTRO_OFFER, introMonthsLeft, subscriptionAllowsLive } from "@/lib/tote-business";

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
      .select("name, slug, contact_email, stripe_customer_id, max_marketing_status, max_only, max_link_token")
      .eq("id", businessId)
      .maybeSingle();
    const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    const { error } = await getServiceClient()
      .from("tote_businesses")
      .update({
        max_marketing_status: status,
        max_marketing_subscription_id: sub.id,
        ...(interval ? { max_marketing_plan: interval === "year" ? "annual" : "monthly" } : {}),
        ...(!cur?.stripe_customer_id && customer ? { stripe_customer_id: customer } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", businessId);
    if (error) console.error("[ToteBusinessBilling] MAX Marketing sync failed:", businessId, error.message);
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
  const { data: cur } = await getServiceClient().from("tote_businesses").select("billing, billing_changed_at, network_covers_plan").eq("id", businessId).maybeSingle();
  // The parent network pays this location's plan: its own old subscription
  // (cancelled when the parent took it over) no longer decides anything.
  if (cur?.network_covers_plan) return;
  if (subscriptionAllowsLive(status)) {
    // Ending at period end means they've switched to per-booking: the plan
    // runs out what's paid for, and billing stays per-booking.
    if (!sub.cancel_at_period_end) {
      update.billing = "monthly";
      // First plan, or a switch from per-booking: starts the 3-month clock.
      if (cur?.billing !== "monthly" || !cur?.billing_changed_at) update.billing_changed_at = new Date().toISOString();
    }
  } else {
    // Per-booking businesses don't need a plan to stay live.
    if (cur?.billing !== "per_booking") update.status = "draft";
  }
  const { error } = await getServiceClient().from("tote_businesses").update(update).eq("id", businessId);
  if (error) console.error("[ToteBusinessBilling] sync failed:", businessId, error.message);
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
