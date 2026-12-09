import "server-only";

import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop designer add-on — Stripe → profiles.
//
// These subscriptions carry metadata.designerInstallerId, never userId, so
// the Pro subscription handlers in the webhook (which key on userId and on
// profiles.stripe_subscription_id) never touch them.
// ═══════════════════════════════════════════════════════════════════════════

type Status = "none" | "trialing" | "active" | "past_due" | "canceled";

export function designerStatus(s: Stripe.Subscription.Status): Status {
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
      return "none";
  }
}

/** Record a designer subscription's state on its installer's profile */
export async function syncDesignerSubscription(sub: Stripe.Subscription): Promise<void> {
  const installerId = sub.metadata?.designerInstallerId;
  if (!installerId) return;
  const db = getServiceClient();
  const { data: cur } = await db.from("profiles").select("designer_subscription_id, designer_subscribed_at").eq("id", installerId).maybeSingle();
  const status = designerStatus(sub.status);
  // An old subscription's late event never overwrites a newer one
  if (cur?.designer_subscription_id && cur.designer_subscription_id !== sub.id && status !== "active" && status !== "trialing") return;
  const update: Record<string, unknown> = {
    designer_subscription_status: status,
    designer_subscription_id: sub.id,
    designer_stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
  };
  if (!cur?.designer_subscribed_at && (status === "active" || status === "trialing")) update.designer_subscribed_at = new Date().toISOString();
  const { error } = await db.from("profiles").update(update).eq("id", installerId);
  if (error) console.error("[DesignerBilling] sync failed:", installerId, error.message);
}
