"use client";

// Partner Portal: give a customer free Smart Inventory for racks they
// already have (see src/app/actions/partner-inventory-gift.ts).

import { useEffect, useState } from "react";
import { Boxes, CheckCircle2, Copy, Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { giveRackInventory, listGivenRackInventory, type GivenRack } from "@/app/actions/partner-inventory-gift";

type RackRow = { cols: number; rows: number; hasWheels: boolean };

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm text-white outline-none placeholder:text-stone-500 focus:border-yellow-400";

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-9 text-xs text-stone-400">{label}</span>
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-stone-300 disabled:opacity-40"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-6 text-center font-mono text-sm font-bold text-white">{value}</span>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-stone-300 disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function GiveInventoryCard() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [racks, setRacks] = useState<RackRow[]>([{ cols: 5, rows: 4, hasWheels: false }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ racks: GivenRack[]; emailed: boolean; email: string } | null>(null);
  const [given, setGiven] = useState<GivenRack[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    listGivenRackInventory().then(setGiven).catch(() => {});
  }, []);

  const setRack = (i: number, patch: Partial<RackRow>) => setRacks((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await giveRackInventory({ customerName: name, customerEmail: email, racks }).catch(() => ({
      ok: false as const,
      error: "Something went wrong. Please try again.",
    }));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDone({ racks: res.racks, emailed: res.emailed, email: email.trim() });
    setGiven((g) => [...res.racks, ...g]);
    setName("");
    setEmail("");
    setRacks([{ cols: 5, rows: 4, hasWheels: false }]);
  };

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/rack/${token}`);
      setCopied(token);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section className="rounded-2xl border border-emerald-500/20 bg-gradient-to-b from-emerald-500/5 to-slate-900 p-5">
      <div className="mb-1 flex items-center gap-2">
        <Boxes className="h-4 w-4 text-emerald-400" />
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">Give Smart Inventory</h2>
      </div>
      <p className="mb-4 text-sm text-stone-400">
        Free tote inventory for a customer&apos;s existing racks. No job, quote or charge. They get an email with their rack links.
      </p>

      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" aria-label="Customer name" required />
          <input
            className={input}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Customer email"
            aria-label="Customer email"
            required
          />
        </div>

        <ul className="space-y-2">
          {racks.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2">
              <span className="w-14 text-sm font-bold text-white">Rack {i + 1}</span>
              <Stepper label="Wide" value={r.cols} min={1} max={24} onChange={(cols) => setRack(i, { cols })} />
              <Stepper label="High" value={r.rows} min={1} max={10} onChange={(rows) => setRack(i, { rows })} />
              <label className="flex items-center gap-1.5 text-xs text-stone-400">
                <input type="checkbox" checked={r.hasWheels} onChange={(e) => setRack(i, { hasWheels: e.target.checked })} className="accent-yellow-400" />
                Wheels
              </label>
              {racks.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove rack ${i + 1}`}
                  onClick={() => setRacks((rs) => rs.filter((_, j) => j !== i))}
                  className="ml-auto text-stone-500 hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          {racks.length < 10 && (
            <button
              type="button"
              onClick={() => setRacks((rs) => [...rs, { ...rs[rs.length - 1] }])}
              className="flex items-center gap-1.5 text-sm font-semibold text-stone-300 hover:text-white"
            >
              <Plus className="h-4 w-4" /> Add another rack
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="ml-auto flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Give inventory access
          </button>
        </div>
        {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      </form>

      {done && (
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200" role="status">
          <p className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="h-4 w-4" />
            {done.racks.length === 1 ? "Inventory created" : `${done.racks.length} racks created`}
            {done.emailed ? `, emailed to ${done.email}.` : ". The email didn't send; copy the links below to share them."}
          </p>
        </div>
      )}

      {given.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-stone-500">Given</p>
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800">
            {given.map((g) => (
              <li key={g.token} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-white">
                    {g.customerName ?? "Customer"} <span className="text-stone-500">· {g.label} ({g.cols}×{g.rows})</span>
                  </p>
                  <p className="truncate text-xs text-stone-500">{g.customerEmail}</p>
                </div>
                <a href={`/rack/${g.token}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-yellow-400 hover:underline">
                  Open
                </a>
                <button type="button" onClick={() => copy(g.token)} aria-label="Copy rack link" className="text-stone-400 hover:text-white">
                  {copied === g.token ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
