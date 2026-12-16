import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { emailNewBooking } from "@/lib/server/tote-business-emails";
import { pushToToteOwner } from "@/lib/server/push";
import { bookingPush } from "@/lib/tote-push";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental bookings paid online. Customers pay by card at booking: a
// Checkout Session created ON the business's connected Stripe account (a
// direct charge; no platform fee: the platform earns the subscription).
// The money lands in the business's balance; refunds come out of it.
//
// A paid booking is recorded once, by whichever arrives first: the
// customer's return to the storefront or the Connect webhook.
// ═══════════════════════════════════════════════════════════════════════════

let _stripe: Stripe | null = null;
export function bookingStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

/** The connected Stripe account a business is paid into (its owner's). */
export async function businessStripeAccount(businessId: string): Promise<string | null> {
  const db = getServiceClient();
  const { data: biz } = await db.from("tote_businesses").select("owner_id").eq("id", businessId).maybeSingle();
  if (!biz) return null;
  const { data: owner } = await db.from("profiles").select("stripe_account_id").eq("id", biz.owner_id).maybeSingle();
  return (owner?.stripe_account_id as string | null) ?? null;
}

/**
 * Record a paid booking from its Checkout Session. Idempotent: only the
 * pending → paid flip sends the emails. Returns the booking's payment status.
 */
export async function finalizeToteBookingPayment(sessionId: string, stripeAccount: string): Promise<"paid" | "pending" | "unknown"> {
  const stripe = bookingStripe();
  if (!stripe) return "unknown";
  const session = await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount });
  if (session.metadata?.type !== "tote_booking") return "unknown";
  if (session.payment_status !== "paid") return "pending";

  const db = getServiceClient();
  const { data: booking } = await db
    .from("tote_business_bookings")
    .update({
      payment_status: "paid",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_checkout_session_id", sessionId)
    .eq("payment_status", "pending")
    .select("id, business_id, access_token, package_name, tote_count, duration_days, price_cents, customer_name, customer_email, customer_phone, delivery_address, delivery_date, pickup_date, notes, agreement_signed_name, extras, pickup_address, pickup_zip, delivery_window, pickup_window, discount_code, discount_cents")
    .maybeSingle();
  if (!booking) return "paid"; // already recorded

  // A network location: the parent's cut on this payment waits out its hold.
  const { recordCollectedCut } = await import("@/lib/server/tote-networks");
  await recordCollectedCut(
    booking.id as string,
    typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
  ).catch((err: unknown) => console.error("[ToteBookingPayments] network cut failed:", err));

  // The business must be the one this account pays out to.
  if ((await businessStripeAccount(booking.business_id as string)) !== stripeAccount) {
    console.error("[ToteBookingPayments] account mismatch for session", sessionId);
  }
  const { data: biz } = await db
    .from("tote_businesses")
    .select("plan, name, city, slug, logo_url, contact_email, contact_phone")
    .eq("id", booking.business_id)
    .single();
  if (biz) {
    await emailNewBooking(
      { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }) } as {
        name: string;
        slug: string;
        contact_email: string | null;
        contact_phone: string | null;
      },
      { ...(booking as Parameters<typeof emailNewBooking>[1]), paid: true },
    ).catch((err: unknown) => console.error("[ToteBookingPayments] emails failed:", err));
  }
  await pushToToteOwner(booking.business_id as string, "booking", {
    ...bookingPush({
      name: booking.customer_name as string,
      packageName: booking.package_name as string,
      totes: booking.tote_count as number,
      days: booking.duration_days as number,
      // What the customer actually paid (after any discount)
      paidCents: session.amount_total ?? (booking.price_cents as number),
    }),
    url: "/rentals/dashboard?tab=bookings",
    tag: `tote-booking-${booking.access_token as string}`,
  });
  return "paid";
}
