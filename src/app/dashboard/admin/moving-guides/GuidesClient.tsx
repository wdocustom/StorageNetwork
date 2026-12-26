"use client";

import { useState, useTransition } from "react";
import {
  movingGuidesOverview,
  regenerateMovingGuide,
  runMovingGuidesNow,
  saveMovingGuideSettings,
  unpublishMovingGuide,
  type MovingGuidesOverview,
} from "@/app/actions/admin-moving-guides";
import type { RunSummary } from "@/lib/server/moving-guides";

const STATUS_STYLE: Record<string, string> = {
  published: "bg-emerald-500/15 text-emerald-300",
  rejected: "bg-red-500/15 text-red-300",
  retired: "bg-slate-500/20 text-slate-300",
  draft: "bg-yellow-500/15 text-yellow-300",
};

const STATUS_LABEL: Record<string, string> = { published: "Live", rejected: "Not good enough", retired: "Taken down", draft: "Draft" };

export default function GuidesClient({ initial }: { initial: MovingGuidesOverview }) {
  const [data, setData] = useState(initial);
  const [enabled, setEnabled] = useState(initial.settings.enabled);
  const [cap, setCap] = useState(initial.settings.daily_cap);
  const [refresh, setRefresh] = useState(initial.settings.refresh_days);
  const [msg, setMsg] = useState<string | null>(null);
  const [run, setRun] = useState<RunSummary | null>(initial.settings.last_run);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reload = async () => setData(await movingGuidesOverview());
  const published = data.guides.filter((g) => g.status === "published");
  const leadsFromGuides = data.guides.reduce((n, g) => n + g.leads, 0);

  return (
    <div className="space-y-3">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Published", published.length, `of ${data.planned} planned`],
          ["Markets", data.markets.length, `${data.markets.reduce((n, m) => n + m.nearby, 0)} nearby towns`],
          ["Leads (30 days)", data.leads.last30, `${leadsFromGuides} from guides, all time`],
          ["Waiting for coverage", data.leads.waiting, `${data.leads.notified} routed later`],
        ].map(([label, n, hint]) => (
          <div key={label as string} className="rounded-2xl bg-slate-900 p-4">
            <p className="text-sm text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-extrabold">{n}</p>
            <p className="text-sm text-slate-400">{hint}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">How often it writes</h2>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-5 w-5 accent-yellow-400" />
            Runs every hour
          </label>
          <label>
            <span className="block text-slate-400">New guides a day</span>
            <input type="number" min={0} max={24} value={cap} onChange={(e) => setCap(Number(e.target.value))} className="mt-1 min-h-11 w-24 rounded-xl bg-slate-800 px-3 text-base" />
          </label>
          <label>
            <span className="block text-slate-400">Rewrite after (days)</span>
            <input type="number" min={14} max={365} value={refresh} onChange={(e) => setRefresh(Number(e.target.value))} className="mt-1 min-h-11 w-24 rounded-xl bg-slate-800 px-3 text-base" />
          </label>
          <button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await saveMovingGuideSettings({ enabled, dailyCap: cap, refreshDays: refresh });
                setMsg(r.ok ? "Saved." : r.error ?? "Couldn't save.");
              })
            }
            className="min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50 bg-yellow-400 text-slate-950"
          >
            Save
          </button>
          <button
            disabled={pending}
            onClick={() =>
              start(async () => {
                setMsg("Writing now. It takes up to a minute.");
                try {
                  const r = await runMovingGuidesNow();
                  setRun(r);
                  setMsg(null);
                  await reload();
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : "That run didn't finish. Try again.");
                }
              })
            }
            className="min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50 bg-slate-800"
          >
            Run now
          </button>
        </div>
        {msg && <p className="mt-3 text-sm text-yellow-300">{msg}</p>}
        {run && (
          <div className="mt-4 rounded-xl bg-slate-950 p-3 text-sm text-slate-300">
            <p className="font-bold text-slate-400">Last run {new Date(run.at).toLocaleString()}{run.skipped ? `, skipped: ${run.skipped}` : ""}</p>
            <p>
              Published {run.published.length}, refreshed {run.refreshed.length}, rejected {run.rejected.length}, retired {run.retired.length}, revived {run.revived.length}. Leads sent to a business: {run.leadsRouted}.{run.seeded?.length ? ` Imported ${run.seeded.length}.` : ""}
            </p>
            {[...run.published, ...run.refreshed].map((p) => (
              <a key={p} href={p} target="_blank" className="block text-yellow-300 underline">
                {p}
              </a>
            ))}
            {run.rejected.map((r) => (
              <p key={r.path} className="text-red-300">
                {r.path}: {r.issues.join("; ")}
              </p>
            ))}
            {run.errors.map((e) => (
              <p key={e} className="text-red-400">
                {e}
              </p>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-extrabold">Guides</h2>
        {data.guides.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">None yet. The first one is written on the next hourly run, or press Run now.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800 rounded-2xl bg-slate-900">
            {data.guides.map((g) => {
              const path = `/moving-guides/${g.market}/${g.slug}`;
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${STATUS_STYLE[g.status] ?? ""}`}>{STATUS_LABEL[g.status] ?? g.status}</span>
                  <span className="min-w-0 flex-1 basis-60">
                    {g.status === "published" || g.status === "retired" ? (
                      <a href={path} target="_blank" className="font-semibold hover:underline">
                        {g.title}
                      </a>
                    ) : (
                      <span className="font-semibold">{g.title || path}</span>
                    )}
                    <span className="block text-sm text-slate-400">
                      {path}, score {g.score ?? "none"}, {g.leads} leads
                    </span>
                    {g.issues.length > 0 && <span className="block text-sm text-red-300">{g.issues.join("; ")}</span>}
                  </span>
                  <button
                    disabled={busy === g.id}
                    onClick={async () => {
                      setBusy(g.id);
                      const r = await regenerateMovingGuide(g.id);
                      setMsg(r.ok ? `Rewrote ${path}` : `${path}: ${r.error ?? r.issues?.join("; ")}`);
                      await reload();
                      setBusy(null);
                    }}
                    className="min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50 bg-slate-800"
                  >
                    {busy === g.id ? "Writing" : "Rewrite"}
                  </button>
                  {g.status === "published" && (
                    <button
                      onClick={async () => {
                        if (!confirm("Take this guide down?")) return;
                        await unpublishMovingGuide(g.id);
                        await reload();
                      }}
                      className="min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50 text-red-300 hover:bg-slate-800"
                    >
                      Take down
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-slate-900 p-4">
          <h2 className="text-lg font-extrabold">Markets</h2>
          <ul className="mt-3 space-y-2 text-slate-300">
            {data.markets.map((m) => (
              <li key={m.slug} className="flex justify-between">
                <a href={`/moving-guides/${m.slug}`} target="_blank" className="hover:underline">
                  {m.city}
                </a>
                <span className="text-slate-500">
                  {m.weight} ZIPs, {m.nearby} towns
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-slate-900 p-4">
          <h2 className="text-lg font-extrabold">Towns with no one to deliver</h2>
          <p className="text-sm text-slate-400">Readers asked for totes here. Good places to find a rental business.</p>
          {data.demand.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">None yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-slate-300">
              {data.demand.map((d) => (
                <li key={d.slug} className="flex justify-between">
                  <a href={`/tote-rentals/${d.slug}`} target="_blank" className="hover:underline">
                    {d.city}
                  </a>
                  <span className="text-slate-500">{d.leads} waiting</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
