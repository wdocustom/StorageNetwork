// Booking pay-down: a share of each card booking pays toward the operator's
// main plan (Core, or MAX with Marketing, which includes it).
//
//   At checkout: the share rides on the card payment as the application fee,
//     capped at what's left of the plan's next charge this billing period.
//   Once paid: the share is credited to the operator's Storage Network
//     billing account (a negative Stripe customer balance), so Stripe takes
//     it off their next invoice.
//   Refunded: the share goes back to the operator with the refund, so the
//     credit is taken back too.
//
// Only the main plan counts: add-ons are always charged to the card. No
// share is taken for a plan a network pays, a comped plan, or no plan.

import "server-only";
import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { maxIncludesPlan, paydownShareCents, subscriptionAllowsLive } from "@/lib/tote-business";
import { bookingStripe } from "@/lib/server/tote-booking-payments";

export const PAYDOWN_COLUMNS =
  "id, paydown_percent, stripe_customer_id, stripe_subscription_id, subscription_status, network_covers_plan, max_marketing_status, max_marketing_subscription_id, max_only, max_comped";

export type PaydownBiz = {
  id: string;
  paydown_percent?: number | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  subscription_status?: string | null;
  network_covers_plan?: boolean | null;
  max_marketing_status?: string | null;
  max_marketing_subscription_id?: string | null;
  max_only?: boolean | null;
  max_comped?: boolean | null;
};

/** How long an open payment page holds its share against the cap. */
const RESERVE_MINUTES = 90;

/** The subscription the operator's bookings pay down, if any. */
export function mainPlanSubscription(b: PaydownBiz): string | null {
  if (!b.stripe_customer_id || b.network_covers_plan) return null;
  if (maxIncludesPlan(b)) return b.max_comped ? null : (b.max_marketing_subscription_id ?? null);
  if (b.max_only) return null;
  return subscriptionAllowsLive(b.subscription_status ?? "none") ? (b.stripe_subscription_id ?? null) : null;
}

export type PaydownStatus = {
  /** The plan's next charge, before credits */
  nextChargeCents: number;
  /** Shares credited (or held by an open payment page) this billing period */
  coveredCents: number;
  periodStart: string;
  periodEnd: string;
};

/** This billing period's pay-down: the plan's next charge, and how much bookings have covered. */
export async function paydownStatus(b: PaydownBiz, stripe: Stripe | null = bookingStripe()): Promise<PaydownStatus | null> {
  const subId = mainPlanSubscription(b);
  if (!subId || !stripe) return null;
  const sub = await stripe.subscriptions.retrieve(subId);
  if (!subscriptionAllowsLive(sub.status) || sub.cancel_at_period_end) return null;
  const item = sub.items.data[0];
  if (!item) return null;
  // The next invoice as Stripe will bill it (coupons included), before any balance
  const preview = await stripe.invoices.createPreview({ customer: b.stripe_customer_id!, subscription: subId });
  const nextChargeCents = Math.max(0, preview.total ?? 0);
  const periodStart = new Date(item.current_period_start * 1000).toISOString();
  const periodEnd = new Date(item.current_period_end * 1000).toISOString();

  const db = getServiceClient();
  const [credited, held] = await Promise.all([
    db
      .from("tote_business_bookings")
      .select("platform_fee_cents")
      .eq("business_id", b.id)
      .gt("platform_fee_cents", 0)
      .gte("paydown_credited_at", periodStart)
      .is("paydown_reversed_at", null),
    db
      .from("tote_business_bookings")
      .select("platform_fee_cents")
      .eq("business_id", b.id)
      .gt("platform_fee_cents", 0)
      .is("paydown_credited_at", null)
      .in("payment_status", ["pending", "unpaid", "paid"])
      .not("stripe_checkout_session_id", "is", null)
      .gte("updated_at", new Date(Date.now() - RESERVE_MINUTES * 60_000).toISOString()),
  ]);
  const sum = (rows: { platform_fee_cents: number }[] | null) => (rows ?? []).reduce((t, r) => t + (r.platform_fee_cents ?? 0), 0);
  return { nextChargeCents, coveredCents: sum(credited.data) + sum(held.data), periodStart, periodEnd };
}

