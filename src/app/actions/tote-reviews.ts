"use server";

// ═══════════════════════════════════════════════════════════════════════════
// A tote rental customer's own booking page and reviews.
//
// Customers reach their booking by the private token in their emails (no
// account): they see its status and dates, say when they're ready for
// pickup, and leave a review. Businesses choose which reviews their booking
// site shows, and whether it shows any.
// ═══════════════════════════════════════════════════════════════════════════

import { gearToBuy } from "@/lib/server/tote-gear";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { emailMoveDetails, emailPickupRequested } from "@/lib/server/tote-business-emails";
import { pushToToteOwner } from "@/lib/server/push";
import { detailsPush, pickupPush, reviewPush } from "@/lib/tote-push";
import { addDays, checkMoveDetails, type MoveDetailsInput } from "@/lib/tote-move-details";
import { normalizeWeekdays, type BlockedRange } from "@/lib/tote-schedule";
import { sendReviewRequestOnce } from "@/lib/server/tote-reviews";
import { displayName, isDemoSlug, type BookingStatus, type ToteBusinessPlan } from "@/lib/tote-business";
import { canRequestPickup, canReview, cleanTags } from "@/lib/tote-reviews";
import { validSignature, type AgreementDoc } from "@/lib/tote-agreement";
import { getClientIp } from "@/lib/request-meta";
import { CHANGE_COLUMNS, changesOpen, extraWeekCents, packingOpen, usToday, type ChangeKind, type RentalDates, type ToteChange } from "@/lib/tote-changes";
import { dressSample, lookFor, type LookBusiness, type SiteLook } from "@/lib/site-look";
import { endChanges } from "@/lib/server/tote-changes";
import { hasToteLabels } from "@/lib/server/tote-moves";
import { getRentalList, type RentalList } from "@/app/actions/tote-moves";
import { headers } from "next/headers";
import zipcodes from "@/lib/zipcodes";
import { distanceFeeFor, readDistanceFees } from "@/lib/tote-distance-fees";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const db = () => getServiceClient();
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function limited(action: string, n: number): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window: "1 h", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

export interface ToteReview {
  id: string;
  booking_id: string;
  customer_name: string;
  rating: number;
  body: string | null;
  tags: string[];
  shown: boolean;
  created_at: string;
}

export interface CustomerBooking {
  business: {
    name: string;
    slug: string;
    /** Their own domain, once connected */
    custom_domain: string | null;
    plan: ToteBusinessPlan;
    logo_url: string | null;
    brand_color: string;
    city: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    /** Its Google Business Profile, where a customer can review it too */
    google_url: string | null;
    /** How its booking site looks, and its main color */
    look: SiteLook;
    color: string;
  };
  booking: {
    package_name: string;
    tote_count: number;
    duration_days: number;
    customer_name: string;
    customer_phone: string | null;
    /** Move details: empty until the customer adds them */
    delivery_address: string | null;
    delivery_zip: string | null;
    delivery_date: string | null;
    pickup_date: string | null;
    delivery_window: string | null;
    pickup_window: string | null;
    /** Picked up somewhere else (the new place), with its ZIP */
    pickup_address: string | null;
    pickup_street: string | null;
    pickup_zip: string | null;
    notes: string | null;
    status: BookingStatus;
    payment_status: string;
    pickup_requested_at: string | null;
    /** When they signed the rental agreement (older bookings: never) */
    agreement_signed_at: string | null;
    price_cents: number;
    /** Extras in that price, and what a change added */
    extras: { name: string; unit_cents: number; qty: number }[];
    /** Asked for dates when the business was short on totes; it hasn't said yes yet */
    awaiting_approval: boolean;
    /** The business emailed a link to pay, and it isn't paid yet */
    pay_due: boolean;
    /** Booked for them by the business: they still sign the agreement here */
    needs_signature: boolean;
  };
  review: { rating: number; body: string | null; customer_name: string; tags: string[] } | null;
  /** For the move details form: what the business allows */
  rules: { earliest: string; timeWindows: string[]; closedWeekdays: number[]; blocks: BlockedRange[]; servesZips: boolean };
  /** Today there (US Central), until the page knows the customer's own */
  today: string;
  /** Asking for a change: the latest one, any still to pay, and what they can ask for */
  changes: { latest: ToteChange | null; due: ToteChange[]; kinds: ChangeKind[]; weekCents: number; payOnline: boolean };
  /** Their packing list: open a few days before the drop-off (null: nothing scanned yet) */
  packing: { open: boolean; list: RentalList | null };
}

