// Shared rules for tote rental customer pages (used by server actions and pages).

/** Reviews are for rentals that happened: delivered, picked up, or packed and waiting. */
export function canReview(c: { booking: { status: string; pickup_requested_at: string | null } }): boolean {
  return c.booking.status === "delivered" || c.booking.status === "returned" || (c.booking.status !== "cancelled" && !!c.booking.pickup_requested_at);
}

/** The customer can say they're ready for pickup once the rental is confirmed, until it's picked up. */
export function canRequestPickup(status: string): boolean {
  return status === "confirmed" || status === "delivered";
}

// ── Quick tags ───────────────────────────────────────────────────────────
// One-tap tags above the comment box, like store reviews. Happy customers
// (4–5 stars) pick what went well; the rest pick what could be better.

export const PRAISE_TAGS = {
  on_time: "On time",
  clean: "Clean totes",
  fast: "Fast",
  friendly: "Friendly",
  easy_booking: "Easy booking",
  sturdy: "Sturdy totes",
  easy_pickup: "Easy pickup",
  value: "Great value",
} as const;

export const FIX_TAGS = {
  late: "Running late",
  not_clean: "Totes not clean",
  damaged: "Damaged totes",
  hard_to_reach: "Hard to reach",
  pickup_trouble: "Pickup trouble",
  pricey: "Pricey",
} as const;

const ALL_TAGS: Record<string, string> = { ...PRAISE_TAGS, ...FIX_TAGS };

/** The tags offered for a star rating. */
export function tagsFor(rating: number): Record<string, string> {
  return rating >= 4 ? PRAISE_TAGS : FIX_TAGS;
}

export function tagLabel(key: string): string | null {
  return ALL_TAGS[key] ?? null;
}

export function isPraiseTag(key: string): boolean {
  return key in PRAISE_TAGS;
}

/** Only known tags that fit the rating, each once, at most 8. */
export function cleanTags(tags: unknown, rating: number): string[] {
  if (!Array.isArray(tags)) return [];
  const offered = tagsFor(rating);
  return [...new Set(tags.filter((t): t is string => typeof t === "string" && t in offered))].slice(0, 8);
}

/** Customers to ask by hand: picked up in the last 45 days, no review yet, and a way to reach them. Newest first. */
export function toAsk<B extends { id: string; status: string; pickup_date: string | null; customer_phone: string | null; customer_email: string }>(bookings: B[], reviewed: Set<string>, today: string): B[] {
  const from = new Date(`${today}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 45);
  const since = from.toISOString().slice(0, 10);
  return bookings
    .filter((b) => b.status === "returned" && !reviewed.has(b.id) && !!b.pickup_date && b.pickup_date >= since && !!(b.customer_phone || b.customer_email))
    .sort((a, b) => b.pickup_date!.localeCompare(a.pickup_date!));
}
