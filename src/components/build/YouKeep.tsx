"use client";

// What the installer keeps from this quote: price, less the platform fee and
// materials. For their eyes only.

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
import type { MaterialBreakdown } from "@/utils/calculateMaterials";
import type { BuildFeeBreakdown } from "@/app/actions/fee-engine";

const Money = ({ n, minus }: { n: number; minus?: boolean }) => (
  <span className="tabular-nums">
    {minus && "−"}
    <CurrencySymbol />
    {n.toLocaleString()}
  </span>
);

export default function YouKeep({ price, materials, fees, ownPrices }: { price: number; materials: MaterialBreakdown; fees: BuildFeeBreakdown; ownPrices: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl bg-slate-900 px-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center gap-2 text-left">
        <span className="flex-1 font-semibold text-white">
          You keep about <span className="font-extrabold text-emerald-300"><Money n={fees.directNetProfit} /></span>
        </span>
        <span className="text-sm text-slate-400">Only you see this</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <dl className="space-y-1.5 border-t border-slate-800 py-3 text-sm text-slate-300">
          <div className="flex justify-between">
            <dt>Items</dt>
            <dd><Money n={price} /></dd>
          </div>
          <div className="flex justify-between">
            <dt>Platform fee ({fees.directFeePercent})</dt>
            <dd><Money n={fees.directFeeAmount} minus /></dd>
          </div>
          <div className="flex justify-between">
            <dt>Materials{ownPrices ? ", at your prices" : ""}</dt>
            <dd><Money n={materials.totalCost} minus /></dd>
          </div>
          {materials.items.map((m, i) => (
            <div key={i} className="flex justify-between pl-3 text-slate-400">
              <dt>
                {m.name} × {m.qty}
              </dt>
              <dd className="tabular-nums">{m.subtotal.toFixed(2)}</dd>
            </div>
          ))}
          <p className="pt-1 text-slate-400">Before delivery, tax and any discount.</p>
        </dl>
      )}
    </section>
  );
}
