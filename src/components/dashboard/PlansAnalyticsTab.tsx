"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getSessionUser, getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { getAdminPlansAnalytics } from "@/app/actions/plans-analytics";
import type { PlansAnalytics, PlansPageKind } from "@/lib/plans-analytics";
import PlanBuyerActivity from "@/components/dashboard/PlanBuyerActivity";

/** Day the "clicked buy" step started being recorded (migration 153). */
const CHECKOUT_TRACKING_SINCE = "Nov 7, 2026";

// ═══════════════════════════════════════════════════════════════════════════
// Platform Analytics → "Plans" tab: DIY plans storefront activity, funnel,
// purchases (at list price), traffic sources and installer splits.
// ═══════════════════════════════════════════════════════════════════════════

const money = (cents: number) => `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const KIND_LABEL: Record<PlansPageKind, string> = {
  storefront: "Storefront",
  designer: "Designer",
  owner: "Buyer area",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-3">{title}</h3>
      {children}
    </div>
  );
}

export default function PlansAnalyticsTab({ range }: { range: number }) {
  const [data, setData] = useState<PlansAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      const user = await getSessionUser();
      if (!user) return;
      const res = await getAdminPlansAnalytics(user.id, range);
      if (!live) return;
      if (res.success && res.data) {
        setData(res.data);
        setError(null);
      } else {
        setError(res.error ?? "Failed to load plans analytics.");
      }
      setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [range]);

  if (loading && !data) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-stone-500" />
      </div>
    );
  }
  if (error || !data) {
    return <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>;
  }

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/admin/plan-reviews"
        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-semibold text-stone-200 transition hover:border-yellow-400/40"
      >
        <span>Plan reviews: approve, hide or reply</span>
        <span className="text-yellow-400">Open →</span>
      </Link>
      <Link
        href="/dashboard/admin/plan-help"
        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-semibold text-stone-200 transition hover:border-yellow-400/40"
      >
        <span>Plan help: &ldquo;Text a builder&rdquo; questions</span>
        <span className="text-yellow-400">Open →</span>
      </Link>
      <PlansAnalyticsView data={data} />
      <PlanBuyerActivity range={range} />
    </div>
  );
}

export function PlansAnalyticsView({ data }: { data: PlansAnalytics }) {
  const { kpis } = data;
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.visitors));
  const maxFunnel = Math.max(1, data.funnel[0]?.count ?? 0);

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { label: "Visitors", value: kpis.visitors.toLocaleString() },
          { label: "Opened designer", value: kpis.designerVisitors.toLocaleString() },
          { label: "Purchases", value: kpis.purchases.toLocaleString(), accent: true },
          { label: "Revenue (list)", value: money(kpis.revenue), accent: true },
          { label: "Designer → buy", value: `${kpis.designerConversion}%` },
        ].map((k, i, all) => (
          <div
            key={k.label}
            className={`rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-center ${i === all.length - 1 ? "col-span-2 md:col-span-1" : ""}`}
          >
            <p className={`text-lg font-black ${k.accent ? "text-emerald-400" : "text-white"}`}>{k.value}</p>
            <p className="text-[9px] font-semibold uppercase tracking-wider text-stone-500">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Funnel */}
      <Card title="Funnel (unique visitors)">
        <div className="space-y-2">
          {data.funnel.map((f) => (
            <div key={f.step}>
              <div className="flex justify-between text-xs">
                <span className="text-stone-300">{f.step}</span>
                <span className="font-bold text-white">{f.count.toLocaleString()}</span>
              </div>
              <div className="mt-1 h-2 rounded bg-slate-800">
                <div className="h-2 rounded bg-yellow-400" style={{ width: `${(f.count / maxFunnel) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        {kpis.checkoutSessions > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 text-center">
            <div>
              <p className="text-base font-black text-white">{kpis.checkoutSessions}</p>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-stone-500">Payment pages opened</p>
            </div>
            <div>
              <p className="text-base font-black text-red-400">{kpis.abandonedCheckouts}</p>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-stone-500">
                Left without paying{kpis.abandonedValue > 0 ? ` · ${money(kpis.abandonedValue)}` : ""}
              </p>
            </div>
            <div>
              <p className="text-base font-black text-amber-400">{kpis.openCheckouts}</p>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-stone-500">Still open (&lt;24h)</p>
            </div>
          </div>
        )}
        <p className="mt-2 text-[10px] text-stone-600">
          Buy clicks are tracked from {CHECKOUT_TRACKING_SINCE}; earlier periods show 0 for that step.
          {data.excludedVisitors ? ` Leaves out ${data.excludedVisitors} staff / test visitor${data.excludedVisitors === 1 ? "" : "s"} (anyone who used the dashboard, and their networks).` : ""}
        </p>
      </Card>

      {/* Which traffic sells */}
      {data.bySource && data.bySource.length > 0 && (
        <Card title="Where buyers come from">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="py-1.5 pr-2 font-semibold">Source (first visit)</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Visitors</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Designed</th>
                  <th className="py-1.5 text-right font-semibold">Bought</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {data.bySource.map((r) => (
                  <tr key={r.source}>
                    <td className="py-2 pr-2 text-stone-200">{r.source}</td>
                    <td className="py-2 pr-2 text-right text-white">{r.visitors}</td>
                    <td className="py-2 pr-2 text-right text-stone-300">
                      {r.designers} <span className="text-stone-500">{r.visitors ? Math.round((r.designers / r.visitors) * 100) : 0}%</span>
                    </td>
                    <td className={`py-2 text-right font-bold ${r.buyers ? "text-emerald-400" : "text-stone-500"}`}>
                      {r.buyers} <span className="font-normal text-stone-500">{r.visitors ? ((r.buyers / r.visitors) * 100).toFixed(1) : "0.0"}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-stone-600">
            Tag each video with its own link, storage-network.app/go/&lt;name&gt;, to see which one sells.
          </p>
        </Card>
      )}

      {/* "Email me my design" leads from the $5-off offer */}
      {data.designLeads && data.designLeads.length > 0 && (
        <Card title={`Emailed designs · ${data.designLeads.length}`}>
          <p className="mb-3 text-xs text-stone-400">
            Visitors who weren&apos;t ready and emailed themselves their design with the $5-off link.{" "}
            <span className="text-white">{data.designLeads.filter((l) => l.bought).length}</span> have bought since.
          </p>
          <div className="divide-y divide-slate-800 text-xs">
            {data.designLeads.slice(0, 25).map((l, i) => (
              <div key={`${l.email}-${i}`} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{l.email}</p>
                  <p className="text-stone-500">
                    {l.design} · {new Date(l.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${l.bought ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-stone-400"}`}>
                  {l.bought ? "Bought" : "Not yet"}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* What designer visitors do */}
      {data.designer && kpis.designerVisitors > 0 && (
        <Card title="In the designer (unique visitors)">
          {typeof data.designerInApp === "number" && (
            <p className="mb-3 text-xs text-stone-400">
              <span className="font-bold text-white">{data.designerInApp}</span> of {kpis.designerVisitors} designer
              visitors ({Math.round((data.designerInApp / kpis.designerVisitors) * 100)}%) were inside Facebook / Instagram&apos;s
              browser, where Apple Pay and Google Pay are hidden.
            </p>
          )}
          <div className="space-y-2">
            {data.designer.map((d) => (
              <div key={d.event}>
                <div className="flex justify-between text-xs">
                  <span className="text-stone-300">{d.label}</span>
                  <span className="font-bold text-white">
                    {d.visitors.toLocaleString()}
                    <span className="ml-1 font-normal text-stone-500">
                      {Math.round((d.visitors / kpis.designerVisitors) * 100)}%
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded bg-slate-800">
                  <div
                    className="h-1.5 rounded bg-sky-400"
                    style={{ width: `${Math.min(100, (d.visitors / kpis.designerVisitors) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-stone-600">Tracked from Nov 13, 2026. Percent of designer visitors.</p>
        </Card>
      )}

      {/* Daily */}
      <Card title="Visitors per day">
        {data.byDay.length === 0 ? (
          <p className="text-sm text-stone-500">No plans activity in this period.</p>
        ) : (
          <>
            <div className="flex h-28 items-stretch gap-[2px]">
              {data.byDay.map((d) => (
                <div key={d.date} className="group relative flex flex-1 flex-col items-center justify-end">
                  <div
                    className={`min-h-[2px] w-full rounded-t ${d.purchases > 0 ? "bg-emerald-400" : "bg-blue-500/80"}`}
                    style={{ height: `${(d.visitors / maxDay) * 100}%` }}
                  />
                  <div className="absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] group-hover:block">
                    <p className="font-bold text-white">{d.visitors} visitors</p>
                    {d.purchases > 0 && <p className="text-emerald-400">{d.purchases} purchases</p>}
                    <p className="text-stone-500">{d.date}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-stone-600">Green bars are days with a purchase.</p>
          </>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Pages">
          {data.pages.length === 0 ? (
            <p className="text-sm text-stone-500">No views yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-stone-500">
                  <th className="pb-2 font-semibold">Page</th>
                  <th className="pb-2 text-right font-semibold">Visitors</th>
                  <th className="pb-2 text-right font-semibold">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {data.pages.map((p) => (
                  <tr key={p.page}>
                    <td className="py-1.5">
                      <span className="text-stone-200">{p.page}</span>
                      <span className="ml-1.5 text-[10px] text-stone-500">{KIND_LABEL[p.kind]}</span>
                    </td>
                    <td className="py-1.5 text-right font-bold text-white">{p.visitors}</td>
                    <td className="py-1.5 text-right text-stone-400">{p.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Where visitors came from">
          {data.sources.length === 0 ? (
            <p className="text-sm text-stone-500">No visitors yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.sources.map((s) => (
                <li key={s.source} className="flex justify-between">
                  <span className="text-stone-300">{s.source}</span>
                  <span className="font-bold text-white">{s.visitors}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[10px] text-stone-600">Referrer on each visitor&apos;s first plans page.</p>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Sales by plan">
          {data.byPlan.length === 0 ? (
            <p className="text-sm text-stone-500">No purchases in this period.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.byPlan.map((p) => (
                <li key={p.plan} className="flex justify-between gap-2">
                  <span className="text-stone-300">{p.plan}</span>
                  <span className="whitespace-nowrap text-white">
                    <span className="font-bold">{p.purchases}</span>
                    <span className="text-stone-500"> · {money(p.revenue)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[10px] text-stone-600">At list price; the jig counts at the owner price for tote plan buyers.</p>
        </Card>

        <Card title="Installer splits">
          {data.splits.length === 0 ? (
            <p className="text-sm text-stone-500">No splits in this period.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.splits.map((s, i) => (
                <li key={`${s.createdAt}-${i}`} className="flex justify-between gap-2">
                  <span className="text-stone-300">
                    {s.recipient} <span className="text-stone-500">· {s.reason} · {shortDate(s.createdAt)}</span>
                  </span>
                  <span className={s.status === "paid" ? "font-bold text-emerald-400" : s.status === "failed" ? "text-red-400" : "text-stone-400"}>
                    {money(s.amount)} {s.status !== "paid" && `(${s.status})`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[10px] text-stone-600">Paid this period: {money(kpis.splitsPaid)}</p>
        </Card>
      </div>

      <Card title="Link sharing">
        {!data.sharing?.length ? (
          <p className="text-sm text-stone-500">
            No plan links look shared. Each buyer&apos;s plans open on up to 3 devices; a new device needs a code from their
            email.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800 text-xs">
            {data.sharing.map((f) => (
              <li key={f.email} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                <span className="text-stone-200">{f.email}</span>
                <span className="text-stone-500">
                  {f.devices} {f.devices === 1 ? "device" : "devices"} · {f.active} active · {f.codes} codes
                  {f.unusedCodes ? ` (${f.unusedCodes} unused)` : ""}
                  {f.lastSeen ? ` · last ${shortDate(f.lastSeen)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Recent purchases">
        {data.recentPurchases.length === 0 ? (
          <p className="text-sm text-stone-500">No purchases in this period.</p>
        ) : (
          <ul className="divide-y divide-slate-800 text-xs">
            {data.recentPurchases.map((p, i) => (
              <li key={`${p.purchasedAt}-${i}`} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                <span className="text-stone-200">
                  {p.plan}
                  {p.design && <span className="block text-stone-400">{p.design}</span>}
                </span>
                <span className="text-stone-500">
                  {p.email} · {shortDate(p.purchasedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