const BOOKING_COLS =
  "id, business_id, access_token, package_name, tote_count, duration_days, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, price_cents, extras, agreement_signed_name, discount_code, discount_cents, status, payment_status, pickup_requested_at, agreement_signed_at, delivery_window, pickup_window, pickup_address, pickup_zip, needs_approval_at, approved_at, pay_requested_at, agreement_doc";

/** The booking behind a customer link, if the link belongs to this business's site. */
async function bookingFor(slug: string, token: string) {
  if (!TOKEN_RE.test(token ?? "") || !/^[a-z0-9-]{3,40}$/.test((slug ?? "").toLowerCase())) return null;
  const { data: booking } = await db().from("tote_business_bookings").select(BOOKING_COLS).eq("access_token", token).maybeSingle();
  // An unfinished card checkout isn't a booking yet.
  if (!booking || booking.payment_status === "pending") return null;
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("id, plan, name, slug, custom_domain, logo_url, brand_color, city, contact_phone, contact_email, google_url, service_zips, home_zip, distance_fees, min_notice_days, time_windows, closed_weekdays, max_marketing_status, look, extras, agreement_terms, payments_enabled")
    .eq("id", booking.business_id)
    .single();
  if (!biz || biz.slug !== slug.toLowerCase()) return null;
  return { booking, biz };
}

