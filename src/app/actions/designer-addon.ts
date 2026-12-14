"use server";

import Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { designerStanding } from "@/lib/server/designer-access";
import { stripeConfig } from "@/lib/stripe/http";
import { DESIGNER_ADDON } from "@/lib/structures/designer-offer";

// ═══════════════════════════════════════════════════════════════════════════
// The shed and coop designer add-on: $79/month, 50% off the first three
// months of an installer's first subscription. Checkout and billing run in
// Stripe; the webhook records the result (lib/server/designer-billing).
// ═══════════════════════════════════════════════════════════════════════════

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

let _stripe: Stripe | null = null;
function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

export async function startDesignerAddon(): Promise<Result<{ url: string }>> {
  const me = await designerStanding();
  if (!me) return { ok: false, error: "Sign in to your installer account first." };
  if (me.access) return { ok: false, error: "The designer is already on for your account." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };

  // The add-on is for members of the Storage Network installer network
  // (or shed and coop builders, who joined from /pro/join)
  const { data: p } = await getServiceClient().from("profiles").select("email, slug, service_zip, is_suspended, structure_only").eq("id", me.userId).maybeSingle();
  const builder = p?.structure_only === true && !p?.slug?.trim() && !p?.service_zip?.trim();
  if (!builder && !p?.slug?.trim() && !p?.service_zip?.trim()) return { ok: false, error: "The designer is for Storage Network installers. Join the installer network first, then add the designer." };
  if (p?.is_suspended === true) return { ok: false, error: "Your installer account is paused. Contact Storage Network support to reopen it, then add the designer." };

  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const coupon = me.introEligible
    ? await stripe.coupons.create({
        percent_off: DESIGNER_ADDON.intro.percentOff,
        duration: "repeating",
        duration_in_months: DESIGNER_ADDON.intro.months,
        max_redemptions: 1,
        name: `Designer intro: ${DESIGNER_ADDON.intro.percentOff}% off ${DESIGNER_ADDON.intro.months} months`,
      })
    : null;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(coupon ? { discounts: [{ coupon: coupon.id }] } : {}),
    ...(me.customerId ? { customer: me.customerId } : { customer_email: (p?.email as string | null) ?? undefined }),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: DESIGNER_ADDON.priceCents,
          recurring: { interval: "month" },
          product_data: {
            name: "Storage Network: Shed and coop designer",
            description: "Add-on for Storage Network installers: design sheds and coops in 3D, save projects, and send customers a link to book with your deposit",
          },
        },
      },
    ],
    metadata: { type: "designer_subscription", designerInstallerId: me.userId },
    subscription_data: { metadata: { designerInstallerId: me.userId } },
    // A builder's dashboard is the designer's home: back to it
    success_url: builder ? `${base}/dashboard?billing=success` : `${base}/dashboard/designer?billing=success`,
    cancel_url: builder ? `${base}/dashboard` : `${base}/dashboard/designer`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout. Try again." };
  return { ok: true, url: session.url };
}

/** Stripe's billing page for the add-on: card, invoices, cancel */
export async function designerBillingPortal(): Promise<Result<{ url: string }>> {
  const me = await designerStanding();
  if (!me?.customerId) return { ok: false, error: "No designer subscription found on this account." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const portal = await stripe.billingPortal.sessions.create({ customer: me.customerId, return_url: `${getAppUrl()}/dashboard/designer` });
  return { ok: true, url: portal.url };
}
