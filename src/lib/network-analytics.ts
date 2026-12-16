import type { BookingSource } from "@/lib/booking-source";

// The network dashboard's numbers: bookings week by week, growth against the
// month before, where the bookings came from, and which markets lead. Pure,
// so it's tested without a database.

export interface AnalyticsBooking {
  business_id: string;
  price_cents: number | null;
  created_at: string;
  source: string | null;
  source_detail: string | null;
}

export interface AnalyticsLocation {
  id: string;
  name: string;
  joinedAt: string | null;
}

export interface NetworkAnalytics {
  /** Oldest first: 12 weeks, the last one ending today */
  weeks: { start: string; bookings: number; cents: number }[];
  growth: { bookings: number; prevBookings: number; cents: number; prevCents: number; locations: number; prevLocations: number };
  /** Last 90 days, biggest first. "unknown": booked before sources were tracked */
  sources: { source: BookingSource | "unknown"; bookings: number; cents: number }[];
  /** The campaigns and sites behind them, last 90 days */
  details: { source: BookingSource; detail: string; bookings: number }[];
  /** Last 90 days, biggest first */
  markets: { id: string; name: string; bookings: number; cents: number; topSource: BookingSource | null }[];
}

const DAY = 86_400_000;
export const ANALYTICS_DAYS = 90;

export function networkAnalytics(bookings: AnalyticsBooking[], locations: AnalyticsLocation[], now = Date.now()): NetworkAnalytics {
  const joined = new Map(locations.map((l) => [l.id, l.joinedAt ? Date.parse(l.joinedAt) : 0]));
  // Network bookings only: from each location's join date on.
  const rows = bookings
    .map((b) => ({ ...b, at: Date.parse(b.created_at), cents: b.price_cents ?? 0 }))
    .filter((b) => joined.has(b.business_id) && b.at >= (joined.get(b.business_id) ?? 0) && b.at <= now);

  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = now - (12 - i) * 7 * DAY;
    const end = start + 7 * DAY;
    const inWeek = rows.filter((b) => b.at > start && b.at <= end);
    return { start: new Date(start + DAY).toISOString().slice(0, 10), bookings: inWeek.length, cents: inWeek.reduce((n, b) => n + b.cents, 0) };
  });

  const window = (from: number, to: number) => rows.filter((b) => b.at > now - from * DAY && b.at <= now - to * DAY);
  const last = window(30, 0);
  const prev = window(60, 30);
  const sum = (r: typeof rows) => r.reduce((n, b) => n + b.cents, 0);
  const liveBy = (t: number) => locations.filter((l) => l.joinedAt && Date.parse(l.joinedAt) <= t).length;

  const recent = window(ANALYTICS_DAYS, 0);
  const bySource = new Map<string, { bookings: number; cents: number }>();
  const byDetail = new Map<string, { source: BookingSource; detail: string; bookings: number }>();
  const byMarket = new Map<string, { bookings: number; cents: number; sources: Map<string, number> }>();
  for (const b of recent) {
    const src = (b.source as BookingSource | null) ?? "unknown";
    const s = bySource.get(src) ?? { bookings: 0, cents: 0 };
    s.bookings++;
    s.cents += b.cents;
    bySource.set(src, s);
    if (b.source && b.source_detail) {
      const key = `${b.source}|${b.source_detail}`;
      const d = byDetail.get(key) ?? { source: b.source as BookingSource, detail: b.source_detail, bookings: 0 };
      d.bookings++;
      byDetail.set(key, d);
    }
    const m = byMarket.get(b.business_id) ?? { bookings: 0, cents: 0, sources: new Map() };
    m.bookings++;
    m.cents += b.cents;
    if (b.source) m.sources.set(b.source, (m.sources.get(b.source) ?? 0) + 1);
    byMarket.set(b.business_id, m);
  }
  const top = (m: Map<string, number>) => ([...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] as BookingSource | undefined) ?? null;

  return {
    weeks,
    growth: { bookings: last.length, prevBookings: prev.length, cents: sum(last), prevCents: sum(prev), locations: liveBy(now), prevLocations: liveBy(now - 30 * DAY) },
    sources: [...bySource.entries()].map(([source, v]) => ({ source: source as BookingSource | "unknown", ...v })).sort((a, b) => b.bookings - a.bookings || b.cents - a.cents),
    details: [...byDetail.values()].sort((a, b) => b.bookings - a.bookings).slice(0, 8),
    markets: locations
      .map((l) => {
        const m = byMarket.get(l.id);
        return { id: l.id, name: l.name, bookings: m?.bookings ?? 0, cents: m?.cents ?? 0, topSource: m ? top(m.sources) : null };
      })
      .sort((a, b) => b.bookings - a.bookings || b.cents - a.cents),
  };
}

/** +25% / −10% / new / — */
export function changeLabel(now: number, before: number): string {
  if (before === 0) return now > 0 ? "new" : "—";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "flat" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}
