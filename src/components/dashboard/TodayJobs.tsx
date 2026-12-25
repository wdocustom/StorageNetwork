"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Today: what needs doing, first thing first:
//
//   install date passed → installing today → someone asked for a quote →
//   needs a date → installing this week → waiting on final payment
//
// Rows come from the server; only "what is today" is decided here, in the
// installer's own timezone (install dates are calendar dates, see
// utils/installDate). The first render uses the server's date so hydration
// matches, then corrects to the device's date.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { TodayJob } from "@/lib/server/dashboard-today";
import type { QuoteRequestItem } from "@/app/actions/quote-requests";
import { formatInstallDate, todayInstallDateKey, toInstallDateKey } from "@/utils/installDate";
import { formatCurrency } from "@/utils/paymentHelpers";
import { useCurrency } from "@/components/currency/CurrencyContext";

const WEEK_DAYS = 7;
const SHOW = 5;

type Kind = "overdue" | "today" | "unscheduled" | "upcoming" | "payment";
const ORDER: Record<Kind | "request", number> = { overdue: 0, today: 1, request: 2, unscheduled: 3, upcoming: 4, payment: 5 };

function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function classify(job: TodayJob, today: string): Kind | null {
  if (job.status === "payment_pending") return "payment";
  const key = toInstallDateKey(job.scheduled_at);
  if (!key) return "unscheduled";
  if (key < today) return "overdue";
  if (key === today) return "today";
  if (key < addDays(today, WEEK_DAYS)) return "upcoming";
  return null; // later: counted, not listed
}

function describe(kind: Kind, job: TodayJob, currency?: string): string {
  switch (kind) {
    case "overdue":
      return `Install date passed: ${formatInstallDate(job.scheduled_at)}`;
    case "today":
      return "Installing today";
    case "upcoming":
      return `Installing ${formatInstallDate(job.scheduled_at)}`;
    case "unscheduled":
      return job.status === "new" ? "New booking. Pick an install date" : "Needs an install date";
    case "payment":
      return job.balance_due ? `${formatCurrency(job.balance_due, currency)} still to pay` : "Waiting on final payment";
  }
}

/** Yellow for what they should act on now */
const TONE: Record<Kind | "request", string> = {
  overdue: "text-amber-300",
  today: "text-yellow-400",
  request: "text-yellow-400",
  unscheduled: "text-yellow-400",
  upcoming: "text-slate-400",
  payment: "text-slate-400",
};

interface Row {
  id: string;
  href: string;
  name: string;
  line: string;
  kind: Kind | "request";
  date: string;
}

export default function TodayJobs({ jobs, requests = [], serverToday }: { jobs: TodayJob[]; requests?: QuoteRequestItem[]; serverToday: string }) {
  const currency = useCurrency().currency;
  const [today, setToday] = useState(serverToday);
  const [all, setAll] = useState(false);
  useEffect(() => setToday(todayInstallDateKey()), []);

  const { rows, later } = useMemo(() => {
    const rows: Row[] = requests.map((r) => ({
      id: r.id,
      href: `/dashboard/build?${r.sourceLeadId ? `from=${r.sourceLeadId}&` : ""}request=${r.id}`,
      name: r.customerName,
      line: `Wants a quote${r.wantLabels.length ? `: ${r.wantLabels.join(", ")}` : ""}`,
      kind: "request",
      date: r.createdAt,
    }));
    let later = 0;
    for (const job of jobs) {
      const kind = classify(job, today);
      if (!kind) later += 1;
      else rows.push({ id: job.id, href: `/dashboard/leads/${job.id}`, name: job.customer_name || "Customer", line: describe(kind, job, currency), kind, date: toInstallDateKey(job.scheduled_at) ?? "" });
    }
    rows.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.date.localeCompare(b.date));
    return { rows, later };
  }, [jobs, requests, today, currency]);
  const shown = all ? rows : rows.slice(0, SHOW);

  return (
    <section aria-labelledby="today-jobs">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 id="today-jobs" className="text-lg font-extrabold text-white">
          To do
        </h2>
        <Link href="/dashboard/leads" className="flex min-h-10 items-center text-sm font-semibold text-yellow-400 hover:text-yellow-300">
          All jobs
        </Link>
      </div>
      <div className="overflow-hidden rounded-2xl bg-slate-900">
        {rows.length === 0 ? (
          <p className="px-4 py-4 text-slate-300">{later > 0 ? "Nothing due this week." : "No jobs waiting. New bookings show up here."}</p>
        ) : (
          <ul className="divide-y divide-slate-800">
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={r.href} className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60 active:bg-slate-800">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-white">{r.name}</span>
                    <span className={`block truncate text-sm ${TONE[r.kind]}`}>{r.line}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {rows.length > SHOW && !all && (
          <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full border-t border-slate-800 px-4 text-left text-sm font-semibold text-yellow-400 hover:bg-slate-800/60">
            Show {rows.length - SHOW} more
          </button>
        )}
        {later > 0 && <p className="border-t border-slate-800 px-4 py-2.5 text-sm text-slate-400">{later} more after this week</p>}
      </div>
    </section>
  );
}
