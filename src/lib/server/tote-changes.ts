import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { bookingStripe, businessStripeAccount } from "@/lib/server/tote-booking-payments";
import { emailChangeAnswered } from "@/lib/server/tote-business-emails";
import { pushToToteOwner } from "@/lib/server/push";
import { CHANGE_COLUMNS, changeLine, describeChange, type ToteChange } from "@/lib/tote-changes";

// ═══════════════════════════════════════════════════════════════════════════
// Changes a customer asked for (src/app/actions/tote-changes.ts): what
// happens to them around the edges. Money for extra weeks is its own small
// checkout on the business's Stripe account when the rental was already paid.
// ═══════════════════════════════════════════════════════════════════════════

export const CHANGE_EMAIL_BOOKING =
  "id, business_id, access_token, status, package_name, tote_count, duration_days, price_cents, payment_status, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, agreement_signed_name, extras, pickup_address, pickup_zip, delivery_window, pickup_window, discount_code, discount_cents";

export const CHANGE_EMAIL_BIZ = "plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone";

/** Add what a change costs to the booking's total and its list of extras */
export async function addToTotal(bookingId: string, c: Pick<ToteChange, "kind" | "add_days" | "price_cents">): Promise<void> {
  if (!c.price_cents) return;
  const db = getServiceClient();
  const { data: b } = await db.from("tote_business_bookings").select("price_cents, extras").eq("id", bookingId).single();
  if (!b) throw new Error("booking not found");
  const { error } = await db
    .from("tote_business_bookings")
    .update({ price_cents: (b.price_cents as number) + c.price_cents, extras: [...((b.extras as unknown[] | null) ?? []), changeLine(c)], updated_at: new Date().toISOString() })
    .eq("id", bookingId);
  if (error) throw new Error(error.message);
}

/** Record a paid change, once, whichever comes first: the customer's return or the webhook. */
export async function finalizeChangePayment(sessionId: string, stripeAccount: string): Promise<"paid" | "pending" | "unknown"> {
  const stripe = bookingStripe();
  if (!stripe) return "unknown";
  const session = await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount });
  const id = session.metadata?.changeId;
  if (session.metadata?.type !== "tote_change" || !id) return "unknown";
  if (session.payment_status !== "paid") return "pending";
  const db = getServiceClient();
  const { data } = await db
    .from("tote_booking_changes")
    .update({
      payment: "paid",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null),
    })
    .eq("id", id)
    .eq("payment", "due")
    .select(`booking_id, business_id, ${CHANGE_COLUMNS}`)
    .maybeSingle();
  if (!data) return "paid"; // already recorded
  const c = data as unknown as ToteChange & { booking_id: string; business_id: string };
  await addToTotal(c.booking_id, c);
  const [{ data: b }, { data: biz }] = await Promise.all([
    db.from("tote_business_bookings").select(CHANGE_EMAIL_BOOKING).eq("id", c.booking_id).single(),
    db.from("tote_businesses").select(CHANGE_EMAIL_BIZ).eq("id", c.business_id).single(),
  ]);
  if (b && biz) {
    const name = displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null });
    await emailChangeAnswered({ ...biz, name } as Parameters<typeof emailChangeAnswered>[0], { ...b, paid: true } as unknown as Parameters<typeof emailChangeAnswered>[1], {
      what: describeChange(c),
      price_cents: c.price_cents,
      reply: null,
      outcome: "paid",
    }).catch((err: unknown) => console.error("[ToteChanges] receipt failed:", err));
    await pushToToteOwner(c.business_id, "details", {
      title: `Paid: ${b.customer_name as string}`,
      body: `$${(c.price_cents / 100).toFixed(2)} for ${describeChange(c).toLowerCase()}`,
      url: `/rentals/dashboard?tab=bookings#${c.booking_id}`,
      tag: `tote-change-${c.id}`,
    });
  }
  return "paid";
}

/**
 * The rental moved on (packed, picked up or cancelled): an unanswered
 * question is closed. Cancelled: what they paid for changes goes back too.
 */
export async function endChanges(bookingId: string, cancelled = false): Promise<void> {
  const db = getServiceClient();
  await db.from("tote_booking_changes").update({ status: "withdrawn", answered_at: new Date().toISOString() }).eq("booking_id", bookingId).eq("status", "open");
  if (!cancelled) return;
  const { data } = await db.from("tote_booking_changes").select("id, business_id, payment, stripe_payment_intent_id, stripe_checkout_session_id").eq("booking_id", bookingId).in("payment", ["paid", "due"]);
  const stripe = bookingStripe();
  for (const c of data ?? []) {
    const stripeAccount = await businessStripeAccount(c.business_id as string);
    if (c.payment === "due") {
      await db.from("tote_booking_changes").update({ payment: "none" }).eq("id", c.id).eq("payment", "due");
      // A payment page they left open would still take the card
      if (stripe && stripeAccount && c.stripe_checkout_session_id) await stripe.checkout.sessions.expire(c.stripe_checkout_session_id as string, {}, { stripeAccount }).catch(() => {});
    } else if (stripe && stripeAccount && c.stripe_payment_intent_id) {
      await stripe.refunds.create({ payment_intent: c.stripe_payment_intent_id as string, reason: "requested_by_customer" }, { stripeAccount, idempotencyKey: `tote-change-refund-${c.id as string}` });
      await db.from("tote_booking_changes").update({ payment: "refunded" }).eq("id", c.id);
    }
  }
}