export async function getCustomerBooking(slug: string, token: string): Promise<CustomerBooking | null> {
  const found = await bookingFor(slug, token);
  if (!found) return null;
  const { booking: b, biz } = found;
  const today = usToday();
  const dates = b as unknown as RentalDates;
  const site = isDemoSlug(biz.slug as string) ? dressSample(biz as unknown as LookBusiness & { name: string; tagline: string | null; logo_url: string | null }) : (biz as unknown as LookBusiness & { name: string; logo_url: string | null });
  const { look, color } = lookFor(site);
  const [{ data: review }, closed, full, { data: changes }, list, labels] = await Promise.all([
    db().from("tote_business_reviews").select("rating, body, customer_name, tags").eq("booking_id", b.id).maybeSingle(),
    blockedFrom(biz.id as string, today),
    // A request already waiting on the owner's OK isn't held to the stock
    b.status === "requested" && !b.needs_approval_at
      ? fullyBookedFrom(biz.id as string, b.id as string, b.tote_count as number, today).catch(() => [] as BlockedRange[])
      : Promise.resolve([] as BlockedRange[]),
    db().from("tote_booking_changes").select(CHANGE_COLUMNS).eq("booking_id", b.id).order("created_at", { ascending: false }).limit(20),
    getRentalList(token),
    hasToteLabels(biz.id as string),
  ]);
  const asked = (changes ?? []) as unknown as ToteChange[];
  // Fully booked days show in the picker like the business's closed days
  const blocks = [...closed, ...full];
  return {
    business: {
      name: displayName({ plan: biz.plan as ToteBusinessPlan, name: site.name, city: biz.city as string | null }),
      slug: biz.slug as string,
      plan: biz.plan as ToteBusinessPlan,
      custom_domain: (biz.custom_domain as string | null) ?? null,
      logo_url: biz.plan === "own_brand" ? site.logo_url : null,
      brand_color: biz.brand_color as string,
      city: biz.city as string | null,
      contact_phone: biz.contact_phone as string | null,
      contact_email: biz.contact_email as string | null,
      google_url: (biz.google_url as string | null) ?? null,
      look,
      color,
    },
    booking: {
      package_name: b.package_name as string,
      tote_count: b.tote_count as number,
      duration_days: b.duration_days as number,
      customer_name: b.customer_name as string,
      customer_phone: (b.customer_phone as string | null) ?? null,
      delivery_address: (b.delivery_address as string | null) ?? null,
      delivery_zip: (b.delivery_zip as string | null) ?? null,
      delivery_date: (b.delivery_date as string | null) ?? null,
      pickup_date: (b.pickup_date as string | null) ?? null,
      pickup_street: (b.pickup_address as string | null) ?? null,
      pickup_zip: (b.pickup_zip as string | null) ?? null,
      notes: (b.notes as string | null) ?? null,
      delivery_window: (b.delivery_window as string | null) ?? null,
      pickup_window: (b.pickup_window as string | null) ?? null,
      pickup_address: b.pickup_address ? `${b.pickup_address as string}${b.pickup_zip ? `, ${b.pickup_zip as string}` : ""}` : null,
      status: b.status as BookingStatus,
      payment_status: b.payment_status as string,
      pickup_requested_at: b.pickup_requested_at as string | null,
      agreement_signed_at: b.agreement_doc ? ((b.agreement_signed_at as string | null) ?? null) : null,
      price_cents: b.price_cents as number,
      extras: ((b.extras ?? []) as { name: string; unit_cents: number; qty: number }[]).map(({ name, unit_cents, qty }) => ({ name, unit_cents, qty })),
      awaiting_approval: !!b.needs_approval_at && !b.approved_at && b.status === "requested",
      pay_due: !!b.pay_requested_at && b.payment_status === "unpaid" && ["requested", "confirmed", "delivered"].includes(b.status as string),
      needs_signature: !b.agreement_signed_at && !!b.agreement_doc && ["requested", "confirmed", "delivered"].includes(b.status as string),
    },
    review: (review as CustomerBooking["review"]) ?? null,
    rules: {
      earliest: addDays(today, (biz.min_notice_days as number) ?? 0),
      timeWindows: (biz.time_windows ?? []) as string[],
      closedWeekdays: normalizeWeekdays(biz.closed_weekdays),
      // Just the dates: a block's note is the business's own
      blocks: blocks.map(({ start_date, end_date }) => ({ start_date, end_date, note: null })),
      servesZips: ((biz.service_zips ?? []) as string[]).length > 0,
    },
    today,
    changes: {
      latest: asked.find((c) => c.status !== "withdrawn") ?? null,
      due: asked.filter((c) => c.status === "approved" && c.payment === "due"),
      kinds: changesOpen(dates, today),
      weekCents: extraWeekCents({ extras: biz.extras, agreement_terms: biz.agreement_terms }, !!b.pickup_date && (b.pickup_date as string) < today),
      payOnline: !!biz.payments_enabled,
    },
    packing: { open: labels && packingOpen(dates, today), list },
  };
}

/** How far ahead the date picker shows fully booked days. */
const STOCK_LOOKAHEAD_DAYS = 180;

/**
 * Days this rental can't include because the business's totes are all
 * spoken for (overbooking protection, migration 211), as ranges for the
 * date picker. Empty when the business doesn't track its stock.
 */
async function fullyBookedFrom(businessId: string, bookingId: string, totes: number, from: string): Promise<BlockedRange[]> {
  const { data: cap } = await db().rpc("tote_rental_capacity", { p_business: businessId });
  if (typeof cap !== "number") return [];
  const { data: days } = await db().rpc("tote_daily_use", {
    p_business: businessId,
    p_from: from,
    p_to: addDays(from, STOCK_LOOKAHEAD_DAYS),
    p_exclude: bookingId,
  });
  const ranges: BlockedRange[] = [];
  for (const d of (days ?? []) as { day: string; totes: number }[]) {
    if (d.totes + totes <= cap) continue;
    const last = ranges[ranges.length - 1];
    if (last && addDays(last.end_date, 1) === d.day) last.end_date = d.day;
    else ranges.push({ start_date: d.day, end_date: d.day, note: null });
  }
  return ranges;
}

async function blockedFrom(businessId: string, from: string): Promise<BlockedRange[]> {
  const { data } = await db()
    .from("tote_business_blocked_dates")
    .select("start_date, end_date, note")
    .eq("business_id", businessId)
    .gte("end_date", from)
    .order("start_date")
    .limit(200);
  return (data ?? []) as BlockedRange[];
}

