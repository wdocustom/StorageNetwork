"use client";

// Packages tab: discount codes. A percent or dollar amount off the whole
// order, with an optional use limit and end date. Uses are counted from
// bookings, so a code shows how much it's been used.

import { useEffect, useState } from "react";
import { Loader2, Plus, Tag, Trash2 } from "lucide-react";
import { deleteMyDiscount, listMyDiscounts, saveMyDiscount, setMyDiscountActive } from "@/app/actions/tote-business";
import { cleanCode, discountLabel, type ToteDiscount } from "@/lib/tote-discounts";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-yellow-400";
const small = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";

const blank = { code: "", kind: "percent" as "percent" | "amount", value: "", maxUses: "", expiresOn: "" };
const niceDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function DiscountsCard() {
  const [list, setList] = useState<ToteDiscount[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    listMyDiscounts()
      .then(setList)
      .catch(() => setList([]));
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = f.kind === "percent" ? Number(f.value) : Math.round(Number(f.value) * 100);
    setBusy(true);
    setMsg(null);
    const res = await saveMyDiscount({
      code: f.code,
      kind: f.kind,
      value,
      maxUses: f.maxUses ? Number(f.maxUses) : null,
      expiresOn: f.expiresOn || null,
    }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setList((l) => [res.discount, ...(l ?? [])]);
    setF(blank);
    setAdding(false);
    setMsg({ ok: true, text: `${res.discount.code} is ready. Share it anywhere.` });
  };

  const toggle = async (d: ToteDiscount) => {
    setList((l) => l?.map((x) => (x.id === d.id ? { ...x, active: !d.active } : x)) ?? l);
    const res = await setMyDiscountActive(d.id, !d.active).catch(() => ({ ok: false as const, error: "" }));
    if (!res.ok) setList((l) => l?.map((x) => (x.id === d.id ? { ...x, active: d.active } : x)) ?? l);
  };
  const remove = async (d: ToteDiscount) => {
    if (!window.confirm(`Delete ${d.code}? Past bookings keep their discount.`)) return;
    const res = await deleteMyDiscount(d.id).catch(() => ({ ok: false as const, error: "" }));
    if (res.ok) setList((l) => l?.filter((x) => x.id !== d.id) ?? l);
  };

  return (
    <section className={`${card} space-y-4`} aria-labelledby="codes-h">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <Tag className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="codes-h" className="text-lg font-extrabold">
            Discount codes
          </h2>
          <p className="text-sm text-slate-400">For realtors, repeat customers, a social post. Customers enter the code at checkout.</p>
        </div>
      </div>

      {list === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
      ) : (
        list.length > 0 && (
          <ul className="divide-y divide-slate-800 rounded-xl bg-slate-950/50">
            {list.map((d) => {
              const expired = !!d.expires_on && d.expires_on < today;
              const usedUp = d.max_uses !== null && (d.uses ?? 0) >= d.max_uses;
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-extrabold tracking-wide">{d.code}</span>
                      <span className="text-sm font-bold text-yellow-400">{discountLabel(d)}</span>
                      {(expired || usedUp) && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-400">{expired ? "expired" : "used up"}</span>}
                    </p>
                    <p className="text-sm text-slate-400">
                      Used {d.uses ?? 0}
                      {d.max_uses !== null ? ` of ${d.max_uses}` : ""} {(d.uses ?? 0) === 1 && d.max_uses === null ? "time" : "times"}
                      {d.expires_on ? `, ${expired ? "ended" : "ends"} ${niceDate(d.expires_on)}` : ""}
                    </p>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={d.active} onChange={() => toggle(d)} className="h-4 w-4 accent-yellow-400" /> On
                  </label>
                  <button type="button" onClick={() => remove(d)} className="p-1 text-slate-500 hover:text-red-400" aria-label={`Delete ${d.code}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}

      {adding ? (
        <form onSubmit={create} className="grid animate-fadeInUp gap-3 rounded-xl bg-slate-950/50 p-3 sm:grid-cols-[1.4fr_1.4fr_0.8fr_1.1fr] sm:items-end">
          <label>
            <span className={small}>Code</span>
            <input className={`${input} font-mono uppercase`} value={f.code} onChange={(e) => setF({ ...f, code: cleanCode(e.target.value) })} placeholder="MOVE20" required autoFocus />
          </label>
          <div>
            <span className={small}>Takes off</span>
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
                <input
                  className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-white outline-none"
                  inputMode="decimal"
                  value={f.value}
                  onChange={(e) => setF({ ...f, value: e.target.value.replace(/[^\d.]/g, "") })}
                  required
                  aria-label={f.kind === "percent" ? "Percent off" : "Dollars off"}
                />
              </div>
              <select className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2.5 text-sm text-white outline-none focus:border-yellow-400" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "percent" | "amount" })} aria-label="Percent or dollars">
                <option value="percent">% off</option>
                <option value="amount">$ off</option>
              </select>
            </div>
          </div>
          <label>
            <span className={small}>Max uses</span>
            <input className={input} inputMode="numeric" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value.replace(/\D/g, "") })} placeholder="No limit" />
          </label>
          <label>
            <span className={small}>Ends</span>
            <input className={input} type="date" min={today} value={f.expiresOn} onChange={(e) => setF({ ...f, expiresOn: e.target.value })} />
          </label>
          <div className="flex gap-2 sm:col-span-4">
            <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create code
            </button>
            <button type="button" onClick={() => { setAdding(false); setMsg(null); }} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-400 hover:text-white">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold hover:bg-slate-700">
          <Plus className="h-4 w-4" /> New code
        </button>
      )}
      {msg && (
        <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
