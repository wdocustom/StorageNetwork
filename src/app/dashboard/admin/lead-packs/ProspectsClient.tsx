"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { adminBuildProspectPack, adminListProspects } from "@/app/actions/admin-lead-packs";
import type { ProspectView } from "@/lib/server/tote-prospects";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null);

const STATUS: Record<ProspectView["status"], { text: string; cls: string }> = {
  queued: { text: "Pack coming", cls: "bg-slate-700 text-stone-200" },
  building: { text: "Building pack", cls: "bg-slate-700 text-stone-200" },
  ready: { text: "Pack ready", cls: "bg-emerald-400/15 text-emerald-300" },
  skipped: { text: "Skipped", cls: "bg-amber-400/15 text-amber-300" },
  failed: { text: "Didn't build", cls: "bg-red-500/15 text-red-300" },
};

function stage(p: ProspectView): string {
  if (p.pack?.signedUp) return `Signed up as ${p.pack.signedUp}`;
  if (p.sent.declined) return `Said no thanks ${when(p.sent.declined)}`;
  if (p.sent.checkIn) return `Checked in ${when(p.sent.checkIn)}`;
  if (p.sent.link) return `Link sent ${when(p.sent.link)}`;
  if (p.sent.saidYes) return `Said yes ${when(p.sent.saidYes)}`;
  if (p.sent.intro) return `Offered ${when(p.sent.intro)}, no answer yet`;
  return "Not messaged yet";
}

function CopyText({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        })
      }
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700"
    >
      {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : label}
    </button>
  );
}

export default function ProspectsClient({ initial }: { initial: ProspectView[] }) {
  const [prospects, setProspects] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});

  const counts = {
    ready: prospects.filter((p) => p.status === "ready").length,
    offered: prospects.filter((p) => p.sent.intro).length,
    yes: prospects.filter((p) => p.sent.saidYes).length,
    opened: prospects.filter((p) => (p.pack?.views ?? 0) > 0).length,
    signedUp: prospects.filter((p) => p.pack?.signedUp).length,
  };

  return (
    <section className="mt-8">
      <h2 className="text-lg font-black">Prospects</h2>
      {prospects.length === 0 ? (
        <p className="mt-2 text-sm text-stone-400">None yet. Grokbot&apos;s first ones will show here.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-stone-400">
            {prospects.length} reported, {counts.ready} packs ready, {counts.offered} offered, {counts.yes} said yes, {counts.opened} opened, {counts.signedUp} signed up
          </p>
          <ul className="mt-3 space-y-3">
            {prospects.map((p) => (
              <li key={p.id} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-black">
                      {p.profileUrl ? (
                        <a href={p.profileUrl} target="_blank" rel="noreferrer" className="hover:text-yellow-300">
                          {p.name}
                        </a>
                      ) : (
                        p.name
                      )}
                    </p>
                    <p className="text-sm text-stone-400">{[p.area, p.instagram ? `@${p.instagram}` : null, p.website?.replace(/^https?:\/\//, "").replace(/\/$/, ""), `reported ${when(p.createdAt)}`].filter(Boolean).join(", ")}</p>
                    <p className="mt-1 text-sm text-stone-300">{stage(p)}</p>
                    {p.pack && (
                      <p className="mt-1 text-sm">
                        {p.pack.views > 0 ? (
                          <span className="text-emerald-300">
                            Pack opened {p.pack.views} {p.pack.views === 1 ? "time" : "times"}
                            {p.pack.clicks > 0 ? `, tapped through ${p.pack.clicks}` : ""}
                          </span>
                        ) : (
                          <span className="text-stone-500">{p.pack.leads ?? 0} leads in the pack, not opened yet</span>
                        )}
                      </p>
                    )}
                    {p.reason && <p className="mt-1 text-sm text-amber-300">{p.reason}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS[p.status].cls}`}>{STATUS[p.status].text}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.pack && (
                    <>
                      <a href={p.pack.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">
                        <ExternalLink className="h-4 w-4" /> Open pack
                      </a>
                      <CopyText text={p.pack.url} label="Copy link" />
                    </>
                  )}
                  {p.next && <CopyText text={p.next.dm} label={p.next.step === "intro" ? "Copy intro message" : p.next.step === "link" ? "Copy link message" : "Copy check-in"} />}
                  {(p.status === "queued" || p.status === "failed" || p.status === "skipped") && (
                    <button
                      type="button"
                      disabled={busy === p.id}
                      onClick={async () => {
                        setBusy(p.id);
                        const r = await adminBuildProspectPack(p.id).catch(() => ({ ok: false, error: "Something went wrong." }));
                        setMsg((m) => ({ ...m, [p.id]: r.ok ? "Pack built" : (r.error ?? "Didn't build.") }));
                        setProspects(await adminListProspects());
                        setBusy(null);
                      }}
                      className="inline-flex min-h-9 items-center rounded-lg bg-yellow-400 px-3 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
                    >
                      {busy === p.id ? "Building (about 30 seconds)" : p.status === "skipped" ? "Build anyway" : "Build now"}
                    </button>
                  )}
                  {msg[p.id] && <span className="self-center text-xs text-stone-400">{msg[p.id]}</span>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
