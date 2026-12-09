"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — "Your design in detail"
//
// Every choice read back, one card per designer tab, each with a Change
// link to that tab's controls (the phone sheet, or the side panel's
// section on a wide screen). The words come from lib/structures/summary.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo } from "react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import type { CheckTab } from "@/lib/structures/checks";
import { designSummary } from "@/lib/structures/summary";

export default function StructureSummary({ d, onChange }: { d: Designer; onChange: (tab: CheckTab) => void }) {
  const sections = useMemo(() => designSummary(d.spec, d.framing), [d.spec, d.framing]);
  return (
    <section id="design-detail" aria-labelledby="design-detail-heading" className="mt-6 scroll-mt-20">
      <h2 id="design-detail-heading" className="text-lg font-extrabold">
        Your design in detail
      </h2>
      <p className="mt-0.5 text-sm text-slate-300">Everything you chose, in one place. Change any of it before you get the plan.</p>
      <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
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
    </section>
  );
}
