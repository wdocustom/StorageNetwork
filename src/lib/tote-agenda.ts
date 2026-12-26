// Bookings as a to-do list: what each one needs next, grouped by when.
// Pure, so the grouping can be tested without the screen.

import type { BookingStatus } from "@/lib/tote-business";

export interface AgendaBooking {
  id: string;
  status: BookingStatus;
  delivery_date: string | null;
  pickup_date: string | null;
  delivery_window: string | null;
  pickup_window: string | null;
  delivery_address: string | null;
  delivery_zip: string | null;
  pickup_address: string | null;
  pickup_zip: string | null;
  pickup_requested_at: string | null;
  needs_approval_at?: string | null;
  approved_at?: string | null;
  created_at: string;
  changes?: { status: string }[];
}

export interface Stop {
  kind: "dropoff" | "pickup";
  date: string | null;
  window: string | null;
  address: string | null;
  zip: string | null;
}

export const isOpen = (b: Pick<AgendaBooking, "status">) => b.status === "requested" || b.status === "confirmed" || b.status === "delivered";
/** Asked for dates when totes were short: waits for the owner's OK */
export const needsOk = (b: Pick<AgendaBooking, "status" | "needs_approval_at" | "approved_at">) => b.status === "requested" && !!b.needs_approval_at && !b.approved_at;
/** The customer asked to change something, and the owner hasn't answered */
export const asksChange = (b: Pick<AgendaBooking, "status" | "changes">) => isOpen(b) && !!b.changes?.some((c) => c.status === "open");
/** The customer said they're packed */
export const isPacked = (b: Pick<AgendaBooking, "status" | "pickup_requested_at">) => !!b.pickup_requested_at && (b.status === "confirmed" || b.status === "delivered");

export function stopsOf(b: AgendaBooking): { dropoff: Stop; pickup: Stop } {
  return {
    dropoff: { kind: "dropoff", date: b.delivery_date, window: b.delivery_window, address: b.delivery_address, zip: b.delivery_zip },
    pickup: {
      kind: "pickup",
      date: b.pickup_date,
      window: b.pickup_window,
      address: b.pickup_address ?? b.delivery_address,
      zip: b.pickup_address ? b.pickup_zip : b.delivery_zip,
    },
  };
}

/** The next trip for this booking; null once it's finished */
export function nextStop(b: AgendaBooking): Stop | null {
  if (!isOpen(b)) return null;
  const s = stopsOf(b);
  return b.status === "delivered" || isPacked(b) ? s.pickup : s.dropoff;
}

/** Minutes into the day a time window starts, for sorting: "8–10am", "11–1pm", "Afternoon". No time: end of the day. */
export function windowStart(w: string | null): number {
  if (!w) return 24 * 60;
  const t = [...w.toLowerCase().matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/g)];
  if (!t.length) return /morning/i.test(w) ? 8 * 60 : /afternoon/i.test(w) ? 12 * 60 : /evening|night/i.test(w) ? 17 * 60 : 24 * 60;
  const h = Number(t[0][1]) % 12;
  let half = t[0][3];
  if (!half) {
    const end = t[1];
    // "11–1pm" starts in the morning; "5–7pm" doesn't
    half = !end?.[3] ? (h > 0 && h < 7 ? "pm" : "am") : end[3].startsWith("p") && Number(end[1]) % 12 < h ? "am" : end[3];
  }
  return (h + (half.startsWith("p") ? 12 : 0)) * 60 + Number(t[0][2] ?? 0);
}

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/** Trips on a day: drop-offs that are confirmed, and pickups still to come */
export function tripsOn<B extends AgendaBooking>(bookings: B[], day: string): { b: B; stop: Stop }[] {
  const out: { b: B; stop: Stop }[] = [];
  for (const b of bookings) {
    const s = stopsOf(b);
    if (b.status === "confirmed" && !isPacked(b) && b.delivery_date === day) out.push({ b, stop: s.dropoff });
    if ((b.status === "confirmed" || b.status === "delivered") && b.pickup_date === day) out.push({ b, stop: s.pickup });
  }
  return out.sort((x, y) => windowStart(x.stop.window) - windowStart(y.stop.window));
}

