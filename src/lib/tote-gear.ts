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
  tote_count?: number | null;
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

export interface Owned {
  /** null: not counted */
  dollies: number | null;
  extras: ToteExtra[];
  totes?: number | null;
}
interface Item {
  one: string;
  many: string;
  have: number;
  need: (b: GearBooking) => number;
}

function itemsOf(owned: Owned, withTotes: boolean): Item[] {
  const out: Item[] = [];
  if (withTotes && typeof owned.totes === "number") out.push({ one: "tote", many: "totes", have: owned.totes, need: (b) => b.tote_count ?? 0 });
  if (owned.dollies !== null) out.push({ one: "dolly", many: "dollies", have: owned.dollies, need: (b) => b.dolly_count ?? 0 });
  for (const x of owned.extras) {
    // Dolly extras are counted with the dollies
    if (x.stock === undefined || x.adds_dollies) continue;
    const one = x.name.charAt(0).toLowerCase() + x.name.slice(1);
    out.push({ one, many: /s$/i.test(one) ? one : `${one}s`, have: x.stock, need: (b) => countOf(b, x) });
  }
  return out;
}

/** Rentals out at the same time with first claim: the earlier ones, or all of them for a request still waiting on an OK. */
function aheadOf(b: GearBooking, all: GearBooking[]): GearBooking[] {
  const waiting = !!b.needs_approval_at && !b.approved_at;
  return all.filter(
    (o) =>
      o.id !== b.id &&
      holdsGear(o) &&
      o.delivery_date! <= b.pickup_date! &&
      o.pickup_date! >= b.delivery_date! &&
      (waiting || (Date.parse(o.created_at) - Date.parse(b.created_at) || o.id.localeCompare(b.id)) < 0),
  );
}

/** Short on its worst day, never more than it needs */
function shortOn(b: GearBooking, ahead: GearBooking[], items: Item[]): GearShort[] {
  return items
    .map(({ one, many, have, need }) => {
      const mine = need(b);
      let peak = 0;
      for (let d = b.delivery_date!; mine && d <= b.pickup_date!; d = addDay(d)) {
        peak = Math.max(peak, ahead.reduce((n, o) => n + (o.delivery_date! <= d && o.pickup_date! >= d ? need(o) : 0), 0));
      }
      return { one, many, qty: Math.min(mine, Math.max(0, peak + mine - have)) };
    })
    .filter((s) => s.qty > 0);
}

/**
 * What this booking is short, totes aside. Earlier bookings have first
 * claim, so each missing item shows on one booking: the one that needs it.
 */
export function gearShort(b: GearBooking, all: GearBooking[], owned: Owned): GearShort[] {
  if (!b.delivery_date || !b.pickup_date) return [];
  return shortOn(b, aheadOf(b, all), itemsOf(owned, false));
}

/** A pickup this many days after a drop-off is close enough to ask about */
export const EARLY_DAYS = 3;

export interface EarlyPickup<B> {
  booking: B;
  /** What it brings back that this booking is short on: "30 totes and 1 dolly" */
  frees: string;
  sameDay: boolean;
}

/**
 * Rentals ending on this booking's drop-off day, or a few days after, that
 * have what it's short on (totes included). Soonest first, and only as many
 * as it takes. `left` is what's still missing with all of them back in time.
 */
export function earlyPickups<B extends GearBooking>(b: GearBooking, all: B[], owned: Owned): { pickups: EarlyPickup<B>[]; left: GearShort[] } {
  if (!b.delivery_date || !b.pickup_date) return { pickups: [], left: [] };
  const items = itemsOf(owned, true);
  let ahead = aheadOf(b, all) as B[];
  let left = shortOn(b, ahead, items);
  let last = b.delivery_date;
  for (let i = 0; i < EARLY_DAYS; i++) last = addDay(last);
  const pickups: EarlyPickup<B>[] = [];
  const near = ahead.filter((o) => o.delivery_date! < b.delivery_date! && o.pickup_date! <= last).sort((x, y) => x.pickup_date!.localeCompare(y.pickup_date!) || x.id.localeCompare(y.id));
  for (const o of near) {
    if (!left.length) break;
    const has = items.filter((it) => left.some((s) => s.one === it.one) && it.need(o) > 0);
    if (!has.length) continue;
    ahead = ahead.filter((x) => x.id !== o.id);
    left = shortOn(b, ahead, items);
    pickups.push({ booking: o, frees: and(has.map((it) => `${it.need(o)} ${it.need(o) === 1 ? it.one : it.many}`)), sameDay: o.pickup_date === b.delivery_date });
  }
  return { pickups, left };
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

/** For the owner's email: whose totes and gear could come back in time. Names, not promises. */
export function earlyNote(pickups: EarlyPickup<GearBooking & { customer_name: string }>[], left: GearShort[], day: (d: string) => string): string {
  if (!pickups.length) return "";
  const who = pickups.map((p) => `${p.booking.customer_name} has ${p.frees} due back ${p.sameDay ? "the same day" : day(p.booking.pickup_date!)}`);
  return `${and(who)}. ${left.length ? `With ${pickups.length === 1 ? "that" : "those"} back in time, you'd still need ${gearText(left)}.` : `Get ${pickups.length === 1 ? "that" : "those"} back before this drop-off and you have enough.`}`;
}
