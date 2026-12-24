import Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { bookingStripe, businessStripeAccount } from "@/lib/server/tote-booking-payments";
import { emailDamageFailed, emailDamageNotice, emailDamageReceipt } from "@/lib/server/tote-business-emails";
import { resolveTerms, signedFeeCents } from "@/lib/tote-agreement";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { formatToteCode } from "@/lib/tote-codes";
import { bookingPhotos, photosById, type TotePhoto } from "@/lib/server/tote-photos";
import type { EmailPhoto } from "@/lib/server/tote-business-emails";

// ═══════════════════════════════════════════════════════════════════════════
// Damaged totes. Retiring a tote asks whether it was damaged and whether to
// charge the last customer who had it. The charge comes off the card saved
// at booking (setup_future_usage on the booking's checkout, on the
// business's own Stripe account), at the damaged-tote fee in the agreement
// that customer signed.
//
// The agreement promises notice before a card-on-file charge, so a charge is
// scheduled: the customer is emailed now and the hourly cron charges it
// DAMAGE_NOTICE_HOURS later, unless the business calls it off first.
// ═══════════════════════════════════════════════════════════════════════════

export const DAMAGE_NOTICE_HOURS = 48;

const db = () => getServiceClient();

export interface DamageCandidate {
  bookingId: string;
  firstName: string;
  lastName: string;
  customerName: string;
  /** The damaged-tote fee in the agreement they signed (else the business's current one) */
  feeCents: number;
  /** Paid by card at booking: there's a card on file to charge */
  cardOnFile: boolean;
}

/** "Pat Q. Doe" → ["Pat", "Q. Doe"] */
export function splitName(name: string): [string, string] {
  const parts = name.trim().split(/\s+/);
  return [parts[0] ?? "", parts.slice(1).join(" ")];
}

/** The last customer a tote went out to, and what a damage charge to them would be. */
export async function damageCandidate(businessId: string, toteId: string): Promise<DamageCandidate | null> {
  const { data: tote } = await db().from("totes").select("last_booking_id").eq("id", toteId).eq("business_id", businessId).maybeSingle();
  const bookingId = tote?.last_booking_id as string | null;
  if (!bookingId) return null;
  const [{ data: b }, { data: biz }] = await Promise.all([
    db().from("tote_business_bookings").select("customer_name, payment_status, stripe_payment_intent_id, agreement_doc").eq("id", bookingId).eq("business_id", businessId).maybeSingle(),
    db().from("tote_businesses").select("agreement_terms").eq("id", businessId).maybeSingle(),
  ]);
  if (!b) return null;
  const [firstName, lastName] = splitName(b.customer_name as string);
  return {
    bookingId,
    firstName,
    lastName,
    customerName: b.customer_name as string,
    feeCents: signedFeeCents(b.agreement_doc, "Damaged tote") ?? resolveTerms(biz?.agreement_terms).damaged_tote_cents,
    cardOnFile: !!b.stripe_payment_intent_id && (b.payment_status === "paid" || b.payment_status === "refunded"),
  };
}

type BizEmailRow = { plan: ToteBusinessPlan; name: string; city: string | null; slug: string; logo_url: string | null; contact_email: string | null; contact_phone: string | null };
async function bizForEmail(businessId: string) {
  const { data } = await db().from("tote_businesses").select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone").eq("id", businessId).maybeSingle();
  if (!data) return null;
  const b = data as BizEmailRow;
  return { ...b, name: displayName(b) };
}

/** The customer and card behind a booking's payment, on the business's account. */
async function savedCard(stripe: Stripe, account: string, piId: string): Promise<{ customer: string; paymentMethod: string; last4: string | null } | null> {
  const pi = await stripe.paymentIntents.retrieve(piId, { expand: ["payment_method"] }, { stripeAccount: account });
  const customer = typeof pi.customer === "string" ? pi.customer : (pi.customer?.id ?? null);
  const pm = pi.payment_method;
  const paymentMethod = typeof pm === "string" ? pm : (pm?.id ?? null);
  if (!customer || !paymentMethod) return null;
  const last4 = pm && typeof pm !== "string" ? (pm.card?.last4 ?? null) : null;
  return { customer, paymentMethod, last4 };
}

