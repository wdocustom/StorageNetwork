"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — "Your design in detail"
//
// Every choice read back, one card per designer tab, each with a Change
// link to that tab's controls (the phone sheet, or the side panel's
// section on a wide screen). The words come from lib/structures/summary.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import type { CheckTab } from "@/lib/structures/checks";
import { designSummary } from "@/lib/structures/summary";

export default function StructureSummary({ d, onChange }: { d: Designer; onChange: (tab: CheckTab) => void }) {
  const sections = useMemo(() => designSummary(d.spec, d.framing), [d.spec, d.framing]);
  return (
    <details id="design-detail" className="group mt-6 scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 hover:bg-slate-800/60 [&::-webkit-details-marker]:hidden sm:px-5">
        <span>
          <span className="block text-lg font-extrabold text-white">Your design in detail</span>
          <span className="block text-sm text-slate-400">Every choice you made, read back in one place</span>
        </span>
        <ChevronDown aria-hidden className="h-5 w-5 flex-none text-yellow-300 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="grid items-start gap-3 border-t border-slate-800 p-3 sm:grid-cols-2 sm:p-4">
        {sections.map((s) => (
          <section key={s.id} aria-labelledby={`detail-${s.id}`} className="rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 py-1 pl-3 pr-1">
              <h3 id={`detail-${s.id}`} className="text-[15px] font-bold text-white">
                {s.title}
              </h3>
              <button
                type="button"
                onClick={() => onChange(s.tab)}
                aria-label={`Change: ${s.title}`}
                className="min-h-11 rounded-lg px-3 text-sm font-semibold text-yellow-300 hover:bg-yellow-400/10"
              >
                Change
              </button>
            </div>
            <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
              {s.rows.map((r, i) => (
                <div key={i} className="contents">
                  <dt className="text-slate-400">{r.label}</dt>
                  <dd className="text-white">{r.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </details>
  );
}
