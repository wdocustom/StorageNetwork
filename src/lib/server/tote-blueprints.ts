// Owning the Business Blueprint: free for tote rental businesses (for a
// limited time), or bought on its own through Stripe Checkout. Purchases are
// recorded from the return page and from the webhook; whichever lands first
// wins and the other is a no-op.

import Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { stripeConfig } from "@/lib/stripe/http";
import { BLUEPRINT_PRICE_CENTS } from "@/lib/tote-blueprint";

export const BLUEPRINT_CHECKOUT_TYPE = "tote_blueprint";

export function blueprintStripe(): Stripe {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, { ...stripeConfig(), apiVersion: "2025-12-15.clover" });
}

/** Give a person the Blueprint. Keeps the business row's flag in step for the dashboard. */
export async function grantBlueprint(
  userId: string,
  how: { source: "free" } | { source: "purchase"; amountCents: number; sessionId: string }
): Promise<boolean> {
  const db = getServiceClient();
  const { error } = await db.from("tote_blueprints").upsert(
    {
      user_id: userId,
      source: how.source,
      amount_cents: how.source === "purchase" ? how.amountCents : 0,
      stripe_session_id: how.source === "purchase" ? how.sessionId : null,
    },
    { onConflict: "user_id", ignoreDuplicates: true }
  );
  if (error) {
    console.error("[Blueprint] grant failed:", error.message);
    return false;
  }
  await db
    .from("tote_businesses")
    .update({ blueprint_claimed_at: new Date().toISOString() })
    .eq("owner_id", userId)
    .is("blueprint_claimed_at", null);
  return true;
}

/**
 * Record a paid Blueprint checkout. With `forUser`, only that person's
 * session counts (the return page); the webhook passes none.
 */
export async function fulfilBlueprintCheckout(sessionId: string, forUser?: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const session = await blueprintStripe().checkout.sessions.retrieve(sessionId);
  const userId = session.metadata?.user_id;
  if (session.metadata?.type !== BLUEPRINT_CHECKOUT_TYPE || !userId) return false;
  if (forUser && forUser !== userId) return false;
  if (session.payment_status !== "paid") return false;
  return grantBlueprint(userId, { source: "purchase", amountCents: session.amount_total ?? BLUEPRINT_PRICE_CENTS, sessionId: session.id });
}
