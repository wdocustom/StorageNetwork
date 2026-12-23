"use client";

// Pricing: extras customers can add at checkout. Each one has a price
// and a most-per-booking; it can also add days to the rental or totes to
// the order. One tap adds a common one (extra week, 10 more totes…).

import { useState } from "react";
import { Loader2, Plus, Trash2, TrendingUp } from "lucide-react";
import { saveMyExtras } from "@/app/actions/tote-business";
import { EXTRA_LIMITS, EXTRA_SUGGESTIONS, type ToteExtra } from "@/lib/tote-extras";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-yellow-400";
const small = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";

type Kind = "item" | "days" | "totes" | "dollies";
const START: Record<Kind, string> = { item: "", days: "7", totes: "10", dollies: "1" };
type Draft = { id?: string; name: string; price: string; max: string; kind: Kind; amount: string };

const toDraft = (x: Omit<ToteExtra, "id"> & { id?: string }): Draft => ({
  id: x.id,
  name: x.name,
  price: (x.price_cents / 100).toFixed(x.price_cents % 100 ? 2 : 0),
  max: String(x.max_qty),
  kind: x.adds_days ? "days" : x.adds_totes ? "totes" : x.adds_dollies ? "dollies" : "item",
  amount: String(x.adds_days || x.adds_totes || x.adds_dollies || ""),
});

export default function ExtrasCard({ extras, onSaved }: { extras: ToteExtra[]; onSaved: (x: ToteExtra[]) => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => extras.map(toDraft));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (i: number, patch: Partial<Draft>) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const unused = EXTRA_SUGGESTIONS.filter((s) => !drafts.some((d) => d.name.trim().toLowerCase() === s.name.toLowerCase()));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const res = await saveMyExtras(
      drafts.map((d) => ({
        id: d.id,
        name: d.name,
        price_cents: Math.round(Number(d.price || "x") * 100),
        max_qty: Number(d.max || 1),
        adds_days: d.kind === "days" ? Number(d.amount || 0) : 0,
        adds_totes: d.kind === "totes" ? Number(d.amount || 0) : 0,
        adds_dollies: d.kind === "dollies" ? Number(d.amount || 0) : 0,
      })),
    ).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setDrafts(res.extras.map(toDraft));
    onSaved(res.extras);
    setMsg({ ok: true, text: res.extras.length ? "Saved. Customers see these at checkout." : "Saved." });
  };

  return (
    <section className={`${card} space-y-4`} aria-labelledby="extras-h">
      <div>
        <h2 id="extras-h" className="text-lg font-extrabold">
          Extras at checkout
        </h2>
        <p className="text-sm text-slate-400">Add-ons customers can tap to add: an extra week, more totes, a dolly. Each one raises the order total.</p>
      </div>

      {drafts.length > 0 && (
        <ul className="space-y-3">
          {drafts.map((d, i) => (
            <li key={d.id ?? `new-${i}`} className="grid gap-3 rounded-xl bg-slate-950/50 p-3 sm:grid-cols-[minmax(0,1.3fr)_6rem_4rem_minmax(0,1.8fr)_auto] sm:items-end">
              <label>
                <span className={small}>Name</span>
                <input className={input} value={d.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder="Extra week" maxLength={50} />
              </label>
              <label>
                <span className={small}>Price</span>
                <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
                  <span className="pl-3 text-sm text-slate-500">$</span>
                  <input className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-sm text-white outline-none" inputMode="decimal" value={d.price} onChange={(e) => edit(i, { price: e.target.value.replace(/[^\d.]/g, "") })} />
                </div>
              </label>
              <label>
                <span className={small}>Up to</span>
                <input className={input} inputMode="numeric" value={d.max} onChange={(e) => edit(i, { max: e.target.value.replace(/\D/g, "") })} aria-label="Most per booking" />
              </label>
              <div>
                <span className={small}>Each one</span>
                <div className="flex items-center gap-2">
                  <select className={`${input} min-w-0 flex-1`} value={d.kind} onChange={(e) => edit(i, { kind: e.target.value as Kind, amount: START[e.target.value as Kind] })} aria-label="What it does">
                    <option value="item">is just an add-on</option>
                    <option value="days">adds days</option>
                    <option value="totes">adds totes</option>
                    <option value="dollies">adds dollies</option>
                  </select>
                  {d.kind !== "item" && (
                    <input
                      className="w-16 shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                      inputMode="numeric"
                      value={d.amount}
                      onChange={(e) => edit(i, { amount: e.target.value.replace(/\D/g, "") })}
                      aria-label={d.kind === "days" ? "Days it adds" : d.kind === "totes" ? "Totes it adds" : "Dollies it adds"}
                    />
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setDrafts((x) => x.filter((_, j) => j !== i))} className="flex h-10 items-center justify-center gap-1 text-sm text-slate-500 hover:text-red-400" aria-label={`Remove ${d.name || "extra"}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {unused.length > 0 && drafts.length < EXTRA_LIMITS.maxExtras && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-bold text-slate-400">
            <TrendingUp className="h-3.5 w-3.5" /> Popular:
          </span>
          {unused.map((s) => (
            <button key={s.name} type="button" onClick={() => setDrafts((d) => [...d, toDraft(s)])} className="rounded-full border border-slate-700 px-3 py-1.5 text-sm font-semibold hover:border-yellow-400">
              + {s.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {drafts.length < EXTRA_LIMITS.maxExtras && (
          <button
            type="button"
            onClick={() => setDrafts((d) => [...d, { name: "", price: "", max: "1", kind: "item", amount: "" }])}
            className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold hover:bg-slate-700"
          >
            <Plus className="h-4 w-4" /> Add an extra
          </button>
        )}
        <button type="button" onClick={save} disabled={busy} className="ml-auto flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save extras
        </button>
      </div>
      {msg && (
        <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
