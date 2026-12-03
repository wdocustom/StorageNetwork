// Shared rules for tote rental customer pages (used by server actions and pages).

/** Reviews are for rentals that happened: delivered, picked up, or packed and waiting. */
export function canReview(c: { booking: { status: string; pickup_requested_at: string | null } }): boolean {
  return c.booking.status === "delivered" || c.booking.status === "returned" || (c.booking.status !== "cancelled" && !!c.booking.pickup_requested_at);
}

/** The customer can say they're ready for pickup once the rental is confirmed, until it's picked up. */
export function canRequestPickup(status: string): boolean {
  return status === "confirmed" || status === "delivered";
}
