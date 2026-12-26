"use server";

// ═══════════════════════════════════════════════════════════════════════════
// A customer asks to change a confirmed rental (other dates, another address,
// more weeks) from their rental page; the business says yes or no from
// Bookings. Nothing changes until it's a yes.
//
// Extra weeks and farther addresses can cost money. A rental that isn't paid
// yet: it's added to the total. Already paid: the customer pays the
// difference from the same page.
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { bookingStripe, businessStripeAccount } from "@/lib/server/tote-booking-payments";
import { emailChangeAnswered, emailChangeRequested } from "@/lib/server/tote-business-emails";
import { pushToToteOwner } from "@/lib/server/push";
import { storefrontReturnBase } from "@/lib/server/storefront-base";
import { addToTotal, CHANGE_EMAIL_BIZ, CHANGE_EMAIL_BOOKING, finalizeChangePayment } from "@/lib/server/tote-changes";
import { changePush } from "@/lib/tote-push";
import { addDays } from "@/lib/tote-move-details";
import { normalizeWeekdays, type BlockedRange } from "@/lib/tote-schedule";
import { distanceFeeFor, readDistanceFees } from "@/lib/tote-distance-fees";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  CHANGE_COLUMNS,
  changeLine,
  changePatch,
  checkChange,
  describeChange,
  extraWeekCents,
  hasTotes,
  usToday,
  type ChangeBooking,
  type ChangeInput,
  type ToteChange,
} from "@/lib/tote-changes";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import zipcodes from "@/lib/zipcodes";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const db = () => getServiceClient();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHECKOUT_MINUTES = 60;

async function limited(action: string, limit: number): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit, window: "1 h", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

const nameOf = (biz: Record<string, unknown>) => displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null });

/** The rental behind a customer's private link, on this business's site */
async function rentalFor(slug: string, token: string) {
  if (!UUID_RE.test(token ?? "")) return null;
  const { data: b } = await db().from("tote_business_bookings").select(CHANGE_EMAIL_BOOKING + ", pickup_requested_at").eq("access_token", token).maybeSingle();
  const booking = b as unknown as (Record<string, unknown> & ChangeBooking) | null;
  if (!booking || booking.payment_status === "pending") return null;
  const { data: biz } = await db()
    .from("tote_businesses")
    .select(`id, ${CHANGE_EMAIL_BIZ}, service_zips, home_zip, distance_fees, min_notice_days, time_windows, closed_weekdays, extras, agreement_terms, payments_enabled`)
    .eq("id", booking.business_id)
    .single();
  return biz && biz.slug === (slug ?? "").toLowerCase() ? { b: booking, biz: biz as Record<string, unknown> } : null;
}

// ── Customer ─────────────────────────────────────────────────────────────

export async function askForChange(slug: string, token: string, input: ChangeInput): Promise<Result<{ change: ToteChange }>> {
  const tooMany = await limited("tote-change-ask", 10);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await rentalFor(slug, token);
  if (!found) return { ok: false, error: "We couldn't find this rental." };
  const { b, biz } = found;
  const today = usToday();
  const { data: blocks } = await db().from("tote_business_blocked_dates").select("start_date, end_date, note").eq("business_id", biz.id).gte("end_date", today).limit(200);
  const fees = readDistanceFees(biz.distance_fees);
  const checked = checkChange(input ?? ({} as ChangeInput), b, {
    today,
    minNoticeDays: (biz.min_notice_days as number) ?? 0,
    closedWeekdays: normalizeWeekdays(biz.closed_weekdays),
    blocks: (blocks ?? []) as BlockedRange[],
    timeWindows: (biz.time_windows ?? []) as string[],
    serviceZips: (biz.service_zips ?? []) as string[],
    weekCents: extraWeekCents({ extras: biz.extras, agreement_terms: biz.agreement_terms }, !!b.pickup_date && b.pickup_date < today),
    feeTo: (zip) => {
      const miles = fees.length && biz.home_zip ? zipcodes.distance(biz.home_zip as string, zip) : null;
      return distanceFeeFor(fees, typeof miles === "number" ? miles : null)?.price_cents ?? 0;
    },
    businessName: nameOf(biz),
  });
  if (!checked.ok) return checked;
  const { data, error } = await db()
    .from("tote_booking_changes")
    .insert({ ...checked.row, booking_id: b.id, business_id: biz.id })
    .select(CHANGE_COLUMNS)
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "You already asked for a change. Cancel that one first." : "We couldn't send that. Try again." };
  const change = data as unknown as ToteChange;
  const what = describeChange(change);
  await emailChangeRequested({ ...biz, name: nameOf(biz) } as Parameters<typeof emailChangeRequested>[0], { ...b, paid: b.payment_status === "paid" } as unknown as Parameters<typeof emailChangeRequested>[1], { ...change, what }).catch(
    (err: unknown) => console.error("[ToteChanges] request email failed:", err),
  );
  await pushToToteOwner(biz.id as string, "details", {
    ...changePush({ name: b.customer_name as string, what, cents: change.price_cents }),
    url: `/rentals/dashboard?tab=bookings#${b.id as string}`,
    tag: `tote-change-${change.id}`,
  });
  return { ok: true, change };
}

