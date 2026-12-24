// The Totes area's lists: who has totes and when they're due back, and what's
// on the shelf by kind. Pure, so the grouping can be tested without the screen.

export interface ShelfTote {
  id: string;
  code: string;
  label: string | null;
  status: "available" | "out" | "retired";
  booking_id: string | null;
  booking_customer: string | null;
}

export interface OutGroup<T> {
  /** The booking, or "" for totes out without one */
  id: string;
  customer: string | null;
  due: string | null;
  totes: T[];
}

/** Totes out, one group per booking: soonest due back first, no date last */
export function outByBooking<T extends ShelfTote>(totes: T[], bookings: { id: string; pickup_date: string | null }[]): OutGroup<T>[] {
  const due = new Map(bookings.map((b) => [b.id, b.pickup_date]));
  const groups = new Map<string, OutGroup<T>>();
  for (const t of totes) {
    if (t.status !== "out") continue;
    const id = t.booking_id ?? "";
    const g = groups.get(id);
    if (g) g.totes.push(t);
    else groups.set(id, { id, customer: t.booking_customer, due: due.get(id) ?? null, totes: [t] });
  }
  return [...groups.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}

/** Totes on the shelf by name, most first; ones without a name last */
export function shelfByKind<T extends ShelfTote>(totes: T[]): { label: string; totes: T[] }[] {
  const kinds = new Map<string, T[]>();
  for (const t of totes) {
    if (t.status !== "available") continue;
    const k = t.label ?? "";
    kinds.set(k, [...(kinds.get(k) ?? []), t]);
  }
  return [...kinds].map(([label, list]) => ({ label, totes: list })).sort((a, b) => Number(!a.label) - Number(!b.label) || b.totes.length - a.totes.length || a.label.localeCompare(b.label));
}

/** By ID ("k7pq-2d9" or part of it), name or customer. Retired ones too: a label still turns up. */
export function findTotes<T extends ShelfTote>(totes: T[], query: string): T[] {
  const text = query.trim().toUpperCase();
  const code = text.replace(/[\s-]/g, "");
  if (!code) return [];
  return totes.filter((t) => t.code.includes(code) || (t.label ?? "").toUpperCase().includes(text) || (t.booking_customer ?? "").toUpperCase().includes(text));
}
