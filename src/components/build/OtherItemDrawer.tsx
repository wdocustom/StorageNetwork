"use client";

// A one-off: a workbench, an extra shelf, a delivery charge.

import { useState } from "react";
import { useCurrency } from "@/components/currency/CurrencyContext";
import BottomDrawer from "./BottomDrawer";

const field = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

/** "1,250.50" → 1250.5; null when it isn't a price */
export function readPrice(v: string): number | null {
  const n = Number(v.replace(/[$,\s]/g, ""));
  return v.trim() && Number.isFinite(n) && n > 0 && n <= 100_000 ? Math.round(n * 100) / 100 : null;
}

export default function OtherItemDrawer({ isOpen, onClose, onAdd }: { isOpen: boolean; onClose: () => void; onAdd: (name: string, price: number) => void }) {
  const sym = useCurrency().symbol;
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");
  return (
    <BottomDrawer isOpen={isOpen} onClose={onClose} title="Something else" subtitle="Your customer sees this name and price">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const amount = readPrice(price);
          if (!name.trim()) return setError("Say what it is.");
          if (amount === null) return setError("Enter a price above zero.");
          onAdd(name.trim(), amount);
          setName("");
          setPrice("");
          setError("");
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-300">What is it?</span>
          <input className={field} maxLength={120} placeholder="Workbench, 6 ft, 3/4 plywood top" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-300">Price ({sym})</span>
          <input className={field} inputMode="decimal" placeholder="175" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        {error && (
          <p className="text-sm font-semibold text-red-400" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="min-h-12 w-full rounded-xl bg-yellow-400 font-extrabold text-slate-950 hover:bg-yellow-300">
          Add to quote
        </button>
      </form>
    </BottomDrawer>
  );
}