/** Today and the six days after it */
export const weekFrom = (today: string) => Array.from({ length: 7 }, (_, i) => addDays(today, i));

export type AgendaGroupId = "ok" | "new" | "overdue" | "today" | "tomorrow" | "week" | "later" | "waiting";
export const AGENDA_TITLE: Record<AgendaGroupId, string> = {
  ok: "Needs your OK",
  new: "New requests",
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "Next 7 days",
  later: "Later",
  waiting: "Waiting on the customer",
};
const ORDER = Object.keys(AGENDA_TITLE) as AgendaGroupId[];

export function agendaGroup(b: AgendaBooking, today: string): AgendaGroupId | null {
  if (!isOpen(b)) return null;
  if (needsOk(b) || asksChange(b)) return "ok";
  const stop = nextStop(b)!;
  if (b.status === "requested") return b.delivery_date && b.delivery_address ? "new" : "waiting";
  if (isPacked(b)) return stop.date && stop.date < today ? "overdue" : "today";
  if (!stop.date) return "waiting";
  if (stop.date < today) return "overdue";
  if (stop.date === today) return "today";
  if (stop.date === addDays(today, 1)) return "tomorrow";
  return stop.date <= addDays(today, 6) ? "week" : "later";
}

/** Every open booking once, under when it needs you. Soonest first; empty groups left out. */
export function agenda<B extends AgendaBooking>(bookings: B[], today: string): { id: AgendaGroupId; title: string; items: B[] }[] {
  const by = new Map<AgendaGroupId, B[]>();
  for (const b of bookings) {
    const g = agendaGroup(b, today);
    if (g) by.set(g, [...(by.get(g) ?? []), b]);
  }
  const when = (b: B) => nextStop(b)?.date ?? "9999";
  return ORDER.filter((id) => by.has(id)).map((id) => ({
    id,
    title: AGENDA_TITLE[id],
    items: by.get(id)!.sort((x, y) => when(x).localeCompare(when(y)) || windowStart(nextStop(x)!.window) - windowStart(nextStop(y)!.window) || x.created_at.localeCompare(y.created_at)),
  }));
}

/** One thing on a home tile. `n` is left out when it's a sentence. */
export interface TileLine {
  n?: number;
  text: string;
  urgent?: boolean;
}

/** The Bookings tile: what's waiting, most pressing first; otherwise the next trip */
export function bookingsTile(bookings: AgendaBooking[], today: string, dayName: (d: string) => string): TileLine[] {
  const count = (g: AgendaGroupId) => bookings.filter((b) => agendaGroup(b, today) === g).length;
  const [ok, overdue, fresh, now] = [count("ok"), count("overdue"), count("new"), count("today")];
  const lines: TileLine[] = [
    ...(ok ? [{ n: ok, text: ok === 1 ? "needs your OK" : "need your OK", urgent: true }] : []),
    ...(overdue ? [{ n: overdue, text: "overdue", urgent: true }] : []),
    ...(fresh ? [{ n: fresh, text: fresh === 1 ? "new request" : "new requests" }] : []),
    ...(now ? [{ n: now, text: now === 1 ? "stop today" : "stops today" }] : []),
  ].slice(0, 3);
  if (lines.length) return lines;
  const next = bookings
    .filter((b) => ["tomorrow", "week", "later"].includes(agendaGroup(b, today) ?? ""))
    .map((b) => nextStop(b)!)
    .sort((a, b) => a.date!.localeCompare(b.date!))[0];
  return [{ text: next ? `Next ${next.kind === "pickup" ? "pickup" : "drop-off"} ${dayName(next.date!)}` : "Nothing coming up" }];
}
