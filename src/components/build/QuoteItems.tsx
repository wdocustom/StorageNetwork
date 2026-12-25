"use client";

// What's on the quote so far.

import { Loader2, Plus, X } from "lucide-react";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
import { levelsOn, stackSizeLabel } from "@/lib/stacked-units";
import type { UnitConfig, UnitOption } from "./types";
import { isRackUnit } from "./unitOptions";

const OPTIONS: [UnitOption, string][] = [
  ["top", "Top"],
  ["wheels", "Wheels"],
  ["totes", "Totes"],
];

export interface QuoteLine {
  key: string;
  /** Any unit of the line; removing it removes a whole bestseller */
  unit: UnitConfig;
  index: number;
  name: string;
  note: string;
  price: number;
}

const withList = (u: { totes?: boolean; wheels?: boolean; top?: boolean }) => {
  const has = [u.totes && "totes", u.wheels && "wheels", u.top && "top"].filter(Boolean) as string[];
  return has.length ? `With ${has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)}` : has[0]}` : "Frame only";
};

/** A bestseller, or a rack with levels stacked on it, is several racks but one line */
export function quoteLines(units: UnitConfig[]): QuoteLine[] {
  const lines: QuoteLine[] = [];
  const seen = new Set<string>();
  units.forEach((u, index) => {
    const indoor = u.indoorDelivery ? (u.indoorDeliveryFee ?? 0) : 0;
    if (u.presetGroup) {
      if (seen.has(u.presetGroup)) return;
      seen.add(u.presetGroup);
      const group = units.filter((g) => g.presetGroup === u.presetGroup);
      lines.push({
        key: u.presetGroup,
        unit: u,
        index,
        name: u.presetName ?? "Bestseller",
        note: `${group.map((g) => `${g.cols} × ${g.rows}`).join(" + ")}. ${withList({ totes: u.hasTotes, wheels: group.some((g) => g.hasWheels), top: group.some((g) => g.hasTop) })}`,
        price: group.reduce((s, g) => s + (g.price || 0) + (g.indoorDelivery ? (g.indoorDeliveryFee ?? 0) : 0), 0),
      });
      return;
    }
    // Levels stacked on a rack are part of its line
    if (u.onTop && index > 0) return;
    const levels = levelsOn(units, index);
    const rack = isRackUnit(u);
    // A saved bestseller comes back as one rack with its own description
    const saved = rack && !!u.desc && /slots/.test(u.desc);
    lines.push({
      key: u.id,
      unit: u,
      index,
      name: levels.length ? `Rack, ${stackSizeLabel(u, levels)}` : rack && !saved ? `${u.unitType === "mini" ? "Mini rack" : "Rack"}, ${u.cols} wide × ${u.rows} high` : (u.desc ?? "Item"),
      note: rack ? withList({ totes: u.hasTotes, wheels: u.hasWheels, top: u.hasTop }) : u.overheadGridPresetId ? withList({ totes: u.hasTotes }) : u.quantity && u.quantity > 1 ? `${u.quantity} of them` : "",
      price: (u.price || 0) + indoor + levels.reduce((s, l) => s + (l.price || 0), 0),
    });
  });
  return lines;
}

export default function QuoteItems({
  units,
  onRemove,
  indoorFee,
  onIndoor,
  onAddOption,
  onUndoOption,
  optionBusy,
}: {
  units: UnitConfig[];
  onRemove: (id: string) => void;
  indoorFee?: number;
  onIndoor: (index: number, on: boolean) => void;
  /** Editing a saved quote: add a top, wheels or totes to a rack already on it */
  onAddOption?: (id: string, o: UnitOption) => void;
  onUndoOption: (id: string, o: UnitOption) => void;
  optionBusy: string | null;
}) {
  return (
    <ul className="divide-y divide-slate-800">
      {quoteLines(units).map(({ key, unit: u, index, name, note, price }) => (
        <li key={key} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-white">{name}</p>
            {note && <p className="text-sm text-slate-400">{note}</p>}
            {indoorFee !== undefined && (
              <label className="mt-1 flex min-h-9 w-fit cursor-pointer items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={!!u.indoorDelivery} onChange={(e) => onIndoor(index, e.target.checked)} className="h-4 w-4 accent-yellow-400 [color-scheme:dark]" />
                <span>
                  Bring it indoors (+<CurrencySymbol />
                  {indoorFee})
                </span>
              </label>
            )}
            {onAddOption && isRackUnit(u) && (
              <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
                {OPTIONS.map(([opt, label]) => {
                  const parts = [u, ...levelsOn(units, index)];
                  const added = u.addedOptions?.[opt] === undefined ? undefined : parts.reduce((s, p) => s + (p.addedOptions?.[opt] ?? 0), 0);
                  if (added !== undefined)
                    return (
                      <button key={opt} type="button" onClick={() => onUndoOption(u.id, opt)} aria-label={`Take off the added ${label.toLowerCase()}`} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-400/15 px-3 text-sm font-semibold text-emerald-300">
                        {label} +<CurrencySymbol />
                        {added.toLocaleString()} <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    );
                  if (opt === "top" ? u.hasTop || u.unitType === "mini" : opt === "wheels" ? u.hasWheels : u.hasTotes) return null;
                  return (
                    <button key={opt} type="button" onClick={() => onAddOption(u.id, opt)} disabled={!!optionBusy} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
                      {optionBusy === `${u.id}:${opt}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Plus className="h-3.5 w-3.5 text-yellow-400" aria-hidden />} {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <span className="shrink-0 pt-px font-bold tabular-nums text-white">
            <CurrencySymbol />
            {price.toLocaleString(undefined, { minimumFractionDigits: price % 1 ? 2 : 0, maximumFractionDigits: 2 })}
          </span>
          <button type="button" onClick={() => onRemove(u.id)} aria-label={`Remove ${name}`} className="-mr-2 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