/** The customer changed their mind before the business answered. */
export async function withdrawChange(slug: string, token: string, changeId: string): Promise<Result> {
  const found = await rentalFor(slug, token);
  if (!found || !UUID_RE.test(changeId ?? "")) return { ok: false, error: "We couldn't find this rental." };
  const { data } = await db()
    .from("tote_booking_changes")
    .update({ status: "withdrawn", answered_at: new Date().toISOString() })
    .eq("id", changeId)
    .eq("booking_id", found.b.id)
    .eq("status", "open")
    .select("id")
    .maybeSingle();
  return data ? { ok: true } : { ok: false, error: `${nameOf(found.biz)} already answered. Refresh to see it.` };
}

/** Pay for a change the business said yes to: a fresh secure checkout on its Stripe account. */
export async function startChangePayment(slug: string, token: string, changeId: string): Promise<Result<{ url: string }>> {
  const tooMany = await limited("tote-pay-link", 20);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await rentalFor(slug, token);
  if (!found || !UUID_RE.test(changeId ?? "")) return { ok: false, error: "We couldn't find this rental." };
  const { b, biz } = found;
  const { data } = await db().from("tote_booking_changes").select(`stripe_checkout_session_id, ${CHANGE_COLUMNS}`).eq("id", changeId).eq("booking_id", b.id).maybeSingle();
  const c = data as unknown as (ToteChange & { stripe_checkout_session_id: string | null }) | null;
  if (!c || c.status !== "approved" || c.payment !== "due" || b.status === "cancelled") return { ok: false, error: "There's nothing to pay here. Refresh the page." };
  const stripe = biz.payments_enabled && c.price_cents >= 50 ? bookingStripe() : null;
  const stripeAccount = stripe && (await businessStripeAccount(biz.id as string));
  if (!stripe || !stripeAccount) return { ok: false, error: `${nameOf(biz)} isn't taking card payments right now. Contact them to pay.` };
  // One open payment page at a time, so two can't both be paid
  if (c.stripe_checkout_session_id) {
    try {
      const prev = await stripe.checkout.sessions.retrieve(c.stripe_checkout_session_id, {}, { stripeAccount });
      if (prev.status === "complete") return { ok: false, error: "This is already paid. Thank you!" };
      if (prev.status === "open") await stripe.checkout.sessions.expire(prev.id, {}, { stripeAccount });
    } catch (err) {
      console.error("[ToteChanges] expire old checkout failed:", err);
    }
  }
  const page = `${await storefrontReturnBase(biz.slug as string)}/booking/${token}`;
  const metadata = { type: "tote_change", changeId: c.id, bookingId: b.id as string };
  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: b.customer_email as string,
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: c.price_cents, product_data: { name: describeChange(c).slice(0, 200) } } }],
        payment_intent_data: { description: `${nameOf(biz)} tote rental change for ${b.customer_name as string}`.slice(0, 200), metadata },
        metadata,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
        success_url: `${page}?change={CHECKOUT_SESSION_ID}`,
        cancel_url: page,
      },
      { stripeAccount },
    );
    if (!session.url) throw new Error("no checkout url");
    await db().from("tote_booking_changes").update({ stripe_checkout_session_id: session.id }).eq("id", c.id).eq("payment", "due");
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("[ToteChanges] checkout failed:", err);
    return { ok: false, error: "We couldn't open payment. Please try again." };
  }
}

