import { gearToBuy } from "@/lib/server/tote-gear";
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
    // pending: paid at booking. unpaid: paid later, from the emailed link.
    .in("payment_status", ["pending", "unpaid"])
    .select("id, business_id, access_token, status, package_name, tote_count, duration_days, price_cents, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, agreement_signed_name, extras, pickup_address, pickup_zip, delivery_window, pickup_window, discount_code, discount_cents, pay_requested_at, approved_at, entered_by_owner")
    .maybeSingle();
  // Its share toward the operator's plan (pay-down), credited once paid. Idempotent.
  const { data: paidRow } = await db.from("tote_business_bookings").select("id").eq("stripe_checkout_session_id", sessionId).eq("payment_status", "paid").maybeSingle();
  if (paidRow) {
    const { creditPaydown } = await import("@/lib/server/tote-paydown");
    await creditPaydown(paidRow.id as string);
  }
  if (!booking) return "paid"; // already recorded

  // Paid from the emailed link: the owner already said yes, so with the
  // address in it goes on the schedule. A receipt, not a new-booking email.
  if (booking.pay_requested_at) {
    let confirmed = booking.status === "confirmed";
    if (booking.status === "requested" && booking.delivery_address && (booking.approved_at || booking.entered_by_owner)) {
      const now = new Date().toISOString();
      const { data: flipped } = await db
        .from("tote_business_bookings")
        .update({ status: "confirmed", confirmed_at: now, updated_at: now })
        .eq("id", booking.id)
        .eq("status", "requested")
        .select("id")
        .maybeSingle();
      if (flipped) {
        confirmed = true;
        const { recordOwedCut } = await import("@/lib/server/tote-networks");
        await recordOwedCut(booking.id as string).catch((err: unknown) => console.error("[ToteBookingPayments] owed cut failed:", err));
      }
    }
    const { data: biz } = await db
      .from("tote_businesses")
      .select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone")
      .eq("id", booking.business_id)
      .single();
    if (biz) {
      const { emailBookingPaid } = await import("@/lib/server/tote-business-emails");
      await emailBookingPaid(
        { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }), slug: biz.slug as string } as {
          name: string;
          slug: string;
          contact_email: string | null;
          contact_phone: string | null;
        },
        booking as unknown as Parameters<typeof emailBookingPaid>[1],
        confirmed,
      ).catch((err: unknown) => console.error("[ToteBookingPayments] paid emails failed:", err));
    }
    await pushToToteOwner(booking.business_id as string, "booking", {
      title: `Paid: ${booking.customer_name as string}`,
      body: `${booking.package_name as string}, ${booking.tote_count as number} totes${confirmed ? ". On your schedule." : "."}`,
      url: "/rentals/dashboard?tab=bookings",
      tag: `tote-booking-${booking.access_token as string}`,
    });
    return "paid";
  }

  // A network location: the parent's cut on this payment waits out its hold.
  const { recordCollectedCut } = await import("@/lib/server/tote-networks");
  await recordCollectedCut(
    booking.id as string,
    typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
  ).catch((err: unknown) => console.error("[ToteBookingPayments] network cut failed:", err));

  const gear = await gearToBuy(booking.business_id as string, booking.id as string);

  // The business must be the one this account pays out to.
  if ((await businessStripeAccount(booking.business_id as string)) !== stripeAccount) {
    console.error("[ToteBookingPayments] account mismatch for session", sessionId);
  }
  const { data: biz } = await db
    .from("tote_businesses")
    .select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone")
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
      gear,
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
      buy: gear?.short || undefined,
    }),
    url: "/rentals/dashboard?tab=bookings",
    tag: `tote-booking-${booking.access_token as string}`,
  });
  return "paid";
}
