import { closedReason, type BlockedRange } from "@/lib/tote-schedule";

// ═══════════════════════════════════════════════════════════════════════════
// A tote booking's move details. The drop-off date is picked at booking;
// the address, phone and times come after (from the link in their email). Checked here against the
// business's service area, notice, closed days and time windows.
// ═══════════════════════════════════════════════════════════════════════════

export interface MoveDetailsInput {
  deliveryDate: string;
  address: string;
  zip: string;
  phone?: string;
  /** Picked up somewhere else (the new place) */
  pickupAddress?: string;
  pickupZip?: string;
  deliveryWindow?: string;
  pickupWindow?: string;
  notes?: string;
}

export interface MoveDetailsRules {
  /** Today, YYYY-MM-DD */
  today: string;
  minNoticeDays: number;
  /** How long the rental runs (package plus extras) */
  durationDays: number;
  /** ZIPs served (empty: anywhere) */
  serviceZips: string[];
  closedWeekdays: number[];
  blocks: BlockedRange[];
  /** Time windows to pick from (empty: the business arranges a time) */
  timeWindows: string[];
  businessName: string;
}

export interface MoveDetailsRow {
  delivery_date: string;
  pickup_date: string;
  delivery_address: string;
  delivery_zip: string;
  customer_phone: string | null;
  pickup_address: string | null;
  pickup_zip: string | null;
  delivery_window: string | null;
  pickup_window: string | null;
  notes: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ZIP_RE = /^\d{5}$/;
const clean = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface BookingDateRules {
  /** Today, YYYY-MM-DD */
  today: string;
  minNoticeDays: number;
  /** How long the rental runs (package plus extras) */
  durationDays: number;
  closedWeekdays: number[];
  blocks: BlockedRange[];
}

/**
 * A drop-off date the business can take: past its notice, within a year,
 * and neither drop-off nor pickup on a closed or blocked day. Used when
 * booking (the date picker and its hold) and when changing move details.
 */
export function checkBookingDates(deliveryDate: string, r: BookingDateRules): { ok: true; pickupDate: string } | { ok: false; error: string } {
  if (!DATE_RE.test(deliveryDate ?? "")) return { ok: false, error: "Pick a delivery date." };
  const earliest = addDays(r.today, r.minNoticeDays);
  if (deliveryDate < earliest) return { ok: false, error: `The earliest delivery date is ${earliest}.` };
  if (deliveryDate > addDays(earliest, 365)) return { ok: false, error: "Pick a date within the next year." };
  const pickupDate = addDays(deliveryDate, r.durationDays);
  const dropClosed = closedReason(deliveryDate, r.closedWeekdays, r.blocks);
  if (dropClosed) return { ok: false, error: `${dropClosed}. Pick another delivery date.` };
  const pickClosed = closedReason(pickupDate, r.closedWeekdays, r.blocks);
  if (pickClosed) return { ok: false, error: `Pickup would land on ${pickupDate}. ${pickClosed}, so pick another delivery date.` };
  return { ok: true, pickupDate };
}

export function checkMoveDetails(input: MoveDetailsInput, r: MoveDetailsRules): { ok: true; row: MoveDetailsRow } | { ok: false; error: string } {
  const address = clean(input.address, 200);
  const zip = (input.zip ?? "").trim();
  const dates = checkBookingDates(input.deliveryDate, r);
  if (!dates.ok) return dates;
  const pickupDate = dates.pickupDate;

  if (!address) return { ok: false, error: "Enter the delivery address." };
  if (!ZIP_RE.test(zip)) return { ok: false, error: "Enter a 5-digit ZIP code." };
  if (r.serviceZips.length && !r.serviceZips.includes(zip)) return { ok: false, error: `${r.businessName} doesn't deliver to ${zip} yet.` };

  const pickupAddress = clean(input.pickupAddress, 200);
  const pickupZip = (input.pickupZip ?? "").trim();
  if (pickupAddress || pickupZip) {
    if (!pickupAddress) return { ok: false, error: "Enter the pickup address." };
    if (!ZIP_RE.test(pickupZip)) return { ok: false, error: "Enter a 5-digit pickup ZIP code." };
    if (r.serviceZips.length && !r.serviceZips.includes(pickupZip)) return { ok: false, error: `${r.businessName} doesn't pick up in ${pickupZip} yet.` };
  }

  const deliveryWindow = r.timeWindows.includes(input.deliveryWindow ?? "") ? input.deliveryWindow! : null;
  const pickupWindow = r.timeWindows.includes(input.pickupWindow ?? "") ? input.pickupWindow! : null;
  if (r.timeWindows.length && !deliveryWindow) return { ok: false, error: "Pick a delivery time." };
  if (r.timeWindows.length && !pickupWindow) return { ok: false, error: "Pick a pickup time." };

  const phone = clean(input.phone, 30);
  if (!phone || (phone.match(/\d/g) ?? []).length < 10) return { ok: false, error: "Enter a phone number, so the driver can reach you." };

  return {
    ok: true,
    row: {
      delivery_date: input.deliveryDate,
      pickup_date: pickupDate,
      delivery_address: address,
      delivery_zip: zip,
      customer_phone: phone,
      pickup_address: pickupAddress || null,
      pickup_zip: pickupAddress ? pickupZip : null,
      delivery_window: deliveryWindow,
      pickup_window: pickupWindow,
      notes: (input.notes ?? "").trim().slice(0, 500) || null,
    },
  };
}