/** Back from the payment page. */
export async function confirmChangePayment(slug: string, token: string, sessionId: string): Promise<{ status: "paid" | "pending" | "unknown" }> {
  const found = /^cs_[A-Za-z0-9_]+$/.test(sessionId ?? "") ? await rentalFor(slug, token) : null;
  if (!found) return { status: "unknown" };
  const { data } = await db().from("tote_booking_changes").select("id").eq("booking_id", found.b.id).eq("stripe_checkout_session_id", sessionId).maybeSingle();
  const account = data && (await businessStripeAccount(found.biz.id as string));
  return { status: account ? await finalizeChangePayment(sessionId, account).catch(() => "unknown" as const) : "unknown" };
}

// ── Owner ────────────────────────────────────────────────────────────────

/** One of the signed-in owner's change requests, with its booking and business */
async function myChange(changeId: string) {
  const user = await getAuthenticatedUser();
  if (!user || !UUID_RE.test(changeId ?? "")) return null;
  const { data: biz } = await db().from("tote_businesses").select(`id, ${CHANGE_EMAIL_BIZ}`).eq("owner_id", user.id).maybeSingle();
  if (!biz) return null;
  const { data: c } = await db().from("tote_booking_changes").select(`booking_id, ${CHANGE_COLUMNS}`).eq("id", changeId).eq("business_id", biz.id).maybeSingle();
  if (!c) return null;
  const change = c as unknown as ToteChange & { booking_id: string };
  const { data: b } = await db().from("tote_business_bookings").select(`${CHANGE_EMAIL_BOOKING}, stripe_checkout_session_id, pickup_requested_at`).eq("id", change.booking_id).single();
  return b ? { biz: biz as Record<string, unknown>, change, b: b as unknown as Record<string, unknown> & ChangeBooking } : null;
}

/** The booking's fields that a change can touch, for the dashboard */
async function after(bookingId: string): Promise<Partial<ToteBusinessBooking>> {
  const [{ data: b }, { data: changes }] = await Promise.all([
    db()
      .from("tote_business_bookings")
      .select("duration_days, price_cents, payment_status, extras, delivery_date, pickup_date, delivery_window, pickup_window, delivery_address, delivery_zip, pickup_address, pickup_zip")
      .eq("id", bookingId)
      .single(),
    db().from("tote_booking_changes").select(CHANGE_COLUMNS).eq("booking_id", bookingId).or("status.eq.open,payment.eq.due").order("created_at"),
  ]);
  return { ...(b as Partial<ToteBusinessBooking>), changes: (changes ?? []) as unknown as ToteChange[] };
}

/** How many totes short these dates would leave them, worst day (0: they fit, or totes aren't counted) */
async function totesShort(businessId: string, b: { id: string; tote_count: number }, from: string, until: string): Promise<number> {
  const { data: cap } = await db().rpc("tote_rental_capacity", { p_business: businessId });
  if (typeof cap !== "number") return 0;
  const { data } = await db().rpc("tote_daily_use", { p_business: businessId, p_from: from, p_to: until, p_exclude: b.id });
  const peak = Math.max(0, ...((data ?? []) as { totes: number }[]).map((d) => d.totes));
  return Math.max(0, peak + b.tote_count - cap);
}

/**
 * Yes or no. A yes that would leave them short on totes comes back once with
 * how many, so it's a choice they make knowing it (`anyway`).
 */
