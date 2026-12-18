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
    <div className="mt-8 space-y-8">
      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["Published", published.length, `of ${data.planned} planned`],
          ["Markets", data.markets.length, `${data.markets.reduce((n, m) => n + m.nearby, 0)} nearby towns`],
          ["Leads (30 days)", data.leads.last30, `${leadsFromGuides} from guides, all time`],
          ["Waiting for coverage", data.leads.waiting, `${data.leads.notified} routed later`],
        ].map(([label, n, hint]) => (
          <div key={label as string} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
            <p className="mt-1 text-3xl font-black">{n}</p>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-bold">Engine</h2>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" />
            Runs every hour
          </label>
          <label className="text-sm">
            <span className="block text-slate-400">New guides a day</span>
            <input type="number" min={0} max={24} value={cap} onChange={(e) => setCap(Number(e.target.value))} className="mt-1 w-24 rounded-lg bg-slate-800 px-3 py-2" />
          </label>
          <label className="text-sm">
            <span className="block text-slate-400">Rewrite after (days)</span>
            <input type="number" min={14} max={365} value={refresh} onChange={(e) => setRefresh(Number(e.target.value))} className="mt-1 w-24 rounded-lg bg-slate-800 px-3 py-2" />
          </label>
          <button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await saveMovingGuideSettings({ enabled, dailyCap: cap, refreshDays: refresh });
                setMsg(r.ok ? "Saved." : r.error ?? "Couldn't save.");
              })
            }
            className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
          >
            Save
          </button>
          <button
            disabled={pending}
            onClick={() =>
              start(async () => {
                setMsg("Running… writing a guide takes up to a minute.");
                try {
                  const r = await runMovingGuidesNow();
                  setRun(r);
                  setMsg(null);
                  await reload();
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : "Run failed.");
                }
              })
            }
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            Run now
          </button>
        </div>
        {msg && <p className="mt-3 text-sm text-yellow-300">{msg}</p>}
        {run && (
          <div className="mt-4 rounded-lg bg-slate-950 p-3 text-xs text-slate-300">
            <p className="font-bold text-slate-400">Last run {new Date(run.at).toLocaleString()}{run.skipped ? ` · skipped: ${run.skipped}` : ""}</p>
            <p>
              Published {run.published.length} · refreshed {run.refreshed.length} · rejected {run.rejected.length} · retired {run.retired.length} · revived {run.revived.length} · leads routed {run.leadsRouted}{run.seeded?.length ? ` · imported ${run.seeded.length}` : ""}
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
        <h2 className="text-lg font-bold">Guides</h2>
        {data.guides.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">None yet. The first one is written on the next hourly run, or press Run now.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
            {data.guides.map((g) => {
              const path = `/moving-guides/${g.market}/${g.slug}`;
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[g.status] ?? ""}`}>{g.status}</span>
                  <span className="min-w-0 flex-1">
                    {g.status === "published" || g.status === "retired" ? (
                      <a href={path} target="_blank" className="font-semibold hover:underline">
                        {g.title}
                      </a>
                    ) : (
                      <span className="font-semibold">{g.title || path}</span>
                    )}
                    <span className="block text-xs text-slate-500">
                      {path} · score {g.score ?? "–"} · {g.leads} leads
                    </span>
                    {g.issues.length > 0 && <span className="block text-xs text-red-300">{g.issues.join("; ")}</span>}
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
                    className="rounded-lg border border-slate-600 px-3 py-1 text-xs font-bold disabled:opacity-50"
                  >
                    {busy === g.id ? "Writing…" : "Rewrite"}
                  </button>
                  {g.status === "published" && (
                    <button
                      onClick={async () => {
                        if (!confirm("Take this guide down?")) return;
                        await unpublishMovingGuide(g.id);
                        await reload();
                      }}
                      className="rounded-lg border border-red-500/50 px-3 py-1 text-xs font-bold text-red-300"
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

      <section className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="text-lg font-bold">Markets</h2>
          <ul className="mt-3 space-y-1 text-sm text-slate-300">
            {data.markets.map((m) => (
              <li key={m.slug} className="flex justify-between">
                <a href={`/moving-guides/${m.slug}`} target="_blank" className="hover:underline">
                  {m.city}
                </a>
                <span className="text-slate-500">
                  {m.weight} ZIPs · {m.nearby} towns
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-lg font-bold">Demand without coverage</h2>
          <p className="text-xs text-slate-500">Where readers asked and no one delivers: recruit here.</p>
          {data.demand.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">None yet.</p>
          ) : (
            <ul className="mt-3 space-y-1 text-sm text-slate-300">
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
