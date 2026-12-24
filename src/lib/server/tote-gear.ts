// The "buy this" note for a booking, for the owner's email and notification.

import { getServiceClient } from "@/lib/supabase-server";
import { readExtras } from "@/lib/tote-extras";
import { gearNote, gearShort, gearText, type GearBooking } from "@/lib/tote-gear";

const COLUMNS = "id, status, payment_status, delivery_date, pickup_date, dolly_count, extras, needs_approval_at, approved_at, created_at";
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** What to buy for a booking (null: nothing). A failed look-up is null too: it never stops a booking. */
export async function gearToBuy(businessId: string, bookingId: string): Promise<{ note: string; short: string } | null> {
  try {
    const db = getServiceClient();
    const [{ data: biz }, { data: b }] = await Promise.all([
      db.from("tote_businesses").select("rental_dolly_stock, extras").eq("id", businessId).single(),
      db.from("tote_business_bookings").select(COLUMNS).eq("id", bookingId).maybeSingle(),
    ]);
    const booking = b as GearBooking | null;
    if (!biz || !booking?.delivery_date || !booking.pickup_date) return null;
    const owned = { dollies: (biz.rental_dolly_stock as number | null) ?? null, extras: readExtras(biz.extras) };
    if (owned.dollies === null && !owned.extras.some((x) => x.stock !== undefined)) return null;
    const { data: others } = await db
      .from("tote_business_bookings")
      .select(COLUMNS)
      .eq("business_id", businessId)
      .eq("is_seed", false)
      .in("status", ["requested", "confirmed", "delivered"])
      .lte("delivery_date", booking.pickup_date)
      .gte("pickup_date", booking.delivery_date);
    const short = gearShort(booking, (others ?? []) as GearBooking[], owned);
    return short.length ? { note: gearNote(short, day(booking.delivery_date)), short: `Buy ${gearText(short)} by ${day(booking.delivery_date)}` } : null;
  } catch (err) {
    console.error("[ToteGear] check failed:", err);
    return null;
  }
}
