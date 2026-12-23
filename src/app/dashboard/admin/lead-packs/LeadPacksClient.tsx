"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Search } from "lucide-react";
import { adminLinkLeadPack, adminListLeadPacks, adminMakeLeadPack } from "@/app/actions/admin-lead-packs";
import type { LeadPackSummary } from "@/lib/server/lead-packs";

const field = "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-yellow-400";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null);

function CopyLink({ link }: { link: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard?.writeText(link).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        })
      }
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700"
    >
      {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : "Copy link"}
    </button>
  );
}

function SignedUp({ p, onDone }: { p: LeadPackSummary; onDone: () => void }) {
  const [slug, setSlug] = useState(p.signed_up?.slug ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await adminLinkLeadPack(p.token, slug).catch(() => ({ ok: false, error: "Something went wrong." }));
        setMsg(r.ok ? "Saved" : (r.error ?? "Couldn't save that."));
        if (r.ok) onDone();
      }}
    >
      <label className="text-xs text-stone-400" htmlFor={`slug-${p.token}`}>
        Signed up as
      </label>
      <input id={`slug-${p.token}`} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="their-address" className={`${field} max-w-[12rem] py-1.5`} />
      <button className="min-h-9 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">Save</button>
      {msg && <span className="text-xs text-stone-400">{msg}</span>}
    </form>
  );
}

export default function LeadPacksClient({ initial }: { initial: LeadPackSummary[] }) {
  const [packs, setPacks] = useState(initial);
  const [form, setForm] = useState({ name: "", website: "", area: "" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url?: string; text: string; ok: boolean } | null>(null);
  const refresh = async () => setPacks(await adminListLeadPacks());

  return (
    <div className="mt-8 space-y-8">
      <form
        className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setResult(null);
          const r = await adminMakeLeadPack(form).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
          setBusy(false);
          if (r.ok) {
            setResult({ ok: true, url: r.url, text: `${r.stats.checked} leads checked out in ${r.stats.groups} groups (${r.stats.withContact} with a phone or email from their own site).` });
            setForm({ name: "", website: "", area: "" });
            refresh();
          } else setResult({ ok: false, text: r.error });
        }}
      >
        <h2 className="text-lg font-black">Make a lead pack</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-stone-400">
            Business name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${field} mt-1`} placeholder="Pretty Packed" />
          </label>
          <label className="text-xs text-stone-400">
            Their website
            <input required value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className={`${field} mt-1`} placeholder="prettypackedtotes.com" />
          </label>
          <label className="text-xs text-stone-400">
            Area they serve
            <input required value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className={`${field} mt-1`} placeholder="Phoenix, Arizona" />
          </label>
        </div>
        <button
          disabled={busy}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
        >
          <Search className="h-4 w-4" /> {busy ? "Searching their area (about 30 seconds)" : "Make the pack"}
        </button>
        {result && (
          <div className={`mt-4 rounded-xl p-4 text-sm ${result.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-200"}`}>
            <p>{result.text}</p>
            {result.url && (
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={result.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-700">
                  <ExternalLink className="h-4 w-4" /> Open it
                </a>
                <CopyLink link={result.url} />
              </div>
            )}
          </div>
        )}
      </form>

      <section>
        <h2 className="text-lg font-black">Sent so far</h2>
        {packs.length === 0 && <p className="mt-2 text-sm text-stone-400">No packs yet.</p>}
        <ul className="mt-3 space-y-3">
          {packs.map((p) => (
            <li key={p.token} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black">{p.business}</p>
                  <p className="text-sm text-stone-400">
                    {[p.area, `${p.leads} leads`, p.source === "gemini" ? "made here" : "from Grokbot", `made ${when(p.created_at)}`].filter(Boolean).join(", ")}
                  </p>
                  <p className="mt-1 text-sm">
                    {p.views > 0 ? (
                      <span className="text-emerald-300">
                        Opened {p.views} {p.views === 1 ? "time" : "times"} (first {when(p.first_viewed_at)})
                        {p.clicks > 0 ? `, tapped through ${p.clicks} ${p.clicks === 1 ? "time" : "times"}` : ""}
                      </span>
                    ) : (
                      <span className="text-stone-500">Not opened yet</span>
                    )}
                    {p.signed_up && <span className="ml-2 text-yellow-300">Signed up: {p.signed_up.slug}</span>}
                  </p>
                </div>
                <div className="flex gap-2">
                  <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">
                    <ExternalLink className="h-4 w-4" /> Open
                  </a>
                  <CopyLink link={p.url} />
                </div>
              </div>
              <SignedUp p={p} onDone={refresh} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
