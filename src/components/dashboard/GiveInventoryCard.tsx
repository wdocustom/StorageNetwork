"use client";

// Partner Portal: give a customer free Smart Inventory for racks they
// already have (see src/app/actions/partner-inventory-gift.ts).

import { useEffect, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Busy, CopyButton, ErrorNote, inputCls, primaryBtn, quietBtn } from "@/components/dashboard/ui";
import { giveRackInventory, listGivenRackInventory, type GivenRack } from "@/app/actions/partner-inventory-gift";

type RackRow = { cols: number; rows: number; hasWheels: boolean };


function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-11 text-slate-300">{label}</span>
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-white disabled:opacity-40"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="w-7 text-center text-lg font-bold tabular-nums text-white">{value}</span>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-white disabled:opacity-40"
      >
        <Plus className="h-4 w-4" />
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

  return (
    <section className="rounded-2xl bg-slate-900 p-4">
      <h2 className="text-lg font-extrabold">Give a customer Smart Inventory</h2>
      <p className="mb-4 mt-1 text-slate-300">Free, for racks they already have. We email them a link for each rack.</p>

      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" aria-label="Customer name" required />
          <input
            className={inputCls}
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
            <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-950 px-3 py-2">
              <span className="w-full font-bold">Rack {i + 1}</span>
              <Stepper label="Wide" value={r.cols} min={1} max={24} onChange={(cols) => setRack(i, { cols })} />
              <Stepper label="High" value={r.rows} min={1} max={10} onChange={(rows) => setRack(i, { rows })} />
              <label className="flex min-h-11 items-center gap-2 text-slate-300">
                <input type="checkbox" checked={r.hasWheels} onChange={(e) => setRack(i, { hasWheels: e.target.checked })} className="h-5 w-5 accent-yellow-400" />
                Wheels
              </label>
              {racks.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove rack ${i + 1}`}
                  onClick={() => setRacks((rs) => rs.filter((_, j) => j !== i))}
                  className="-mr-2 ml-auto flex h-11 w-11 items-center justify-center text-slate-400 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>

        {racks.length < 10 && (
          <button type="button" onClick={() => setRacks((rs) => [...rs, { ...rs[rs.length - 1] }])} className={quietBtn}>
            Add another rack
          </button>
        )}
        <button type="submit" disabled={busy} className={primaryBtn}>
          <Busy on={busy}>Give it to them</Busy>
        </button>
        <ErrorNote>{error}</ErrorNote>
      </form>

      {done && (
        <p role="status" className="mt-4 font-semibold text-emerald-400">
          {done.racks.length === 1 ? "The rack is ready" : `${done.racks.length} racks are ready`}
          {done.emailed ? `, and the email went to ${done.email}.` : ". The email didn't send, so copy the links below and send them yourself."}
        </p>
      )}

      {given.length > 0 && (
        <>
          <h3 className="mt-5 font-bold">Given so far</h3>
          <ul className="divide-y divide-slate-800">
            {given.map((g) => (
              <li key={g.token} className="flex items-center gap-1 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{g.customerName ?? "Customer"}</p>
                  <p className="truncate text-sm text-slate-400">
                    {g.label}, {g.cols} wide, {g.rows} high
                  </p>
                </div>
                <a href={`/rack/${g.token}`} target="_blank" rel="noopener noreferrer" className={`${quietBtn} flex items-center px-2`}>
                  Open
                </a>
                <CopyButton text={`${window.location.origin}/rack/${g.token}`} label="Copy link" className={`${quietBtn} px-2`} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
