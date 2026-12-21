// ═══════════════════════════════════════════════════════════════════════════
// A tote rental business's numbers for a period, and running totals: what
// success stories are built from. Pure; the snapshot job fetches the rows.
//
// Bookings count once confirmed (confirmed, delivered or returned); requests
// are everything asked for that wasn't cancelled. Revenue is what those
// bookings were booked at. Where a booking came from: its source, or
// "realtor" when it used a realtor contact's discount code, else "direct".
// ═══════════════════════════════════════════════════════════════════════════

export interface SnapshotRows {
  bookings: { created_at: string; status: string; price_cents: number | null; source: string | null; discount_code: string | null }[];
  reviews: { created_at: string; rating: number }[];
  messages: { created_at: string }[];
  contacts: { created_at: string; updated_at: string; kind: string; stage: string; discount_code: string | null }[];
  visits: { day: string; source: string }[];
  maxLeads: { created_at: string; kind: string; status: string; status_at: string | null }[];
}

export interface PeriodNumbers {
  visitors: number;
  visitsBySource: Record<string, number>;
  requests: number;
  bookings: number;
  bookedCents: number;
  bookingsBySource: Record<string, number>;
  reviews: number;
  avgRating: number | null;
  messages: number;
  contactsAdded: number;
  maxLeads: Record<string, number>;
  maxContacted: number;
  maxConverted: number;
}

export interface SnapshotMetrics {
  period: PeriodNumbers;
  totals: PeriodNumbers & { realtors: number; partners: number };
}

const CONFIRMED = new Set(["confirmed", "delivered", "returned"]);
const bump = (m: Record<string, number>, k: string) => (m[k] = (m[k] ?? 0) + 1);

/** Bookings that used a realtor contact's code came from that realtor */
export function bookingSource(b: SnapshotRows["bookings"][number], realtorCodes: Set<string>): string {
  if (b.source) return b.source;
  if (b.discount_code && realtorCodes.has(b.discount_code.toUpperCase())) return "realtor";
  return "direct";
}

/** Numbers for rows dated in [from, to): ISO strings or YYYY-MM-DD */
function numbers(rows: SnapshotRows, from: string, to: string, realtorCodes: Set<string>): PeriodNumbers {
  const inside = (t: string | null | undefined) => !!t && t >= from && t < to;
  const n: PeriodNumbers = {
    visitors: 0,
    visitsBySource: {},
    requests: 0,
    bookings: 0,
    bookedCents: 0,
    bookingsBySource: {},
    reviews: 0,
    avgRating: null,
    messages: 0,
    contactsAdded: 0,
    maxLeads: {},
    maxContacted: 0,
    maxConverted: 0,
  };
  for (const v of rows.visits)
    if (inside(v.day)) {
      n.visitors++;
      bump(n.visitsBySource, v.source);
    }
  for (const b of rows.bookings) {
    if (!inside(b.created_at)) continue;
    if (b.status !== "cancelled") n.requests++;
    if (CONFIRMED.has(b.status)) {
      n.bookings++;
      n.bookedCents += b.price_cents ?? 0;
      bump(n.bookingsBySource, bookingSource(b, realtorCodes));
    }
  }
  let stars = 0;
  for (const r of rows.reviews)
    if (inside(r.created_at)) {
      n.reviews++;
      stars += r.rating;
    }
  n.avgRating = n.reviews ? Math.round((stars / n.reviews) * 10) / 10 : null;
  n.messages = rows.messages.filter((m) => inside(m.created_at)).length;
  n.contactsAdded = rows.contacts.filter((c) => inside(c.created_at)).length;
  for (const l of rows.maxLeads) {
    if (inside(l.created_at)) bump(n.maxLeads, l.kind);
    if (inside(l.status_at) && l.status === "contacted") n.maxContacted++;
    if (inside(l.status_at) && l.status === "converted") n.maxConverted++;
  }
  return n;
}

/** The period [from, to) and everything up to `to` */
export function snapshotMetrics(rows: SnapshotRows, from: string, to: string): SnapshotMetrics {
  const realtorCodes = new Set(rows.contacts.filter((c) => c.kind === "realtor" && c.discount_code).map((c) => c.discount_code!.toUpperCase()));
  const upTo = rows.contacts.filter((c) => c.created_at < to);
  return {
    period: numbers(rows, from, to, realtorCodes),
    totals: {
      ...numbers(rows, "0000", to, realtorCodes),
      realtors: upTo.filter((c) => c.kind === "realtor").length,
      partners: upTo.filter((c) => c.stage === "partner").length,
    },
  };
}

/** The last full Monday-to-Sunday week (UTC) before `now`: [start, end) as YYYY-MM-DD */
export function lastFullWeek(now: Date): { start: string; end: string } {
  const day = (now.getUTCDay() + 6) % 7; // Monday = 0
  const thisMonday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day);
  const d = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { start: d(thisMonday - 7 * 86400000), end: d(thisMonday) };
}