/**
 * The share to take from a booking's card payment. 0 when pay-down is off,
 * there's no plan to pay down, it's covered this period, or Stripe can't be
 * reached (never block a booking over it).
 */
export async function paydownShareFor(b: PaydownBiz, totalCents: number): Promise<number> {
  if (!b.paydown_percent) return 0;
  try {
    const s = await paydownStatus(b);
    if (!s) return 0;
    return paydownShareCents(totalCents, b.paydown_percent, s.nextChargeCents - s.coveredCents);
  } catch (err) {
    console.error(JSON.stringify({ tag: "TotePaydown", shareFailed: true, businessId: b.id, error: String((err as Error)?.message ?? err) }));
    return 0;
  }
}

/** A paid booking's share: credit it toward the operator's next plan charge. Idempotent. */
export async function creditPaydown(bookingId: string): Promise<void> {
  const db = getServiceClient();
  const stripe = bookingStripe();
  if (!stripe) return;
  const { data: bk } = await db
    .from("tote_business_bookings")
    .select("id, business_id, platform_fee_cents, payment_status, paydown_credited_at, paydown_reversed_at, customer_name")
    .eq("id", bookingId)
    .maybeSingle();
  if (!bk || !(bk.platform_fee_cents > 0) || bk.payment_status !== "paid" || bk.paydown_credited_at || bk.paydown_reversed_at) return;
  const { data: biz } = await db.from("tote_businesses").select("stripe_customer_id").eq("id", bk.business_id).maybeSingle();
  if (!biz?.stripe_customer_id) {
    console.error(JSON.stringify({ tag: "TotePaydown", creditFailed: true, bookingId, error: "no billing customer" }));
    return;
  }
  // Claim it first, so two webhook deliveries can't both credit
  const now = new Date().toISOString();
  const { data: claimed } = await db
    .from("tote_business_bookings")
    .update({ paydown_credited_at: now })
    .eq("id", bookingId)
    .is("paydown_credited_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return;
  try {
    await stripe.customers.createBalanceTransaction(
      biz.stripe_customer_id as string,
      {
        amount: -(bk.platform_fee_cents as number),
        currency: "usd",
        description: "Booking share toward your Storage Network plan",
        metadata: { type: "tote_paydown", bookingId, businessId: bk.business_id as string },
      },
      { idempotencyKey: `tote-paydown-${bookingId}` },
    );
  } catch (err) {
    await db.from("tote_business_bookings").update({ paydown_credited_at: null }).eq("id", bookingId).eq("paydown_credited_at", now);
    console.error(JSON.stringify({ tag: "TotePaydown", creditFailed: true, bookingId, error: String((err as Error)?.message ?? err) }));
  }
}

/** A refunded booking's share went back to the operator with the refund: take its credit back. */
export async function reversePaydown(bookingId: string): Promise<void> {
  const db = getServiceClient();
  const now = new Date().toISOString();
  const { data: bk } = await db
    .from("tote_business_bookings")
    .update({ paydown_reversed_at: now })
    .eq("id", bookingId)
    .is("paydown_reversed_at", null)
    .gt("platform_fee_cents", 0)
    .select("id, business_id, platform_fee_cents, paydown_credited_at")
    .maybeSingle();
  // Not credited yet: marking it reversed is enough (it never will be)
  if (!bk?.paydown_credited_at) return;
  const stripe = bookingStripe();
  const { data: biz } = await db.from("tote_businesses").select("stripe_customer_id").eq("id", bk.business_id).maybeSingle();
  if (!stripe || !biz?.stripe_customer_id) {
    console.error(JSON.stringify({ tag: "TotePaydown", reverseFailed: true, bookingId, error: "no Stripe or billing customer" }));
    return;
  }
  try {
    await stripe.customers.createBalanceTransaction(
      biz.stripe_customer_id as string,
      {
        amount: bk.platform_fee_cents as number,
        currency: "usd",
        description: "Refunded booking: its share toward your plan",
        metadata: { type: "tote_paydown_reversal", bookingId, businessId: bk.business_id as string },
      },
      { idempotencyKey: `tote-paydown-reverse-${bookingId}` },
    );
  } catch (err) {
    console.error(JSON.stringify({ tag: "TotePaydown", reverseFailed: true, bookingId, error: String((err as Error)?.message ?? err) }));
  }
}
