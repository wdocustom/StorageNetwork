import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { subscriptionAllowsLive } from "@/lib/tote-business";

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
  const update: Record<string, unknown> = {
    subscription_status: status,
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    updated_at: new Date().toISOString(),
  };
  if (subscriptionAllowsLive(status)) {
    update.billing = "monthly";
  } else {
    // Per-booking businesses don't need a plan to stay live.
    const { data: cur } = await getServiceClient().from("tote_businesses").select("billing").eq("id", businessId).maybeSingle();
    if (cur?.billing !== "per_booking") update.status = "draft";
  }
  const { error } = await getServiceClient().from("tote_businesses").update(update).eq("id", businessId);
  if (error) console.error("[ToteBusinessBilling] sync failed:", businessId, error.message);
}