/**
 * The customer adds their move details (from the link in their email): dates,
 * addresses, phone, times. They can change them until the business confirms.
 */
export async function saveMoveDetails(slug: string, token: string, input: MoveDetailsInput): Promise<Result<{ deliveryDate: string; pickupDate: string }>> {
  const tooMany = await limited("tote-move-details", 20);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await bookingFor(slug, token);
  if (!found) return { ok: false, error: "We couldn't find this rental." };
  const { booking: b, biz } = found;
  if (b.status !== "requested") {
    return { ok: false, error: b.status === "cancelled" ? "This rental was cancelled." : "Your rental is already scheduled. Contact us to change it." };
  }
  const today = new Date().toISOString().slice(0, 10);
  const name = displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null });
  const checked = checkMoveDetails(input ?? ({} as MoveDetailsInput), {
    today,
    minNoticeDays: (biz.min_notice_days as number) ?? 0,
    durationDays: b.duration_days as number,
    serviceZips: (biz.service_zips ?? []) as string[],
    closedWeekdays: normalizeWeekdays(biz.closed_weekdays),
    blocks: await blockedFrom(biz.id as string, today),
    timeWindows: (biz.time_windows ?? []) as string[],
    businessName: name,
  });
  if (!checked.ok) return checked;
  // Priced for delivery to the ZIP they booked with: a farther address that
  // costs more to reach goes through the business, not this form.
  const fees = readDistanceFees(biz.distance_fees);
  const bookedZip = b.delivery_zip as string | null;
  const newZip = (checked.row as { delivery_zip?: string | null }).delivery_zip ?? null;
  if (fees.length && bookedZip && newZip && newZip !== bookedZip && biz.home_zip) {
    const feeAt = (z: string) => {
      const miles = zipcodes.distance(biz.home_zip as string, z);
      return distanceFeeFor(fees, typeof miles === "number" ? miles : null)?.price_cents ?? 0;
    };
    if (feeAt(newZip) > feeAt(bookedZip)) {
      const reach = [biz.contact_phone, biz.contact_email].filter(Boolean).join(" or ");
      return { ok: false, error: `Your rental was priced for delivery to ${bookedZip}, and ${newZip} is farther. Contact ${name}${reach ? ` at ${reach}` : ""} to change where it goes.` };
    }
  }
  // Overbooking protection: does this rental's totes fit on every day of it (atomic, per business).
  const { data: claim, error: claimErr } = await db()
    .rpc("claim_rental_dates", { p_booking: b.id, p_delivery: checked.row.delivery_date, p_pickup: checked.row.pickup_date })
    .single();
  if (claimErr) return { ok: false, error: "We couldn't save your details. Please try again." };
  const fit = claim as { totes_short: number };
  // Short on totes those days: the dates are saved anyway, and the business OKs
  // them (it may add totes). Short on dollies or an extra, it's told what to buy.
  const recheck = fit.totes_short > 0 && !b.needs_approval_at ? { needs_approval_at: new Date().toISOString(), approved_at: null } : {};
  const updated = !!b.delivery_address;
  const { error } = await db()
    .from("tote_business_bookings")
    .update({ ...checked.row, ...recheck, updated_at: new Date().toISOString() })
    .eq("id", b.id)
    .eq("status", "requested");
  if (error) return { ok: false, error: "We couldn't save your details. Please try again." };
  const gear = await gearToBuy(biz.id as string, b.id as string);
  await emailMoveDetails(
    {
      name,
      slug: biz.slug as string,
      contact_email: biz.contact_email as string | null,
      contact_phone: biz.contact_phone as string | null,
      plan: biz.plan as string,
      logo_url: biz.logo_url as string | null,
    },
    { ...(b as unknown as Parameters<typeof emailMoveDetails>[1]), ...checked.row, paid: b.payment_status === "paid" },
    updated,
    gear,
  ).catch((err: unknown) => console.error("[ToteReviews] move details email failed:", err));
  await pushToToteOwner(biz.id as string, "details", {
    ...detailsPush({
      name: b.customer_name as string,
      updated,
      date: checked.row.delivery_date,
      window: checked.row.delivery_window,
      address: checked.row.delivery_address,
      buy: gear?.short || undefined,
    }),
    url: "/rentals/dashboard?tab=bookings",
    tag: `tote-details-${b.id as string}`,
  });
  return { ok: true, deliveryDate: checked.row.delivery_date, pickupDate: checked.row.pickup_date };
}


