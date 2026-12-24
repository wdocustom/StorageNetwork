import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { MAX_CLIENT_INTRO, MAX_CLIENT_MONTHLY_CENTS, maxClientIntroEligible } from "@/lib/max-clients";
import { clientLink } from "@/lib/server/max-handoffs";

// Stripe Checkout for an outside MAX Marketing client: $179/month. The
// subscription carries metadata.toteBusinessId + addon max_marketing, so the
// Stripe webhook switches the client on, past due or off
// (src/lib/server/tote-business-billing.ts) and sends the welcome email.

let _stripe: Stripe | null = null;
export function maxClientStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

export async function maxClientCheckoutUrl(
  c: { id: string; contact_email: string | null; stripe_customer_id: string | null; max_link_token: string; max_marketing_status?: string | null },
  cancelUrl?: string
): Promise<string | null> {
  const stripe = maxClientStripe();
  if (!stripe) return null;
  const page = clientLink(c.max_link_token);
  // A first subscription: half off the first 3 months (Checkout takes a
  // coupon or promotion codes, not both)
  const coupon = maxClientIntroEligible(c.max_marketing_status)
    ? await stripe.coupons.create({
        percent_off: MAX_CLIENT_INTRO.percentOff,
        duration: "repeating",
        duration_in_months: MAX_CLIENT_INTRO.months,
        max_redemptions: 1,
        name: `Leads Only: ${MAX_CLIENT_INTRO.percentOff}% off ${MAX_CLIENT_INTRO.months} months`,
      })
    : null;
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(c.stripe_customer_id ? { customer: c.stripe_customer_id } : c.contact_email ? { customer_email: c.contact_email } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: MAX_CLIENT_MONTHLY_CENTS,
          recurring: { interval: "month" },
          product_data: {
            name: "Storage Network Leads Only",
            description: "We find people near you who need moving totes, talk with them, and send you the ones ready to book. No booking site or dashboard.",
          },
        },
      },
    ],
    ...(coupon ? { discounts: [{ coupon: coupon.id }] } : { allow_promotion_codes: true }),
    metadata: { type: "tote_business_subscription", toteBusinessId: c.id, addon: "max_marketing", maxOnly: "true" },
    subscription_data: { metadata: { toteBusinessId: c.id, addon: "max_marketing", maxOnly: "true" } },
    success_url: `${page}?started=1`,
    cancel_url: cancelUrl ?? page,
  });
  return session.url ?? null;
}
