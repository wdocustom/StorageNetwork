"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Sales: what the installer kept, how it adds up, what's still owed, and every
// paid job. A job opens its ticket, which has the rest.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Download, Landmark, Search, Wallet } from "lucide-react";
import { useCurrency } from "@/components/currency/CurrencyContext";
import PageHeader from "@/components/dashboard/PageHeader";
import { Card, ErrorNote, inputCls, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { money } from "@/lib/job-stage";
import { byMonth, inPeriod, salesCsv, topRacks, totals, type Period } from "@/lib/sales-summary";
import type { Sale, SalesData } from "@/lib/server/sales";

const SHOWN = 8;
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const row = `flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60 active:bg-slate-800 ${focus}`;

const at = (key: string) => new Date(`${key}T12:00:00Z`);
const dayOf = (key: string, today: string) =>
  at(key).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
const monthOf = (month: string, today: string) =>
  at(`${month}-01`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC", ...(month.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
const jobs = (n: number) => `${n} ${n === 1 ? "job" : "jobs"}`;

export default function SalesView({ data, today }: { data: SalesData; today: string }) {
  const { currency } = useCurrency();
  // Whole dollars on this page; the cents are on each job and in the download
  const fmt = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(Math.round(n)), currency);
  const { sales, toCollect } = data;

  const year = today.slice(0, 4);
  const [period, setPeriod] = useState<Period>(() => (inPeriod(sales, "year", today).length > 0 ? "year" : "all"));
  const shown = useMemo(() => inPeriod(sales, period, today), [sales, period, today]);
  const sum = useMemo(() => totals(shown), [shown]);
  const months = useMemo(() => (period === "month" ? [] : byMonth(shown)), [shown, period]);
  const best = useMemo(() => topRacks(shown), [shown]);
  const most = Math.max(1, ...months.map((m) => m.sales));

  const collect = toCollect.jobs > 0 && (
    <Link href="/dashboard/leads" className={`${row} rounded-2xl bg-slate-900`}>
      <Wallet className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{fmt(toCollect.amount)} still to collect</span>
        <span className="block text-sm text-slate-400">From {jobs(toCollect.jobs)} booked or finished</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </Link>
  );

  if (sales.length === 0) {
    return (
      <Shell>
        {data.ok ? (
          <Card title="No paid jobs yet">
            <p className="mb-4 text-slate-300">Once a customer pays in full, you&apos;ll see what you made on the job here, after materials and fees.</p>
            <Link href="/dashboard/build" className={primaryBtn}>
              Make a quote
            </Link>
          </Card>
        ) : (
          <ErrorNote>Couldn&apos;t load your sales. Refresh the page to try again.</ErrorNote>
        )}
        {collect}
      </Shell>
    );
  }

  function download() {
    // The mark at the start tells Excel the file has accents in it
    const url = URL.createObjectURL(new Blob(["\ufeff", salesCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-${period === "all" ? "all" : period === "year" ? year : today.slice(0, 7)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Shell>
      <div role="group" aria-label="Show sales from" className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900 p-1">
        {(
          [
            ["month", "This month"],
            ["year", year],
            ["all", "All time"],
          ] as [Period, string][]
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={period === id}
            onClick={() => setPeriod(id)}
            className={`min-h-11 rounded-xl text-sm font-bold ${focus} ${period === id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
          >
            {name}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card title="Nothing paid this month yet">
          <p className="text-slate-300">Jobs count from the day the customer pays in full.</p>
        </Card>
      ) : (
        <section aria-label="What you kept" className="rounded-2xl bg-slate-900 p-4">
          <h2 className="text-slate-300">You kept about</h2>
          <p className="text-4xl font-black tabular-nums text-emerald-400">{fmt(sum.kept)}</p>
          <dl className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-slate-300">
            <Line label={`Sales from ${jobs(shown.length)}`} value={fmt(sum.sales)} />
            {sum.tip > 0 && <Line label="Tips" value={fmt(sum.tip)} />}
            <Line label="Materials, estimated" value={fmt(-sum.materials)} />
            {sum.fee > 0 && <Line label="Platform fees" value={fmt(-sum.fee)} />}
            {sum.partner > 0 && <Line label="Referral partners" value={fmt(-sum.partner)} />}
          </dl>
          {sum.tax > 0 && (
            <p className="mt-3 rounded-xl bg-slate-950 px-3.5 py-3 text-sm text-slate-300">
              You also collected <span className="font-bold text-white">{fmt(sum.tax)} in sales tax</span>. Set it aside; it isn&apos;t counted above.
            </p>
          )}
          <p className="mt-3 text-sm text-slate-400">
            Materials use your cost prices.{shown.some((s) => s.custom) && " Custom items you typed in aren't counted."}{" "}
            <Link href="/dashboard/profile?view=costs" className="font-semibold text-yellow-400 underline-offset-2 hover:underline">
              Change your costs
            </Link>
          </p>
        </section>
      )}

      {collect}

      {months.length > 1 && (
        <Card title="Sales by month">
          <ul className="space-y-1">
            {months.map((m) => (
              <li key={m.month} className="grid grid-cols-[4.75rem_1fr_auto] items-center gap-3 text-sm">
                <span className="text-slate-300">{monthOf(m.month, today)}</span>
                <span className="h-5" aria-hidden>
                  {m.sales > 0 && <span className="block h-full min-w-1 rounded-r bg-yellow-400" style={{ width: `${(m.sales / most) * 100}%` }} />}
                </span>
                <span className="min-w-14 text-right font-bold tabular-nums text-white">{fmt(m.sales)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {best.length > 0 && best[0].count > 1 && (
        <Card title="What sells most">
          <ul className="space-y-2">
            {best.map((b) => (
              <li key={b.size} className="flex justify-between gap-4 text-slate-300">
                <span>{b.size}</span>
                <span className="font-bold tabular-nums text-white">{b.count} sold</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {shown.length > 0 && <JobList key={period} sales={shown} today={today} fmt={fmt} />}

      <div className="grid gap-2 sm:grid-cols-2">
        {shown.length > 0 && (
          <button type="button" onClick={download} className={secondaryBtn}>
            <Download className="h-5 w-5" aria-hidden /> Download for taxes
          </button>
        )}
        <Link href="/dashboard/profile?view=payouts" className={secondaryBtn}>
          <Landmark className="h-5 w-5" aria-hidden /> Bank and payouts
        </Link>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Sales" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">{children}</main>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{label}</dt>
      <dd className="shrink-0 font-bold tabular-nums text-white">{value}</dd>
    </div>
  );
}

function JobList({ sales, today, fmt }: { sales: Sale[]; today: string; fmt: (n: number) => string }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const found = q
    ? sales.filter((s) => [s.name, s.place, s.email, ...s.racks].some((f) => f?.toLowerCase().includes(q)) || (digits.length > 2 && !!s.phone?.replace(/\D/g, "").includes(digits)))
    : sales;
  const list = all || q ? found : found.slice(0, SHOWN);

  return (
    <section aria-labelledby="paid" className="overflow-hidden rounded-2xl bg-slate-900">
      <h2 id="paid" className="px-4 pb-2 pt-4 text-lg font-extrabold text-white">
        Paid jobs
      </h2>
      {sales.length > SHOWN && (
        <div className="relative px-4 pb-3">
          <Search className="absolute left-7 top-4 h-4 w-4 text-slate-500" aria-hidden />
          <input type="search" aria-label="Search paid jobs" placeholder="Name, address or phone" value={query} onChange={(e) => setQuery(e.target.value)} className={`${inputCls} pl-10`} />
        </div>
      )}
      <ul className="divide-y divide-slate-800">
        {list.map((s) => (
          <li key={s.id}>
            <Link href={`/dashboard/leads/${s.id}`} className={row}>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-white">{s.name}</span>
                <span className="block truncate text-sm text-slate-400">
                  {dayOf(s.paidOn, today)}
                  {s.racks.length > 0 && `, ${s.racks.length === 1 ? s.racks[0] : `${s.racks.length} racks`}`}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="block font-extrabold text-white">{fmt(s.sales)}</span>
                <span className="block text-sm text-emerald-400">kept {fmt(s.kept)}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
            </Link>
          </li>
        ))}
        {list.length === 0 && <li className="px-4 py-5 text-slate-300">No paid job matches “{query.trim()}”.</li>}
        {!all && !q && sales.length > SHOWN && (
          <li>
            <button type="button" onClick={() => setAll(true)} className={`min-h-12 w-full font-bold text-yellow-400 hover:bg-slate-800/60 ${focus}`}>
              Show all {sales.length}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