/** The rental agreement signed for this booking, with the signature. */
export async function getSignedAgreement(
  slug: string,
  token: string,
): Promise<{ business: CustomerBooking["business"]; doc: AgreementDoc; signedName: string; signedAt: string; rental: string } | null> {
  const c = await getCustomerBooking(slug, token);
  if (!c) return null;
  const { data } = await db()
    .from("tote_business_bookings")
    .select("agreement_doc, agreement_signed_name, agreement_signed_at")
    .eq("access_token", token)
    .maybeSingle();
  if (!data?.agreement_doc || !data.agreement_signed_at) return null;
  const b = c.booking;
  return {
    business: c.business,
    doc: data.agreement_doc as AgreementDoc,
    signedName: data.agreement_signed_name as string,
    signedAt: data.agreement_signed_at as string,
    rental: b.delivery_date
      ? `${b.package_name}, ${b.tote_count} totes, ${b.delivery_date} to ${b.pickup_date}, ${b.delivery_address}`
      : `${b.package_name}, ${b.tote_count} totes, ${b.duration_days} days (dates to be added)`,
  };
}

/**
 * A booking the business made for the customer (a phone call): they sign
 * the rental agreement from their booking page, their full name as the
 * signature, before they pay.
 */
export async function signToteAgreement(slug: string, token: string, name: string, agree: boolean): Promise<Result> {
  const tooMany = await limited("tote-sign-agreement", 20);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await bookingFor(slug, token);
  if (!found) return { ok: false, error: "We couldn't find this rental." };
  const { booking: b } = found;
  if (b.agreement_signed_at) return { ok: true };
  if (!b.agreement_doc || !["requested", "confirmed", "delivered"].includes(b.status as string)) return { ok: false, error: "There's nothing to sign on this rental." };
  if (agree !== true) return { ok: false, error: "Check the box to agree to the rental agreement." };
  const signature = (name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!validSignature(signature)) return { ok: false, error: "Type your full name to sign." };
  const ip = getClientIp(await headers());
  const { error } = await db()
    .from("tote_business_bookings")
    .update({ agreement_signed_name: signature, agreement_signed_at: new Date().toISOString(), agreement_signed_ip: ip ? ip.slice(0, 60) : null })
    .eq("id", b.id)
    .is("agreement_signed_at", null);
  if (error) return { ok: false, error: "We couldn't save your signature. Please try again." };
  return { ok: true };
}

/**
 * The customer's totes are packed and ready: tell the business, and ask the
 * customer for a review.
 */
export async function requestTotePickup(slug: string, token: string): Promise<Result<{ pickupRequestedAt: string }>> {
  const tooMany = await limited("tote-pickup-request", 10);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await bookingFor(slug, token);
  if (!found) return { ok: false, error: "We couldn't find this rental." };
  const { booking: b, biz } = found;
  if (b.pickup_requested_at) return { ok: true, pickupRequestedAt: b.pickup_requested_at as string };
  if (!canRequestPickup(b as unknown as RentalDates, usToday())) {
    return { ok: false, error: b.status === "requested" ? "Your rental isn't confirmed yet." : b.status === "confirmed" ? "Your totes haven't been dropped off yet." : "This rental is already finished." };
  }
  const now = new Date().toISOString();
  const { data: claimed } = await db()
    .from("tote_business_bookings")
    .update({ pickup_requested_at: now, updated_at: now })
    .eq("id", b.id)
    .is("pickup_requested_at", null)
    .select("id")
    .maybeSingle();
  if (claimed) {
    await endChanges(b.id as string).catch((err: unknown) => console.error("[ToteReviews] ending changes failed:", err));
    await emailPickupRequested(
      { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }) } as {
        name: string;
        slug: string;
        contact_email: string | null;
        contact_phone: string | null;
      },
      b as Parameters<typeof emailPickupRequested>[1],
    ).catch((err: unknown) => console.error("[ToteReviews] pickup email failed:", err));
    await pushToToteOwner(b.business_id as string, "pickup", {
      ...pickupPush({
        name: b.customer_name as string,
        totes: b.tote_count as number,
        date: b.pickup_date as string | null,
        window: b.pickup_window as string | null,
        address: ((b.pickup_address ?? b.delivery_address) as string | null) ?? null,
      }),
      url: "/rentals/dashboard?tab=bookings",
      tag: `tote-pickup-${b.id as string}`,
    });
    await sendReviewRequestOnce(b.id as string).catch((err: unknown) => console.error("[ToteReviews] review request failed:", err));
  }
  return { ok: true, pickupRequestedAt: now };
}

