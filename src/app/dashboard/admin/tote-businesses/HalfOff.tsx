"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addBillingMonths, billDay } from "@/lib/plan-bill";
import { adminSetHalfOff } from "@/app/actions/admin-tote-businesses";

/** Give a business half off: its next bills, or saved for MAX with Marketing */
export default function HalfOff({ businessId, when, saved, nextAt }: { businessId: string; when: "now" | "later"; saved: boolean; nextAt: string | null }) {
  const router = useRouter();
  const [months, setMonths] = useState(when === "now" ? 1 : 3);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Which bills it covers, so there's no counting to do
  const bill = (k: number) => billDay(new Date(addBillingMonths(new Date(nextAt!).getTime() / 1000, k) * 1000).toISOString());
  const covers = when === "now" && nextAt ? `Half off: ${Array.from({ length: months }, (_, i) => bill(i)).join("; ")}. Regular price from ${bill(months)}.` : null;
  const run = async (n: number) => {
    const span = n === 1 ? "bill" : `${n} bills`;
    if (when === "now" && !window.confirm(`Make their next ${span} half off? ${covers ?? ""} This replaces any discount they have now. Nothing is charged today.`)) return;
    setBusy(true);
    setNote(null);
    const r = await adminSetHalfOff(businessId, n).catch(() => ({ ok: false as const, error: "That didn't go through. Refresh to see if it saved before trying again." }));
    setBusy(false);
    setNote(r.ok ? { ok: true, text: n ? "Saved." : "Taken back." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  };
  return (
    <details className="mt-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-yellow-400 [&::-webkit-details-marker]:hidden">Give half off</summary>
      <label className="mt-1 block text-sm text-slate-300">
        {when === "now" ? "Next bills at half off" : "Months at half off when they start MAX with Marketing"}
        <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-base">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {covers && <p className="mt-2 text-sm text-slate-300">{covers}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run(months)} className="min-h-11 rounded-xl bg-yellow-400 px-4 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy ? "Saving" : "Save half off"}
        </button>
        {when === "later" && saved && (
          <button type="button" disabled={busy} onClick={() => run(0)} className="min-h-11 rounded-xl bg-slate-800 px-4 text-sm font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-60">
            Take it back
          </button>
        )}
      </div>
      {note && (
        <p role="status" className={`mt-2 text-sm ${note.ok ? "text-emerald-300" : "text-red-400"}`}>
          {note.text}
        </p>
      )}
    </details>
  );
}