/** For the customer's emails: the damage photos, plus the tote going out to them when we have it. Links last a year. */
export async function emailPhotos(
  businessId: string,
  toteId: string,
  bookingId: string | null,
  photoIds: string[],
): Promise<{ before: EmailPhoto | null; damage: EmailPhoto[] }> {
  const YEAR = 365 * 86400;
  const [damage, { out }] = await Promise.all([photosById(businessId, toteId, photoIds, YEAR), bookingPhotos(toteId, bookingId)]);
  // bookingPhotos links last an hour: re-sign the "before" photo for a year
  const before = out && !damage.some((d) => d.id === out.id) ? ((await photosById(businessId, toteId, [out.id], YEAR))[0] ?? null) : null;
  const pick = (p: TotePhoto): EmailPhoto => ({ url: p.url, at: photoTime(p.createdAt) });
  return { before: before ? pick(before) : null, damage: damage.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(pick) };
}

/** When a photo was taken (our server's clock, not the phone's), for the customer. */
export const photoTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" });

const chargeDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Chicago" });

/**
 * Record a damaged tote. charge: schedule the fee to the last customer's card
 * on file and email them notice. Returns what happened, for the owner.
 */
export async function recordDamage(
  businessId: string,
  toteId: string,
  toteCode: string,
  charge: boolean,
  photoIds: string[] = [],
): Promise<{ status: "scheduled" | "not_charged"; chargeAfter: string | null; customerName: string | null }> {
  const c = await damageCandidate(businessId, toteId);
  const base = { business_id: businessId, tote_id: toteId, booking_id: c?.bookingId ?? null, customer_name: c?.customerName ?? null, photo_ids: photoIds };
  if (!charge || !c || !c.cardOnFile || c.feeCents < 50) {
    await db().from("tote_damage_charges").upsert({ ...base, amount_cents: 0, status: "not_charged" }, { onConflict: "tote_id" });
    return { status: "not_charged", chargeAfter: null, customerName: c?.customerName ?? null };
  }
  const chargeAfter = new Date(Date.now() + DAMAGE_NOTICE_HOURS * 3600_000).toISOString();
  const { error } = await db()
    .from("tote_damage_charges")
    .upsert({ ...base, amount_cents: c.feeCents, status: "scheduled", charge_after: chargeAfter }, { onConflict: "tote_id" });
  if (error) throw new Error(error.message);

  // Notice to the customer (the agreement's promise): best effort, the
  // charge waits either way and the owner sees it scheduled.
  try {
    const [{ data: b }, biz] = await Promise.all([
      db().from("tote_business_bookings").select("customer_email, access_token, stripe_payment_intent_id").eq("id", c.bookingId).maybeSingle(),
      bizForEmail(businessId),
    ]);
    const stripe = bookingStripe();
    const account = await businessStripeAccount(businessId);
    const card = stripe && account && b?.stripe_payment_intent_id ? await savedCard(stripe, account, b.stripe_payment_intent_id as string).catch(() => null) : null;
    if (b && biz) {
      await emailDamageNotice(biz, {
        customer_name: c.customerName,
        customer_email: b.customer_email as string,
        access_token: b.access_token as string | null,
        amount_cents: c.feeCents,
        tote_code: formatToteCode(toteCode),
        charge_on: chargeDate(chargeAfter),
        card_last4: card?.last4 ?? null,
        photos: await emailPhotos(businessId, toteId, c.bookingId, photoIds),
      });
    }
  } catch (err) {
    console.error("[ToteDamage] notice failed:", err);
  }
  return { status: "scheduled", chargeAfter, customerName: c.customerName };
}

/** The business calls off a scheduled charge (before it runs). */
export async function cancelDamageCharge(businessId: string, chargeId: string): Promise<boolean> {
  const { data } = await db()
    .from("tote_damage_charges")
    .update({ status: "cancelled" })
    .eq("id", chargeId)
    .eq("business_id", businessId)
    .eq("status", "scheduled")
    .select("id")
    .maybeSingle();
  return !!data;
}