/** Leave (or change) the review for a rental. */
export async function submitToteReview(
  slug: string,
  token: string,
  input: { rating: number; name: string; body?: string; tags?: string[] },
): Promise<Result> {
  const tooMany = await limited("tote-review", 10);
  if (tooMany) return { ok: false, error: tooMany };
  const found = await bookingFor(slug, token);
  if (!found) return { ok: false, error: "We couldn't find this rental." };
  const { booking: b } = found;
  if (!canReview({ booking: { status: b.status as string, pickup_requested_at: b.pickup_requested_at as string | null } })) {
    return { ok: false, error: "You can leave a review once your totes are packed or picked up." };
  }
  const rating = Math.round(Number(input.rating));
  if (!(rating >= 1 && rating <= 5)) return { ok: false, error: "Pick a star rating." };
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return { ok: false, error: "Add the name to show with your review." };
  const body = (input.body ?? "").trim().slice(0, 1000) || null;
  const tags = cleanTags(input.tags, rating);
  const { data: earlier } = await db().from("tote_business_reviews").select("id").eq("booking_id", b.id).maybeSingle();
  const { error } = await db()
    .from("tote_business_reviews")
    .upsert(
      { business_id: b.business_id, booking_id: b.id, customer_name: name, rating, body, tags, updated_at: new Date().toISOString() },
      { onConflict: "booking_id" },
    );
  if (error) {
    console.error("[ToteReviews] save failed:", error.message);
    return { ok: false, error: "We couldn't save your review. Please try again." };
  }
  // Only the first time: an edit isn't news
  if (!earlier) {
    await pushToToteOwner(b.business_id as string, "review", {
      ...reviewPush({ name, rating, body }),
      url: "/rentals/dashboard?tab=reviews",
      tag: `tote-review-${b.id as string}`,
    });
  }
  return { ok: true };
}

// ── Owner ────────────────────────────────────────────────────────────────

async function myBusinessId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle();
  return (data?.id as string) ?? null;
}

export async function listMyReviews(): Promise<{ showOnSite: boolean; reviews: ToteReview[] }> {
  const id = await myBusinessId();
  if (!id) return { showOnSite: false, reviews: [] };
  const [{ data: biz, error: bizError }, { data: reviews, error }] = await Promise.all([
    db().from("tote_businesses").select("show_reviews").eq("id", id).single(),
    db().from("tote_business_reviews").select("id, booking_id, customer_name, rating, body, tags, shown, created_at").eq("business_id", id).order("created_at", { ascending: false }).limit(500),
  ]);
  // Not the same as having none
  if (bizError || error) throw new Error((bizError ?? error)!.message);
  return { showOnSite: biz?.show_reviews === true, reviews: (reviews ?? []) as ToteReview[] };
}

/** Show or hide reviews on the booking site altogether. */
export async function setShowReviewsOnSite(on: boolean): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { error } = await db().from("tote_businesses").update({ show_reviews: on === true, updated_at: new Date().toISOString() }).eq("id", id);
  return error ? { ok: false, error: "Couldn't save." } : { ok: true };
}

/** Show or hide one review on the booking site. */
export async function setReviewShown(reviewId: string, shown: boolean): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { data, error } = await db()
    .from("tote_business_reviews")
    .update({ shown: shown === true })
    .eq("id", reviewId)
    .eq("business_id", id)
    .select("id")
    .maybeSingle();
  return error || !data ? { ok: false, error: "Couldn't save." } : { ok: true };
}
