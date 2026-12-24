// The "buy this" note for a booking, for the owner's email and notification,
// and the email asking a customer if they're ready for an early pickup.

import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { emailEarlyPickup } from "@/lib/server/tote-business-emails";
import { readExtras } from "@/lib/tote-extras";
import { earlyNote, earlyPickups, gearNote, gearShort, gearText, type GearBooking } from "@/lib/tote-gear";

const COLUMNS = "id, customer_name, status, payment_status, delivery_date, pickup_date, tote_count, dolly_count, extras, needs_approval_at, approved_at, created_at";
type Row = GearBooking & { customer_name: string };
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * What to buy for a booking, and who could be ready early instead (null: it has
 * all it needs). `note` and `short` are empty when only totes are short. A
 * failed look-up is null too: it never stops a booking.
 */
export async function gearToBuy(businessId: string, bookingId: string): Promise<{ note: string; short: string; early: string } | null> {
  try {
    const db = getServiceClient();
    const [{ data: biz }, { data: b }] = await Promise.all([
      db.from("tote_businesses").select("rental_tote_stock, rental_dolly_stock, extras").eq("id", businessId).single(),
      db.from("tote_business_bookings").select(COLUMNS).eq("id", bookingId).maybeSingle(),
    ]);
    const booking = b as Row | null;
    if (!biz || !booking?.delivery_date || !booking.pickup_date) return null;
    const owned = { totes: (biz.rental_tote_stock as number | null) ?? null, dollies: (biz.rental_dolly_stock as number | null) ?? null, extras: readExtras(biz.extras) };
    if (owned.totes === null && owned.dollies === null && !owned.extras.some((x) => x.stock !== undefined)) return null;
    const { data: others } = await db
      .from("tote_business_bookings")
      .select(COLUMNS)
      .eq("business_id", businessId)
      .eq("is_seed", false)
      .in("status", ["requested", "confirmed", "delivered"])
      .lte("delivery_date", booking.pickup_date)
      .gte("pickup_date", booking.delivery_date);
    const all = (others ?? []) as Row[];
    const short = gearShort(booking, all, owned);
    const { pickups, left } = earlyPickups(booking, all, owned);
    if (!short.length && !pickups.length) return null;
    return {
      note: gearNote(short, day(booking.delivery_date)),
      short: short.length ? `Buy ${gearText(short)} by ${day(booking.delivery_date)}` : "",
      early: earlyNote(pickups, left, day),
    };
  } catch (err) {
    console.error("[ToteGear] check failed:", err);
    return null;
  }
}

/**
 * Email a customer who has their totes: are you ready early? Their pickup day
 * stays as it is unless they tap "ready". Once per rental.
 */
export async function askEarlyPickup(businessId: string, bookingId: string): Promise<{ ok: true; askedAt: string } | { ok: false; error: string }> {
  const db = getServiceClient();
  const askedAt = new Date().toISOString();
  // Claimed first, so a double tap or the daily job can't send two
  const { data: b } = await db
    .from("tote_business_bookings")
    .update({ early_pickup_asked_at: askedAt })
    .eq("id", bookingId)
    .eq("business_id", businessId)
    .eq("status", "delivered")
    .is("pickup_requested_at", null)
    .is("early_pickup_asked_at", null)
    .select("id, access_token, package_name, tote_count, customer_name, customer_email, delivery_date, pickup_date")
    .maybeSingle();
  if (!b) return { ok: false, error: "They've already been asked, or don't have their totes right now. Refresh to see the latest." };
  const undo = () => db.from("tote_business_bookings").update({ early_pickup_asked_at: null }).eq("id", bookingId);
  const { data: biz } = await db.from("tote_businesses").select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone").eq("id", businessId).single();
  try {
    if (!biz) throw new Error("no business");
    await emailEarlyPickup(
      { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }) } as Parameters<typeof emailEarlyPickup>[0],
      b as Parameters<typeof emailEarlyPickup>[1],
    );
  } catch (err) {
    console.error("[ToteGear] early pickup email failed:", err);
    await undo();
    return { ok: false, error: "Couldn't send the email. Try again." };
  }
  return { ok: true, askedAt };
}

/** The daily job: for businesses that turned it on, ask customers whose pickup is close to a drop-off that's short. */
export async function askEarlyPickups(today: string): Promise<{ businesses: number; asked: number; errors: string[] }> {
  const db = getServiceClient();
  const plus = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const { data: on, error } = await db.from("tote_businesses").select("id, rental_tote_stock, rental_dolly_stock, extras").eq("auto_early_pickup", true).eq("status", "live").limit(1000);
  if (error) throw new Error(error.message);
  let asked = 0;
  const errors: string[] = [];
  for (const biz of on ?? []) {
    const { data: rows, error: rowsError } = await db
      .from("tote_business_bookings")
      .select(`${COLUMNS}, pickup_requested_at, early_pickup_asked_at`)
      .eq("business_id", biz.id)
      .eq("is_seed", false)
      .in("status", ["requested", "confirmed", "delivered"])
      .gte("pickup_date", today)
      .limit(1000);
    if (rowsError) {
      errors.push(`${biz.id}: ${rowsError.message}`);
      continue;
    }
    const all = (rows ?? []) as (Row & { pickup_requested_at: string | null; early_pickup_asked_at: string | null })[];
    const owned = { totes: biz.rental_tote_stock as number | null, dollies: biz.rental_dolly_stock as number | null, extras: readExtras(biz.extras) };
    const ask = new Set<string>();
    for (const b of all) {
      if (b.status === "delivered" || b.payment_status === "pending" || !b.delivery_date || b.delivery_date <= today || b.delivery_date > plus(3)) continue;
      for (const { booking: o } of earlyPickups(b, all, owned).pickups) if (o.status === "delivered" && !o.pickup_requested_at && !o.early_pickup_asked_at) ask.add(o.id);
    }
    for (const id of ask) {
      const res = await askEarlyPickup(biz.id as string, id);
      if (res.ok) asked++;
      else errors.push(`${id}: ${res.error}`);
    }
  }
  return { businesses: on?.length ?? 0, asked, errors };
}
