"use server";

import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { getPlanById } from "@/lib/plans-config";
import { fulfilPlanSession, isFreshPurchase } from "@/lib/server/plan-fulfilment";
import { checkPlanDevice } from "@/lib/server/plan-device";

let _stripe: Stripe | null = null;
function getStripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, stripeConfig());
  return _stripe;
}

export async function verifyAndCreatePlanAccess(
  sessionId: string,
  planId: string,
): Promise<{ success: boolean; token?: string; email?: string; error?: string }> {
  if (!getPlanById(planId)) return { success: false, error: "Plan not found." };

  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    if (session.metadata?.type !== "public_plan" || session.metadata?.plan_id !== planId) {
      return { success: false, error: "Payment not confirmed." };
    }
    // The webhook usually records it first; either way the row is made once
    // and the email sent once (plan-fulfilment).
    const done = await fulfilPlanSession(session);
    if (!done.ok) return { success: false, error: done.error };

    // Back from paying shortly after: this is the buyer's device. Later, the
    // session id is just a forwarded link, so it goes through the code check.
    if (isFreshPurchase(done.row)) {
      await checkPlanDevice(done.email, { trusted: true });
    } else {
      const device = await checkPlanDevice(done.email);
      if (!device.ok) return { success: false, error: "Open your plans from the link in your purchase email." };
    }
    return { success: true, token: done.row.access_token, email: done.email };
  } catch (err) {
    console.error("[PublicPlans] Verify error:", err);
    return { success: false, error: "Verification failed." };
  }
}

/**
 * Which plan a link is for, and whether this device may open it — `verify`
 * means the buyer must confirm with an emailed code (@/lib/server/plan-device).
 */
export async function validatePlanToken(
  token: string,
): Promise<{ valid: boolean; planId?: string; verify?: { token: string; emailHint: string } }> {
  try {
    const supabase = getServiceClient();
    const { data } = await supabase
      .from("public_plan_purchases")
      .select("plan_id, email")
      .eq("access_token", token)
      .single();

    if (!data) return { valid: false };
    const device = await checkPlanDevice(data.email as string);
    if (!device.ok) return { valid: true, planId: data.plan_id, verify: { token, emailHint: device.emailHint } };
    return { valid: true, planId: data.plan_id };
  } catch {
    return { valid: false };
  }
}