export async function answerChange(
  changeId: string,
  yes: boolean,
  opts: { reply?: string; anyway?: boolean } = {},
): Promise<Result<{ booking: Partial<ToteBusinessBooking>; due: boolean }> | { ok: false; error: string; short: number }> {
  const found = await myChange(changeId);
  if (!found) return { ok: false, error: "Sign in to your rental business account." };
  const { biz, change: c, b } = found;
  const gone = { ok: false as const, error: "They cancelled this request, or it's already answered. Refresh to see it." };
  if (c.status !== "open") return gone;
  const bookingId = b.id as string;
  const now = new Date().toISOString();
  const reply = (opts.reply ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const flip = async (to: Record<string, unknown>) =>
    !!(await db().from("tote_booking_changes").update({ ...to, reply, answered_at: now }).eq("id", c.id).eq("status", "open").select("id").maybeSingle()).data;
  const tell = async (outcome: "approved" | "due" | "declined") => {
    const { data: fresh } = await db().from("tote_business_bookings").select(CHANGE_EMAIL_BOOKING).eq("id", bookingId).single();
    if (fresh)
      await emailChangeAnswered(
        { ...biz, name: nameOf(biz) } as Parameters<typeof emailChangeAnswered>[0],
        { ...(fresh as unknown as Record<string, unknown>), paid: b.payment_status === "paid" } as unknown as Parameters<typeof emailChangeAnswered>[1],
        { what: describeChange(c), price_cents: c.price_cents, reply, outcome },
      ).catch((err: unknown) => console.error("[ToteChanges] answer email failed:", err));
  };

  if (!yes) {
    if (!(await flip({ status: "declined" }))) return gone;
    await tell("declined");
    return { ok: true, booking: await after(bookingId), due: false };
  }

  // Still possible? Time passed, and the booking may have moved.
  const today = usToday();
  const stale = { ok: false as const, error: "This doesn't fit their booking anymore. Say no, and ask them to send it again." };
  if (b.status !== "confirmed" && b.status !== "delivered") return stale;
  if (c.kind === "longer" && c.pickup_date !== addDays(b.pickup_date!, c.add_days)) return stale;
  if (c.delivery_date && (hasTotes(b, today) || c.delivery_date < today)) return stale;
  if (c.pickup_date && c.pickup_date < today) return stale;
  const from = c.delivery_date ?? b.delivery_date!;
  const until = c.pickup_date ?? b.pickup_date!;
  const moved = from !== b.delivery_date || until !== b.pickup_date;
  if (moved && !opts.anyway) {
    const short = await totesShort(biz.id as string, { id: bookingId, tote_count: b.tote_count as number }, from, until);
    if (short) return { ok: false, short, error: `That leaves you ${short} ${short === 1 ? "tote" : "totes"} short on some of those days.` };
  }

  // A payment page they have open is for the old total: close it first
  let paid = b.payment_status === "paid";
  if (!paid && c.price_cents && b.stripe_checkout_session_id) {
    const stripe = bookingStripe();
    const stripeAccount = stripe && (await businessStripeAccount(biz.id as string));
    if (stripe && stripeAccount) {
      const prev = await stripe.checkout.sessions.retrieve(b.stripe_checkout_session_id as string, {}, { stripeAccount }).catch(() => null);
      if (prev?.status === "complete") paid = true;
      else if (prev?.status === "open") await stripe.checkout.sessions.expire(prev.id, {}, { stripeAccount }).catch(() => {});
    }
  }
  const due = paid && c.price_cents > 0;
  if (!(await flip({ status: "approved", payment: due ? "due" : "none" }))) return gone;
  const { data: saved } = await db()
    .from("tote_business_bookings")
    .update({
      ...changePatch(c, b),
      ...(!due && c.price_cents ? { price_cents: (b.price_cents as number) + c.price_cents, extras: [...((b.extras as unknown[] | null) ?? []), changeLine(c)] } : {}),
      updated_at: now,
    })
    .eq("id", bookingId)
    .in("status", ["confirmed", "delivered"])
    .select("id")
    .maybeSingle();
  if (!saved) {
    await db().from("tote_booking_changes").update({ status: "open", payment: "none", answered_at: null, reply: null }).eq("id", c.id);
    return { ok: false, error: "That didn't save. Try again." };
  }
  await tell(due ? "due" : "approved");
  return { ok: true, booking: await after(bookingId), due };
}

/** The customer paid for a change some other way (cash, a transfer). */
export async function markChangePaid(changeId: string): Promise<Result<{ booking: Partial<ToteBusinessBooking> }>> {
  const found = await myChange(changeId);
  if (!found) return { ok: false, error: "Sign in to your rental business account." };
  const { data } = await db()
    .from("tote_booking_changes")
    .update({ payment: "paid", paid_at: new Date().toISOString() })
    .eq("id", changeId)
    .eq("payment", "due")
    .select("stripe_checkout_session_id")
    .maybeSingle();
  if (data) {
    await addToTotal(found.b.id as string, found.change);
    // Their open payment page would charge them again
    const stripe = data.stripe_checkout_session_id ? bookingStripe() : null;
    const stripeAccount = stripe && (await businessStripeAccount(found.biz.id as string));
    if (stripe && stripeAccount) await stripe.checkout.sessions.expire(data.stripe_checkout_session_id as string, {}, { stripeAccount }).catch(() => {});
  }
  return { ok: true, booking: await after(found.b.id as string) };
}