/**
 * The hourly pass: charge every scheduled damage fee whose notice period is
 * up. Safe to re-run: each charge's PaymentIntent is created with an
 * idempotency key, so a repeat run returns the same payment.
 */
export async function processDueDamageCharges(): Promise<{ charged: number; failed: number }> {
  const stripe = bookingStripe();
  if (!stripe) return { charged: 0, failed: 0 };
  const { data: due } = await db()
    .from("tote_damage_charges")
    .select("id, business_id, tote_id, booking_id, customer_name, amount_cents, photo_ids")
    .eq("status", "scheduled")
    .lte("charge_after", new Date().toISOString())
    .limit(100);
  let charged = 0;
  let failed = 0;
  for (const row of due ?? []) {
    const ok = await chargeOne(stripe, row as DueRow).catch((err: unknown) => {
      console.error("[ToteDamage] charge errored:", err);
      return false;
    });
    if (ok) charged++;
    else failed++;
  }
  return { charged, failed };
}

type DueRow = { id: string; business_id: string; tote_id: string; booking_id: string | null; customer_name: string | null; amount_cents: number; photo_ids: string[] | null };

async function chargeOne(stripe: Stripe, row: DueRow): Promise<boolean> {
  const [{ data: b }, { data: tote }, biz, account] = await Promise.all([
    row.booking_id
      ? db().from("tote_business_bookings").select("customer_name, customer_email, stripe_payment_intent_id").eq("id", row.booking_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db().from("totes").select("code").eq("id", row.tote_id).maybeSingle(),
    bizForEmail(row.business_id),
    businessStripeAccount(row.business_id),
  ]);
  const email = {
    customer_name: (b?.customer_name as string | undefined) ?? row.customer_name ?? "Customer",
    customer_email: (b?.customer_email as string | undefined) ?? "",
    amount_cents: row.amount_cents,
    tote_code: tote?.code ? formatToteCode(tote.code as string) : "",
  };
  const fail = async (reason: string) => {
    await db().from("tote_damage_charges").update({ status: "failed", failure_reason: reason.slice(0, 300) }).eq("id", row.id).eq("status", "scheduled");
    if (biz) await emailDamageFailed(biz, { ...email, reason }).catch(() => {});
    return false;
  };
  if (!b?.stripe_payment_intent_id || !account) return fail("there's no card on file for this booking.");
  const card = await savedCard(stripe, account, b.stripe_payment_intent_id as string).catch(() => null);
  if (!card) return fail("the card from the booking wasn't saved.");
  let pi: Stripe.PaymentIntent;
  try {
    pi = await stripe.paymentIntents.create(
      {
        amount: row.amount_cents,
        currency: "usd",
        customer: card.customer,
        payment_method: card.paymentMethod,
        off_session: true,
        confirm: true,
        description: `Damaged tote ${email.tote_code}`.trim(),
        metadata: { type: "tote_damage", damageChargeId: row.id, bookingId: row.booking_id ?? "" },
      },
      { stripeAccount: account, idempotencyKey: `tote-damage-${row.id}` },
    );
  } catch (err) {
    const msg = err instanceof Stripe.errors.StripeCardError ? (err.message ?? "the card was declined.") : "the payment didn't go through.";
    return fail(msg);
  }
  if (pi.status !== "succeeded") return fail("the bank asked the customer to approve it, so it couldn't be charged automatically.");
  const { data: done } = await db()
    .from("tote_damage_charges")
    .update({ status: "charged", charged_at: new Date().toISOString(), stripe_payment_intent_id: pi.id })
    .eq("id", row.id)
    .eq("status", "scheduled")
    .select("id")
    .maybeSingle();
  // Only the run that flipped it sends the receipt.
  if (done && biz && email.customer_email) {
    const photos = await emailPhotos(row.business_id, row.tote_id, row.booking_id, row.photo_ids ?? []).catch(() => ({ before: null, damage: [] }));
    await emailDamageReceipt(biz, { ...email, photos }).catch(() => {});
  }
  return true;
}
