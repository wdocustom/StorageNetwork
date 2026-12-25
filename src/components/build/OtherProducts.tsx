"use client";

import { ArrowUpFromLine, Armchair, ChevronRight, Flower2, MessageSquareText, PenLine, Rows3, Trophy, type LucideIcon } from "lucide-react";
import type { InstallerPricing } from "@/types/viewModels";

export type DrawerType = "bestseller" | "shelving" | "overhead" | "raisedBed" | "chair" | "other" | "describe";

/** Everything that isn't a tote rack. Products switched off in Settings aren't listed. */
export default function OtherProducts({ pricing, onOpen }: { pricing?: InstallerPricing; onOpen: (d: DrawerType) => void }) {
  const rows: [DrawerType, LucideIcon, string, string, boolean?][] = [
    ["other", PenLine, "Something else", "Name it, set the price"],
    ["bestseller", Trophy, "Bestsellers", "Ready-made layouts"],
    ["shelving", Rows3, "Open shelving", "Tall or short", pricing?.open_shelving_enabled === true],
    ["overhead", ArrowUpFromLine, "Overhead storage", "Ceiling grids", pricing?.overhead_storage_enabled === true],
    ["raisedBed", Flower2, "Raised beds", "Planters", pricing?.raised_bed_enabled === true],
    ["chair", Armchair, "Adirondack chair", "Low Boy", pricing?.adirondack_chair_enabled === true],
    ["describe", MessageSquareText, "Type it out", "Describe a job or ask"],
  ];
  return (
    <section aria-labelledby="other-title">
      <h2 id="other-title" className="mb-1.5 text-sm font-semibold text-slate-400">
        Add something other than a rack
      </h2>
      <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
        {rows
          .filter(([, , , , on]) => on !== false)
          .map(([id, Icon, name, note]) => (
            <li key={id}>
              <button type="button" onClick={() => onOpen(id)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400">
                <Icon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                <span className="font-semibold text-white">{name}</span>
                <span className="min-w-0 flex-1 truncate text-right text-sm text-slate-400">{note}</span>
                <ChevronRight className="-ml-1 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}
