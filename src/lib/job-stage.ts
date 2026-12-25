// ═══════════════════════════════════════════════════════════════════════════
// Where a job stands, in the installer's terms. The Jobs list and the job
// ticket both sort and word jobs from here, so they never disagree.
//
//   quote → needs a date → coming up → today → waiting on payment → paid
//                         (date passed)
// ═══════════════════════════════════════════════════════════════════════════

import { formatInstallDate, toInstallDateKey } from "@/utils/installDate";

export type JobStage =
  | "waitlisted"
  | "quote"
  | "expired"
  | "overdue"
  | "today"
  | "needs_date"
  | "scheduled"
  | "payment"
  | "paid"
  | "closed";

export interface StageFields {
  status: string;
  deposit_paid: boolean;
  scheduled_at: string | null;
}

/** `today` is the installer's own calendar date, "YYYY-MM-DD". */
export function jobStage(job: StageFields, today: string): JobStage {
  if (job.status === "waitlisted") return "waitlisted";
  if (job.status === "paid" || job.status === "completed") return "paid";
  if (job.status === "cancelled" || job.status === "archived") return "closed";
  if (job.status === "payment_pending") return "payment";
  if (!job.deposit_paid) return job.status === "expired" ? "expired" : "quote";
  const date = toInstallDateKey(job.scheduled_at);
  if (!date) return "needs_date";
  if (date < today) return "overdue";
  return date === today ? "today" : "scheduled";
}

export const timeWord = (pref: string | null | undefined): string =>
  pref === "morning" || pref === "afternoon" ? `, ${pref}` : "";

/** Install day itself: "this morning", or just "today". */
export const dayWord = (pref: string | null | undefined): string =>
  pref === "morning" || pref === "afternoon" ? `this ${pref}` : "today";

/** One plain line saying where the job stands. */
export function stageLine(job: StageFields & { time_preference?: string | null; paid_at?: string | null }, today: string): string {
  const date = formatInstallDate(job.scheduled_at);
  switch (jobStage(job, today)) {
    case "waitlisted":
      return "On your waitlist";
    case "quote":
      return "Quote, not booked yet";
    case "expired":
      return "Quote expired";
    case "needs_date":
      return "Needs an install date";
    case "overdue":
      return `Install date passed: ${date}`;
    case "today":
      return `Installing ${dayWord(job.time_preference)}`;
    case "scheduled":
      return `Installing ${date}${timeWord(job.time_preference)}`;
    case "payment":
      return "Waiting on payment";
    case "paid":
      return job.paid_at ? `Paid ${shortDate(job.paid_at)}` : "Paid";
    case "closed":
      return job.status === "cancelled" ? "Cancelled" : "Archived";
  }
}

/** "Dec 2", with the year once it isn't this year's. */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** What the customer has done with an unpaid quote. */
export function quoteActivity(q: { viewed_at?: string | null; view_count?: number | null; last_step_reached?: string | null }): string {
  if (q.last_step_reached === "payment") return "Got as far as paying";
  if (q.last_step_reached === "review") return "Started booking";
  if (!q.viewed_at) return "Not opened yet";
  return (q.view_count ?? 0) > 1 ? `Opened ${q.view_count} times` : "Opened";
}

/** Money without the cents when there are none: $816, $816.50 */
export function money(n: number, currency?: string | null): string {
  const whole = Math.round(n * 100) % 100 === 0;
  return (
    (currency?.toLowerCase() === "cad" ? "CA$" : "$") +
    n.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
  );
}
