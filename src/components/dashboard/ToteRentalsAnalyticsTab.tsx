"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Loader2, MessageSquare, Star, UserPlus, Video } from "lucide-react";
import { getToteBusinessActivity, type ToteActivityEvent, type ToteActivityReport } from "@/app/actions/admin-tote-businesses";

// ═══════════════════════════════════════════════════════════════════════════
// Platform Analytics → "Tote rentals" tab: tote rental businesses at a
// glance and a feed of what they're doing (signups, bookings, messages,
// reviews, launch calls). Details per business live in the admin accounts
// area (/dashboard/admin/tote-businesses).
// ═══════════════════════════════════════════════════════════════════════════

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });

const ICON: Record<ToteActivityEvent["kind"], React.ReactNode> = {
  signup: <UserPlus className="h-4 w-4 text-emerald-400" />,
  booking: <CalendarDays className="h-4 w-4 text-yellow-400" />,
  message: <MessageSquare className="h-4 w-4 text-blue-400" />,
  review: <Star className="h-4 w-4 text-amber-400" />,
  launch_call: <Video className="h-4 w-4 text-purple-400" />,
};

export default function ToteRentalsAnalyticsTab({ range }: { range: number }) {
  const [report, setReport] = useState<ToteActivityReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setReport(null);
    setError(null);
    getToteBusinessActivity(range)
      .then((r) => live && (r.ok ? setReport(r.report) : setError(r.error)))
      .catch(() => live && setError("Couldn't load tote rental activity."));
    return () => {
      live = false;
    };
  }, [range]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!report)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-stone-500" />
      </div>
    );

  const t = report.totals;
  const tiles = [
    { k: "Businesses", v: t.businesses },
    { k: `New, last ${range} days`, v: t.newInRange },
    { k: "Live", v: t.live },
    { k: "Paying", v: t.paying },
    { k: "Stripe ready", v: t.stripeReady },
    { k: `Bookings, ${range} days`, v: t.bookingsInRange },
    { k: `Paid online, ${range} days`, v: money(t.paidCentsInRange) },
    { k: `Launch calls, ${range} days`, v: t.launchCalls },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((x) => (
          <div key={x.k} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-2xl font-black text-white">{x.v}</p>
            <p className="mt-1 text-xs text-stone-500">{x.k}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-bold text-white">Activity</h3>
          <Link href="/dashboard/admin/tote-businesses" className="text-sm font-semibold text-yellow-300 hover:underline">
            All tote businesses
          </Link>
        </div>
        {report.feed.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-stone-500">Nothing in the last {range} days.</p>
        ) : (
          <ul className="divide-y divide-slate-800/60">
            {report.feed.map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <Link href={`/dashboard/admin/tote-businesses#${e.businessId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-800/50">
                  <span className="shrink-0">{ICON[e.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">{e.businessName}</span>
                    <span className="block truncate text-sm text-stone-400">{e.text}</span>
                  </span>
                  <span className="shrink-0 text-xs text-stone-500">{when(e.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
