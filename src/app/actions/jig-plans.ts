"use server";

import { confirmedAccountEmail } from "@/lib/server/confirmed-email";
import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { siteConfig } from "@/config/site";
import { ladderJigContent, type LadderJigContent } from "@/lib/ladder-jig-content";
import { LADDER_JIG_PLAN_ID } from "@/lib/ladder-jig";

// ═══════════════════════════════════════════════════════════════════════════
// Jig Plans — $9 Digital Download for Ladder Building Jig
//
// Purchase flow:
//   1. Installer clicks "Get the Plans" on /guides
//   2. createJigPlanCheckout() creates a Stripe Checkout Session ($9)
//   3. On success redirect, verifyJigPlanPurchase() confirms payment
//   4. Purchase state persisted in profiles.jig_plan_purchased (durable)
//   Bought on the public plans store first (same email)? That counts too.
//
// Admin/owner bypass: checkJigPlanAccess() returns true for is_admin users
// so the owner can preview plans without purchasing.
//
// No Stripe Connect — all revenue goes to platform.
// ═══════════════════════════════════════════════════════════════════════════

// Made on first use: the Guides page imports this file, and a build has no key
let _stripe: Stripe | null = null;
function getStripe(): Stripe {
  return (_stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { ...stripeConfig(), apiVersion: "2025-12-15.clover" }));
}

const supabase = getServiceClient();

const JIG_PLAN_PRICE_CENTS = 900; // $9.00

/**
 * Check if the current user has access to the jig plans.
 * Returns true if they purchased OR if they are an admin.
 */
export async function checkJigPlanAccess(): Promise<{
  hasAccess: boolean;
  isAdmin: boolean;
}> {
  const user = await getAuthenticatedUser();
  if (!user) return { hasAccess: false, isAdmin: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("jig_plan_purchased, is_admin")
    .eq("id", user.id)
    .single();

  const isAdmin = profile?.is_admin === true;
  const purchased = profile?.jig_plan_purchased === true || (await boughtAsRetail(user));

  return { hasAccess: purchased || isAdmin, isAdmin };
}

/**
 * Bought the same jig plan on the public plans store (/plans/tote-racks/ladder-jig) before
 * becoming an installer? Those purchases live in public_plan_purchases by
 * email. Match on the account's confirmed email, then record it on the
 * profile so the installer side shows it as purchased from now on.
 */
async function boughtAsRetail(user: { id: string }): Promise<boolean> {
  const email = await confirmedAccountEmail(user.id);
  if (!email) return false;
  const { data } = await supabase
    .from("public_plan_purchases")
    .select("id")
    .eq("email", email)
    .eq("plan_id", LADDER_JIG_PLAN_ID)
    .limit(1)
    .maybeSingle();
  if (!data) return false;
  await supabase.from("profiles").update({ jig_plan_purchased: true }).eq("id", user.id);
  return true;
}

export async function createJigPlanCheckout(): Promise<{
  success: boolean;
  url?: string;
  error?: string;
}> {
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, error: "Not authenticated." };

  try {
    const baseUrl = siteConfig.baseUrl;

    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: "Ladder Building Jig — Cut Plans & Build Sheet",
              description:
                "Complete cut plan, materials list, and step-by-step build instructions for the ladder assembly jig.",
            },
            unit_amount: JIG_PLAN_PRICE_CENTS,
          },
          quantity: 1,
        },
      ],
      success_url: `${baseUrl}/dashboard/guides?jig=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/dashboard/guides?view=jig`,
      metadata: {
        type: "jig_plan",
        user_id: user.id,
      },
    });

    if (!session.url) {
      return { success: false, error: "Failed to create checkout session." };
    }

    return { success: true, url: session.url };
  } catch (err) {
    console.error("[JigPlans] Stripe session error:", err);
    return { success: false, error: "Failed to create checkout. Please try again." };
  }
}

/**
 * Verify a Stripe checkout session and persist the purchase in the DB.
 * Called on success redirect from Stripe.
 */
export async function verifyJigPlanPurchase(
  sessionId: string
): Promise<{ success: boolean; verified: boolean }> {
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, verified: false };

  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);

    if (
      session.payment_status === "paid" &&
      session.metadata?.type === "jig_plan" &&
      session.metadata?.user_id === user.id
    ) {
      // Persist purchase in the database (durable, cross-device)
      await supabase
        .from("profiles")
        .update({ jig_plan_purchased: true })
        .eq("id", user.id);

      return { success: true, verified: true };
    }

    return { success: true, verified: false };
  } catch {
    return { success: false, verified: false };
  }
}

/**
 * The jig plans themselves (same content DIY buyers get: one jig for
 * everyone), for an installer who bought them or an admin. Sent only after
 * the access check, so the plans never ship in the page bundle.
 */
export async function getJigPlanContent(): Promise<
  { ok: true; content: LadderJigContent } | { ok: false; error: string }
> {
  const access = await checkJigPlanAccess();
  if (!access.hasAccess) return { ok: false, error: "Purchase the jig plans to open them." };
  return { ok: true, content: ladderJigContent() };
}
