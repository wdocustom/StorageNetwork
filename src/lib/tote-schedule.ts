// A tote rental business's schedule: weekdays it never delivers or picks
// up, and date ranges it has blocked out. Shared by the dashboard, the
// storefront date picker and the booking check, so all three agree.

export interface BlockedRange {
  id?: string;
  /** YYYY-MM-DD, inclusive */
  start_date: string;
  /** YYYY-MM-DD, inclusive */
  end_date: string;
  note?: string | null;
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 0 (Sun) – 6 (Sat) for a YYYY-MM-DD date, whatever the server's time zone. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** Sorted, deduped weekdays 0–6; anything else dropped. */
export function normalizeWeekdays(days: unknown): number[] {
  if (!Array.isArray(days)) return [];
  return [...new Set(days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
}

/** Why a business can't deliver or pick up on this date, or null when it can. */
export function closedReason(date: string, closedWeekdays: number[], blocks: BlockedRange[]): string | null {
  if (!DATE_RE.test(date)) return null;
  const wd = weekdayOf(date);
  if (closedWeekdays.includes(wd)) return `Closed on ${WEEKDAY_NAMES[wd]}s`;
  const b = blocks.find((x) => x.start_date <= date && date <= x.end_date);
  if (b) return b.note ? `Unavailable: ${b.note}` : "Unavailable that day";
  return null;
}

/** Check a range a business wants to block out. */
export function checkBlockedRange(start: string, end: string, today: string): { ok: true } | { ok: false; error: string } {
  if (!DATE_RE.test(start) || !DATE_RE.test(end)) return { ok: false, error: "Pick the dates to block." };
  if (end < start) return { ok: false, error: "The end date is before the start date." };
  if (end < today) return { ok: false, error: "Those dates have already passed." };
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  if (days > 366) return { ok: false, error: "Block a year or less at a time." };
  return { ok: true };
}
