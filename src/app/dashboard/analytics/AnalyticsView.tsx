"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Analytics: how many people looked, where they came from, and how many
// quotes turned into jobs. Money is on Sales. Every number is a count of real
// rows; when there's nothing to count, the page says so.
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, MessageSquareText, Send } from "lucide-react";
import { useCurrency } from "@/components/currency/CurrencyContext";
import PageHeader from "@/components/dashboard/PageHeader";
import { Card, ErrorNote, primaryBtn, secondaryBtn, shareLink } from "@/components/dashboard/ui";
import { money } from "@/lib/job-stage";
import type { AnalyticsData } from "@/lib/server/visits";
import { DIRECT, type PeriodDays, type QuoteSummary, type VisitSummary } from "@/lib/visits";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const n = (x: number) => x.toLocaleString("en-US");
const count = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
const day = (key: string, weekday = false) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(weekday ? { weekday: "short" } : {}) });

export default function AnalyticsView({ data, link }: { data: AnalyticsData | null; link: string }) {
  const { currency } = useCurrency();
  const [days, setDays] = useState<PeriodDays>(30);
  const [shared, setShared] = useState(false);

  if (!data) {
    return (
      <Shell>
        <ErrorNote>Couldn&apos;t load your numbers. Refresh the page to try again.</ErrorNote>
      </Shell>
    );
  }

  const { visits, quotes, scans } = data.periods[days];
  const share = async () => {
    if ((await shareLink(link, "See racks and prices")) === "copied") {
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    }
  };

  return (
    <Shell>
      <div role="group" aria-label="Show the last" className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900 p-1">
        {([7, 30, 90] as PeriodDays[]).map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days === d}
            onClick={() => setDays(d)}
            className={`min-h-11 rounded-xl text-sm font-bold ${focus} ${days === d ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
          >
            {d} days
          </button>
        ))}
      </div>

      {visits.visits > 0 ? (
        <Visits key={days} v={visits} days={days} />
      ) : (
        <Card title={`No visits in the last ${days} days`}>
          <p className="mb-4 text-slate-300">Send your link to someone who asked about a rack, or post it in a local Facebook group. Visits show up here right away.</p>
          <button type="button" onClick={share} className={primaryBtn}>
            <Send className="h-5 w-5" aria-hidden /> {shared ? "Link copied" : "Share your link"}
          </button>
        </Card>
      )}

      {data.waiting.count > 0 && (
        <Link href="/dashboard/leads?tab=unpaid" className={`flex min-h-16 items-center gap-3 rounded-2xl bg-slate-900 px-4 py-2.5 hover:bg-slate-800/60 active:bg-slate-800 ${focus}`}>
          <MessageSquareText className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-white">
              {data.waiting.count === 1 ? "1 customer opened a quote" : `${n(data.waiting.count)} customers opened a quote`} and {data.waiting.count === 1 ? "hasn't" : "haven't"} booked
            </span>
            <span className="block text-sm text-slate-400">{money(Math.round(data.waiting.amount), currency)} in all. Follow up while it&apos;s fresh.</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
        </Link>
      )}

      <Quotes q={quotes} days={days} />

      {visits.sources.length > 0 && (
        <Card title="Where visitors came from">
          <Ranked rows={visits.sources.map((s) => ({ name: s.name, value: s.visits }))} max={6} />
          {visits.sources.some((s) => s.name === DIRECT) && (
            <p className="mt-3 text-sm text-slate-400">“{DIRECT}” means they tapped it in a message, scanned it or typed it in.</p>
          )}
          {scans > 0 && <p className="mt-2 text-sm text-slate-300">{count(scans, "visit")} came from scanning your QR code.</p>}
        </Card>
      )}

      {visits.cities.length > 1 && (
        <Card title="Where they live, roughly">
          <Ranked rows={visits.cities.map((c) => ({ name: c.name, value: c.visits }))} max={5} />
          <p className="mt-3 text-sm text-slate-400">Based on their internet connection, so it can be off by a town or two.</p>
        </Card>
      )}

      {data.towns.length > 1 && (
        <Card title="Where your jobs are, past year">
          <Ranked rows={data.towns.map((t) => ({ name: t.name, value: t.jobs }))} max={5} />
        </Card>
      )}

      {visits.visits > 0 && (
        <button type="button" onClick={share} className={secondaryBtn}>
          <Send className="h-5 w-5" aria-hidden /> {shared ? "Link copied" : "Share your link"}
        </button>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Analytics" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">{children}</main>
    </div>
  );
}

function Visits({ v, days }: { v: VisitSummary; days: PeriodDays }) {
  const [picked, setPicked] = useState<number | null>(null);
  const most = Math.max(1, ...v.bars.map((b) => b.visits));
  const diff = v.visits - v.before;
  const bar = picked === null ? null : v.bars[picked];
  const span = (b: VisitSummary["bars"][number]) => (b.from === b.to ? day(b.from, true) : `${day(b.from)} to ${day(b.to)}`);

  function pick(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * v.bars.length);
    setPicked(Math.min(v.bars.length - 1, Math.max(0, i)));
  }

  return (
    <section aria-label="Page visits" className="rounded-2xl bg-slate-900 p-4">
      <h2 className="text-slate-300">Page visits</h2>
      <p className="text-4xl font-black tabular-nums text-white">{n(v.visits)}</p>
      <p className="mt-1 min-h-6 text-slate-300" aria-live="polite">
        {bar ? (
          <>
            {span(bar)}: <span className="font-bold text-white">{count(bar.visits, "visit")}</span>
          </>
        ) : v.before === 0 ? (
          `In the last ${days} days`
        ) : diff === 0 ? (
          `Same as the ${days} days before`
        ) : (
          `${n(Math.abs(diff))} ${diff > 0 ? "more" : "fewer"} than the ${days} days before`
        )}
      </p>

      <div className="mt-4 flex h-28 touch-pan-y items-end gap-0.5 border-b border-slate-700" onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setPicked(null)} aria-hidden>
        {v.bars.map((b, i) => (
          <span
            key={b.from}
            className={`flex-1 rounded-t ${picked === null || picked === i ? "bg-yellow-400" : "bg-yellow-400/40"}`}
            style={{ height: b.visits ? `max(3px, ${(b.visits / most) * 100}%)` : 0 }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-sm text-slate-400" aria-hidden>
        <span>{day(v.bars[0].from)}</span>
        <span>Today</span>
      </div>
      <table className="sr-only">
        <caption>Visits by {days === 90 ? "week" : "day"}</caption>
        <tbody>
          {v.bars.map((b) => (
            <tr key={b.from}>
              <th scope="row">{span(b)}</th>
              <td>{b.visits}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-slate-300">
        <Line label="Your page" value={n(v.profile)} />
        <Line label="Your rack designer" value={n(v.designer)} />
        <Line label="Opened on a phone" value={`${Math.round((v.phones / v.visits) * 100)}%`} />
      </dl>
    </section>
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

function Quotes({ q, days }: { q: QuoteSummary; days: PeriodDays }) {
  if (q.quotes === 0) {
    return (
      <Card title="From quote to job">
        <p className="mb-4 text-slate-300">No quotes in the last {days} days. Once you send one, you&apos;ll see here whether it was opened and booked.</p>
        <Link href="/dashboard/build" className={secondaryBtn}>
          Make a quote
        </Link>
      </Card>
    );
  }
  const steps = [
    { name: "Quotes", value: q.quotes },
    { name: "Opened", value: q.opened },
    { name: "Booked", value: q.booked },
  ];
  const mine = q.quotes - q.online;
  return (
    <Card title="From quote to job">
      <Ranked rows={steps} max={3} strong />
      <p className="mt-3 text-sm text-slate-400">
        {q.online === 0
          ? `You made ${mine === 1 ? "it yourself" : "all of them yourself"}.`
          : mine === 0
            ? `${q.online === 1 ? "The customer" : "Customers"} started ${q.online === 1 ? "it" : "all of them"} on your page.`
            : `Customers started ${n(q.online)} on your page. You made the other ${n(mine)}.`}
      </p>
    </Card>
  );
}

/** Names with bars; past `max`, the rest are added up in "Other". */
function Ranked({ rows, max, strong }: { rows: { name: string; value: number }[]; max: number; strong?: boolean }) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  const rest = rows.slice(max).reduce((sum, r) => sum + r.value, 0);
  return (
    <ul className="space-y-3">
      {[...rows.slice(0, max), ...(rest > 0 ? [{ name: "Other", value: rest }] : [])].map((r) => (
        <li key={r.name}>
          <span className="flex justify-between gap-4 text-slate-300">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="font-bold tabular-nums text-white">{n(r.value)}</span>
          </span>
          <span className="mt-1 block h-2 rounded-r bg-slate-800" aria-hidden>
            {r.value > 0 && <span className={`block h-full min-w-1 rounded-r ${strong ? "bg-yellow-400" : "bg-slate-400"}`} style={{ width: `${Math.min(100, (r.value / most) * 100)}%` }} />}
          </span>
        </li>
      ))}
    </ul>
  );
}
