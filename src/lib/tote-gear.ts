// Dollies and counted extras (a hand truck): what a booking needs beyond what
// the business owns. Being short never holds a booking up; the owner is told
// what to buy, and by when. Totes are separate: short on those, a booking
// waits for the owner's OK.

import type { ToteExtra } from "@/lib/tote-extras";

export interface GearBooking {
  id: string;
  status: string;
  payment_status?: string | null;
  delivery_date: string | null;
  pickup_date: string | null;
  dolly_count?: number | null;
  extras?: { id?: string; name: string; qty: number }[] | null;
  needs_approval_at?: string | null;
  approved_at?: string | null;
  created_at: string;
}

export interface GearShort {
  one: string;
  many: string;
  qty: number;
}

const key = (s: string) => s.trim().toLowerCase();
/** How many of an extra a booking has: by id, or by name on bookings from before ids were kept */
const countOf = (b: GearBooking, x: ToteExtra) =>
  (b.extras ?? []).filter((l) => (l.id ? l.id === x.id : key(l.name) === key(x.name))).reduce((n, l) => n + l.qty, 0);

/** Its gear is spoken for. Unpaid checkouts and requests still waiting on an OK don't count. */
const holdsGear = (b: GearBooking) =>
  ["requested", "confirmed", "delivered"].includes(b.status) && b.payment_status !== "pending" && (!b.needs_approval_at || !!b.approved_at) && !!b.delivery_date && !!b.pickup_date;

const addDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * What this booking is short, on its worst day. Earlier bookings have first
 * claim, so each missing item shows on one booking: the one that needs it.
 */
export function gearShort(b: GearBooking, all: GearBooking[], owned: { dollies: number | null; extras: ToteExtra[] }): GearShort[] {
  if (!b.delivery_date || !b.pickup_date) return [];
  const [from, to] = [b.delivery_date, b.pickup_date];
  const first = all.filter(
    (o) =>
      o.id !== b.id &&
      holdsGear(o) &&
      o.delivery_date! <= to &&
      o.pickup_date! >= from &&
      (Date.parse(o.created_at) - Date.parse(b.created_at) || o.id.localeCompare(b.id)) < 0,
  );
  const short = (have: number, need: (x: GearBooking) => number) => {
    const mine = need(b);
    if (!mine) return 0;
    let peak = 0;
    for (let d = from; d <= to; d = addDay(d)) {
      peak = Math.max(peak, first.reduce((n, o) => n + (o.delivery_date! <= d && o.pickup_date! >= d ? need(o) : 0), 0));
    }
    return Math.min(mine, Math.max(0, peak + mine - have));
  };
  const out: GearShort[] = [];
  if (owned.dollies !== null) out.push({ one: "dolly", many: "dollies", qty: short(owned.dollies, (x) => x.dolly_count ?? 0) });
  for (const x of owned.extras) {
    // Dolly extras are counted with the dollies
    if (x.stock === undefined || x.adds_dollies) continue;
    const one = x.name.charAt(0).toLowerCase() + x.name.slice(1);
    out.push({ one, many: /s$/i.test(one) ? one : `${one}s`, qty: short(x.stock, (o) => countOf(o, x)) });
  }
  return out.filter((s) => s.qty > 0);
}

const and = (l: string[]) => (l.length < 3 ? l.join(" and ") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
/** "1 more hand truck and 2 more dollies"; empty when nothing's short */
export const gearText = (short: GearShort[]) => and(short.map((s) => `${s.qty} more ${s.qty === 1 ? s.one : s.many}`));

/** The note to the owner: what to buy, and by when. */
export function gearNote(short: GearShort[], by: string): string {
  if (!short.length) return "";
  const them = short.length > 1 || short[0].qty > 1 ? "them" : "it";
  return `You need ${gearText(short)} for this booking. Buy ${them} by ${by} to complete it.`;
}
