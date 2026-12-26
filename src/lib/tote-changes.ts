// The customer's rental page: what they can do when, and what they can ask
// the business to change. Shared by the page, its actions, the dashboard and
// the emails, so all of them say the same thing.

import { addDays } from "@/lib/tote-move-details";
import { closedReason, type BlockedRange } from "@/lib/tote-schedule";
import { readExtras } from "@/lib/tote-extras";
import { plannedWeekCents, resolveTerms } from "@/lib/tote-agreement";

// ── Where the rental is ──────────────────────────────────────────────────

export interface RentalDates {
  status: string;
  delivery_date: string | null;
  pickup_date: string | null;
  pickup_requested_at: string | null;
}

export const daysUntil = (date: string, today: string) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);

/**
 * The totes are with the customer: marked delivered, or the drop-off day has
 * passed and nobody marked it.
 */
export const hasTotes = (b: RentalDates, today: string) => b.status === "delivered" || (b.status === "confirmed" && !!b.delivery_date && b.delivery_date < today);

/** Today where the customer likely is, for the server: US Central. The page corrects it to their own clock. */
export const usToday = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

/** How long before the drop-off the packing list shows up */
export const PACKING_OPENS_DAYS = 5;

export function packingOpen(b: RentalDates, today: string): boolean {
  if (b.status === "delivered") return true;
  return b.status === "confirmed" && !!b.delivery_date && daysUntil(b.delivery_date, today) <= PACKING_OPENS_DAYS;
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "tomorrow", "Wednesday", "January 13": how you'd say it out loud */
export function sayDay(date: string, today: string): string {
  const n = daysUntil(date, today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  const opts: Intl.DateTimeFormatOptions = n > 1 && n < 7 ? { weekday: "long" } : { month: "long", day: "numeric" };
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** The page's headline: the one thing they came to find out */
export function rentalHeadline(b: RentalDates, today: string, first: string): string {
  if (b.status === "cancelled") return "This rental was cancelled.";
  if (b.status === "returned") return `All done, ${first}.`;
  if (b.pickup_requested_at) return "Packed and ready.";
  if (hasTotes(b, today) && b.pickup_date) {
    const n = daysUntil(b.pickup_date, today);
    if (n < 0) return `Your pickup was due ${sayDay(b.pickup_date, today)}.`;
    if (n < 2) return `Pickup is ${sayDay(b.pickup_date, today)}.`;
    return `${n} days left to pack.`;
  }
  if (b.status === "confirmed" && b.delivery_date) return `Drop-off is ${sayDay(b.delivery_date, today)}.`;
  return `Thanks, ${first}.`;
}

// ── Asking for a change ──────────────────────────────────────────────────

export type ChangeKind = "dates" | "address" | "longer";
export type ChangeStatus = "open" | "approved" | "declined" | "withdrawn";

export interface ToteChange {
  id: string;
  kind: ChangeKind;
  delivery_date: string | null;
  pickup_date: string | null;
  delivery_window: string | null;
  pickup_window: string | null;
  delivery_address: string | null;
  delivery_zip: string | null;
  pickup_address: string | null;
  pickup_zip: string | null;
  add_days: number;
  price_cents: number;
  note: string | null;
  status: ChangeStatus;
  reply: string | null;
  payment: "none" | "due" | "paid" | "refunded";
  created_at: string;
  answered_at: string | null;
}

export const CHANGE_COLUMNS =
  "id, kind, delivery_date, pickup_date, delivery_window, pickup_window, delivery_address, delivery_zip, pickup_address, pickup_zip, add_days, price_cents, note, status, reply, payment, created_at, answered_at";

export const isWaiting = (c: { status: string }) => c.status === "open";

export interface ChangeInput {
  kind: ChangeKind;
  /** dates: the new drop-off day (before it) */
  deliveryDate?: string;
  /** dates: the new pickup day (once they have the totes) */
  pickupDate?: string;
  deliveryWindow?: string;
  pickupWindow?: string;
  /** address */
  address?: string;
  zip?: string;
  pickupAddress?: string;
  pickupZip?: string;
  /** longer */
  weeks?: number;
  note?: string;
}

export interface ChangeBooking extends RentalDates {
  duration_days: number;
  delivery_window: string | null;
  pickup_window: string | null;
  delivery_address: string | null;
  delivery_zip: string | null;
  pickup_address: string | null;
  pickup_zip: string | null;
}

export interface ChangeRules {
  today: string;
  minNoticeDays: number;
  closedWeekdays: number[];
  blocks: BlockedRange[];
  timeWindows: string[];
  serviceZips: string[];
  /** What one more week costs */
  weekCents: number;
  /** The delivery charge to a ZIP (businesses that charge by distance) */
  feeTo: (zip: string) => number;
  businessName: string;
}

export const MAX_EXTRA_WEEKS = 4;
/** A pickup can move this many days later for free, if the business agrees; longer is extra weeks */
export const PICKUP_SLACK_DAYS = 3;

/** What one more week costs here: their "Extra week" add-on, else their agreement's price */
export function extraWeekCents(biz: { extras: unknown; agreement_terms: unknown }, late: boolean): number {
  const terms = resolveTerms(biz.agreement_terms);
  if (late) return terms.extra_week_cents;
  return readExtras(biz.extras).find((x) => x.adds_days === 7 && !x.adds_totes && !x.adds_dollies)?.price_cents ?? plannedWeekCents(terms);
}

/** What this rental can ask for now */
export function changesOpen(b: RentalDates, today: string): ChangeKind[] {
  if ((b.status !== "confirmed" && b.status !== "delivered") || !b.delivery_date || !b.pickup_date || b.pickup_requested_at) return [];
  return ["longer", "dates", "address"].filter((k) => k !== "dates" || !hasTotes(b, today) || b.pickup_date! >= today) as ChangeKind[];
}

export type ChangeRow = Pick<
  ToteChange,
  "kind" | "delivery_date" | "pickup_date" | "delivery_window" | "pickup_window" | "delivery_address" | "delivery_zip" | "pickup_address" | "pickup_zip" | "add_days" | "price_cents" | "note"
>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ZIP_RE = /^\d{5}$/;
const clean = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** A request the business could say yes to, or why not */
export function checkChange(input: ChangeInput, b: ChangeBooking, r: ChangeRules): { ok: true; row: ChangeRow } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!changesOpen(b, r.today).includes(input?.kind)) return bad("This rental can't be changed here now. Contact us and we'll help.");
  const [from, until] = [b.delivery_date!, b.pickup_date!];
  const out = hasTotes(b, r.today);
  const row: ChangeRow = {
    kind: input.kind,
    delivery_date: null,
    pickup_date: null,
    delivery_window: null,
    pickup_window: null,
    delivery_address: null,
    delivery_zip: null,
    pickup_address: null,
    pickup_zip: null,
    add_days: 0,
    price_cents: 0,
    note: clean(input.note, 300) || null,
  };
  const closed = (d: string) => closedReason(d, r.closedWeekdays, r.blocks);

  if (input.kind === "longer") {
    const weeks = Math.round(Number(input.weeks));
    if (!Number.isFinite(weeks) || weeks < 1 || weeks > MAX_EXTRA_WEEKS) return bad(`Pick 1 to ${MAX_EXTRA_WEEKS} weeks.`);
    const pickup = addDays(until, weeks * 7);
    if (pickup <= r.today) return bad(`Your pickup day has passed, so ${plural(weeks, "week")} isn't enough. Pick more.`);
    const shut = closed(pickup);
    if (shut) return bad(`Pickup would be ${day(pickup)}. ${shut}, so pick another length.`);
    return { ok: true, row: { ...row, pickup_date: pickup, add_days: weeks * 7, price_cents: weeks * r.weekCents } };
  }

  if (input.kind === "dates") {
    const win = (w: string | undefined, now: string | null) => (r.timeWindows.includes(w ?? "") && w !== now ? w! : null);
    if (out) {
      const pickup = input.pickupDate ?? "";
      if (!DATE_RE.test(pickup)) return bad("Pick a pickup day.");
      if (pickup <= r.today) return bad("Pick a day after today.");
      if (pickup > addDays(until, PICKUP_SLACK_DAYS)) return bad(`That's more than ${PICKUP_SLACK_DAYS} days later. Ask to keep them longer instead.`);
      const shut = closed(pickup);
      if (shut) return bad(`${shut}. Pick another day.`);
      row.pickup_date = pickup === until ? null : pickup;
      row.pickup_window = win(input.pickupWindow, b.pickup_window);
    } else {
      const drop = input.deliveryDate ?? "";
      if (!DATE_RE.test(drop)) return bad("Pick a drop-off day.");
      const earliest = addDays(r.today, Math.max(1, r.minNoticeDays));
      if (drop !== from && drop < earliest) return bad(`The earliest day is ${day(earliest)}.`);
      if (drop > addDays(r.today, 365)) return bad("Pick a day within the next year.");
      const pickup = addDays(drop, b.duration_days);
      if (drop !== from) {
        const shut = closed(drop);
        if (shut) return bad(`${shut}. Pick another day.`);
        const back = closed(pickup);
        if (back) return bad(`Pickup would be ${day(pickup)}. ${back}, so pick another day.`);
        row.delivery_date = drop;
        row.pickup_date = pickup;
      }
      row.delivery_window = win(input.deliveryWindow, b.delivery_window);
      row.pickup_window = win(input.pickupWindow, b.pickup_window);
    }
    if (!row.delivery_date && !row.pickup_date && !row.delivery_window && !row.pickup_window) return bad("That's what you have now. Pick a new day or time.");
    return { ok: true, row };
  }

  const serves = (z: string) => !r.serviceZips.length || r.serviceZips.includes(z);
  const [a, z] = [clean(input.address, 200), (input.zip ?? "").trim()];
  if (!out && (a || z)) {
    if (!a) return bad("Enter the drop-off address.");
    if (!ZIP_RE.test(z)) return bad("Enter a 5-digit ZIP code.");
    if (!serves(z)) return bad(`${r.businessName} doesn't deliver to ${z} yet.`);
    if (a !== b.delivery_address || z !== b.delivery_zip) {
      row.delivery_address = a;
      row.delivery_zip = z;
      if (b.delivery_zip && z !== b.delivery_zip) row.price_cents = Math.max(0, r.feeTo(z) - r.feeTo(b.delivery_zip));
    }
  }
  const [pa, pz] = [clean(input.pickupAddress, 200), (input.pickupZip ?? "").trim()];
  if (pa || pz) {
    if (!pa) return bad("Enter the pickup address.");
    if (!ZIP_RE.test(pz)) return bad("Enter a 5-digit pickup ZIP code.");
    if (!serves(pz)) return bad(`${r.businessName} doesn't pick up in ${pz} yet.`);
    if (pa !== b.pickup_address || pz !== b.pickup_zip) {
      row.pickup_address = pa;
      row.pickup_zip = pz;
    }
  }
  if (!row.delivery_address && !row.pickup_address) return bad("That's the address we have now. Enter the new one.");
  return { ok: true, row };
}

/** In a few words: "1 more week, pickup Wed, Jan 20" */
export function describeChange(c: Pick<ToteChange, "kind" | "delivery_date" | "pickup_date" | "delivery_window" | "pickup_window" | "delivery_address" | "delivery_zip" | "pickup_address" | "pickup_zip" | "add_days">): string {
  if (c.kind === "longer") return `${plural(c.add_days / 7, "more week")}, with pickup ${day(c.pickup_date!)}`;
  const at = (d: string | null, w: string | null) => [d && day(d), w].filter(Boolean).join(", ");
  const parts = [
    (c.delivery_date || c.delivery_window) && `drop-off ${at(c.delivery_date, c.delivery_window)}`,
    (c.pickup_date || c.pickup_window) && `pickup ${at(c.pickup_date, c.pickup_window)}`,
    c.delivery_address && `drop-off at ${c.delivery_address}, ${c.delivery_zip}`,
    c.pickup_address && `pickup at ${c.pickup_address}, ${c.pickup_zip}`,
  ].filter(Boolean) as string[];
  const s = parts.join(" and ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** What a yes writes on the booking */
export function changePatch(c: ChangeRow, b: { duration_days: number }): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const k of ["delivery_date", "pickup_date", "delivery_window", "pickup_window", "delivery_address", "delivery_zip", "pickup_address", "pickup_zip"] as const) if (c[k]) patch[k] = c[k];
  if (c.add_days) patch.duration_days = b.duration_days + c.add_days;
  return patch;
}

/** The line a paid change adds to the bill */
export const changeLine = (c: Pick<ToteChange, "kind" | "add_days" | "price_cents">) =>
  c.kind === "longer" ? { name: "Extra week", qty: c.add_days / 7, unit_cents: Math.round(c.price_cents / (c.add_days / 7)) } : { name: "Farther delivery", qty: 1, unit_cents: c.price_cents };
