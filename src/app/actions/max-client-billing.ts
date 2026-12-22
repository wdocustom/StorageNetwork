"use server";

import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { MAX_CLIENT_MONTHLY_CENTS, clientBillingState } from "@/lib/max-clients";
import { clientLink } from "@/lib/server/max-handoffs";

// Billing for MAX Marketing-only clients, from their private page
// (/max/<token>; the link is the key). $179/month through Stripe Checkout.
// The subscription carries metadata.toteBusinessId + addon max_marketing,
// so the Stripe webhook turns them on, off and past-due like any other
// MAX Marketing subscriber (src/lib/server/tote-business-billing.ts).

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const db = () => getServiceClient();

let _stripe: Stripe | null = null;
function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

async function client(token: string) {
  if (!UUID.test(token ?? "")) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, name, contact_email, stripe_customer_id, max_marketing_status, max_comped, max_link_token")
    .eq("max_link_token", token)
    .eq("max_only", true)
    .maybeSingle();
  return data;
}

/** "Start MAX Marketing": Stripe Checkout for $179/month. */
export async function startClientMaxMarketing(token: string): Promise<Result<{ url: string }>> {
  try {
    await enforceActionRateLimit({ action: "max-client-checkout", limit: 10, window: "1 h", identify: "ip" });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
  const c = await client(token);
  if (!c) return { ok: false, error: "This link isn't valid." };
  if (!clientBillingState(c.max_marketing_status as string, c.max_comped as boolean).needsPayment) return { ok: false, error: "MAX Marketing is already on." };
  if (c.max_marketing_status === "past_due") return { ok: false, error: "Your last payment didn't go through. Use Manage billing to update your card." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Reply to any of our emails and we'll help." };
  const page = clientLink(c.max_link_token as string);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(c.stripe_customer_id ? { customer: c.stripe_customer_id as string } : c.contact_email ? { customer_email: c.contact_email as string } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: MAX_CLIENT_MONTHLY_CENTS,
          recurring: { interval: "month" },
          product_data: {
            name: "Storage Network MAX Marketing",
            description: "We find people near you who need moving totes, talk with them, and send you the ones ready to book",
          },
        },
      },
    ],
    allow_promotion_codes: true,
    metadata: { type: "tote_business_subscription", toteBusinessId: c.id as string, addon: "max_marketing", maxOnly: "true" },
    subscription_data: { metadata: { toteBusinessId: c.id as string, addon: "max_marketing", maxOnly: "true" } },
    success_url: `${page}?started=1`,
    cancel_url: page,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout. Please try again." };
  return { ok: true, url: session.url };
}

/** "Manage billing": Stripe's portal (card, invoices, cancel). */
export async function openClientBilling(token: string): Promise<Result<{ url: string }>> {
  const c = await client(token);
  if (!c) return { ok: false, error: "This link isn't valid." };
  if (!c.stripe_customer_id) return { ok: false, error: "No subscription yet." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet." };
  const portal = await stripe.billingPortal.sessions.create({ customer: c.stripe_customer_id as string, return_url: clientLink(c.max_link_token as string) });
  return { ok: true, url: portal.url };
}
