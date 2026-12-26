// What the Schedule page works with.

export const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const MAX_NOTICE_DAYS = 60;

export interface TimeOff {
  id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
}

export interface ScheduleJob {
  id: string;
  name: string;
  /** "YYYY-MM-DD" */
  date: string;
  time: "morning" | "afternoon" | null;
  city: string | null;
}

export interface ScheduleData {
  workingDays: string[];
  noticeDays: number;
  customersPick: boolean;
  takingJobs: boolean;
  timeOff: TimeOff[];
  /** Single days set apart from the usual week */
  days: Record<string, { morning: boolean; afternoon: boolean }>;
  jobs: ScheduleJob[];
}

/** The weeks of a month, Sunday first, as "YYYY-MM-DD" (null outside it), from `today`'s week on. */
export function monthGrid(month: string, today = ""): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  while (cells.length && cells.slice(0, 7).every((c) => !c || c < today)) cells.splice(0, 7);
  return cells;
}

/** "2026-12" + 1 → "2027-01" */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "Mon to Fri", "Every day", "Mon, Wed and Fri" */
export function weekLine(days: string[]): string {
  const on = WEEK.filter((d) => days.includes(d));
  if (on.length === 7) return "every day";
  // Monday first, so a weekend reads as one run
  const order = [...WEEK.slice(1), WEEK[0]].filter((d) => on.includes(d));
  const at = order.map((d) => (WEEK.indexOf(d) + 6) % 7);
  if (order.length > 2 && at.every((x, i) => i === 0 || x === at[i - 1] + 1)) return `${order[0]} to ${order[order.length - 1]}`;
  return order.length === 1 ? order[0] : `${order.slice(0, -1).join(", ")} and ${order[order.length - 1]}`;
}
