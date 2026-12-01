"use client";

// ═══════════════════════════════════════════════════════════════════════════
// NEEDED FOR THIS BUILD — what the configured build takes, side by side:
//   Materials  live retail cost: whole 2×4s, full plywood sheets for worktops,
//              caster 4-packs, screw boxes (totes shown separately, many
//              buyers already own them)
//   Tools      the plan's own tools checklist, power tools first
// Each opens its own list. Collapsed, it's shorter than the materials card it
// replaced, so it adds nothing to the page's scroll until someone asks.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { trackPlanEvent } from "@/lib/plan-events";
import { Check, ChevronDown, Loader2, ShoppingCart, Wrench } from "lucide-react";
import { estimatePlanMaterials, type BuildNeeds } from "@/app/actions/plan-materials";
import { RETAIL_PRICES_CHECKED } from "@/lib/plan-retail-prices";
import { encodeTotePlanDesign, formatPlanPrice, type TotePlanDesign } from "@/lib/tote-plans";

export type { BuildNeeds };

const dollars = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

/** "Table Saw" → "table saw"; "Drill/Driver" → "drill" (for the one-line preview) */
const shortTool = (t: string) => (t === "Drill/Driver" ? "drill" : t.toLowerCase());

/**
 * The build's materials estimate and tools, re-fetched (debounced) on every
 * design change. One fetch feeds both the live line under the 3D view and
 * this card.
 */
export function useBuildNeeds(design: TotePlanDesign): { needs: BuildNeeds | null; loading: boolean } {
  const [needs, setNeeds] = useState<BuildNeeds | null>(null);
  const [loading, setLoading] = useState(true);
  const key = encodeTotePlanDesign(design);
  useEffect(() => {
    let live = true;
    setLoading(true);
    const t = setTimeout(() => {
      estimatePlanMaterials(design)
        .then((e) => live && setNeeds(e))
        .catch(() => undefined)
        .finally(() => live && setLoading(false));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { needs, loading };
}

export default function BuildNeedsCard({
  needs,
  loading,
  planCents,
}: {
  needs: BuildNeeds | null;
  loading: boolean;
  /**
   * What the plans cost this visitor right now (sale, offer…), in cents;
   * 0 = they have them. Omit when the total is shown elsewhere (the buy card).
   */
  planCents?: number;
}) {
  const [open, setOpen] = useState<{ materials: boolean; tools: boolean }>({ materials: false, tools: false });

  if (!needs && !loading) return null;

  const toggle = (which: "materials" | "tools") => {
    if (!open[which]) trackPlanEvent(which);
    setOpen((o) => ({ ...o, [which]: !o[which] }));
  };
  const power = needs ? needs.tools.slice(0, needs.powerTools) : [];
  // One line: "table saw, miter saw +2"
  const toolsPreview = !needs
    ? "\u00a0"
    : power.length === 0
      ? "Hand tools only"
      : `${power.slice(0, 2).map(shortTool).join(", ")}${power.length > 2 ? ` +${power.length - 2}` : ""}`;

  // Two halves of one card (no box-in-box), so it's no taller than the
  // single materials card it replaced.
  const tile =
    "flex min-w-0 flex-col rounded-xl px-2 py-0.5 text-left transition hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60";

  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-slate-900 px-2 pb-1.5 pt-2">
      <p className="mb-0.5 flex items-center gap-2 px-2 text-base font-bold text-emerald-300">
        Needed for this build
        {loading && <Loader2 className="h-3 w-3 animate-spin text-stone-500" aria-hidden />}
      </p>

      <div className="grid grid-cols-2 divide-x divide-slate-700/60">
        {/* ── Materials ── */}
        <button
          type="button"
          onClick={() => toggle("materials")}
          aria-expanded={open.materials}
          aria-controls="build-needs-materials"
          className={`${tile} ${open.materials ? "bg-white/[0.04]" : ""}`}
        >
          <span className="flex items-center gap-1.5 text-base font-bold text-stone-200">
            <ShoppingCart className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
            Materials
            <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 text-stone-500 transition ${open.materials ? "rotate-180" : ""}`} aria-hidden />
          </span>
          <span className="text-2xl font-black leading-tight text-white">{needs ? `≈ ${dollars(needs.materialsTotal)}` : "…"}</span>
          <span className="truncate text-base leading-snug text-[#C3CEDD]">
            {needs
              ? planCents === undefined
                ? "Lumber and hardware"
                : planCents > 0
                  ? `≈ ${dollars(needs.materialsTotal + planCents / 100)} with ${formatPlanPrice(planCents)} plans`
                  : "Your plans are included"
              : "\u00a0"}
          </span>
        </button>

        {/* ── Tools ── */}
        <button
          type="button"
          onClick={() => toggle("tools")}
          aria-expanded={open.tools}
          aria-controls="build-needs-tools"
          className={`${tile} ${open.tools ? "bg-white/[0.04]" : ""}`}
        >
          <span className="flex items-center gap-1.5 text-base font-bold text-stone-200">
            <Wrench className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
            Tools
            <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 text-stone-500 transition ${open.tools ? "rotate-180" : ""}`} aria-hidden />
          </span>
          <span className="text-2xl font-black leading-tight text-white">{needs ? `${needs.tools.length} tools` : "…"}</span>
          <span className="truncate text-base leading-snug text-[#C3CEDD]">{toolsPreview}</span>
        </button>
      </div>

      {open.materials && needs && (
        <div id="build-needs-materials" className="mt-2 rounded-xl border border-slate-800 bg-slate-950/60">
          <p className="border-b border-slate-800 px-3 py-2 text-base font-bold text-stone-300">Materials</p>
          <ul className="divide-y divide-slate-800 text-base">
            {needs.lines.map((l) => (
              <li key={l.label} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-stone-300">{l.label}</span>
                <span className="text-stone-500">
                  {l.qty} {l.qty === 1 ? l.unit : l.unit === "box" ? "boxes" : `${l.unit}s`} × ${l.unitPrice.toFixed(2)}
                </span>
                <span className="w-16 text-right font-bold text-white">${l.total.toFixed(2)}</span>
              </li>
            ))}
            <li className="flex items-center gap-2 px-3 py-2 text-stone-500">
              <span className="min-w-0 flex-1">
                + {needs.totes.count} totes, if you need them
                {needs.totes.url && (
                  <a
                    href={needs.totes.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackPlanEvent("tote_link")}
                    className="ml-1.5 font-semibold text-yellow-400 hover:underline"
                  >
                    {needs.totes.deal ?? "Home Depot"} →
                  </a>
                )}
              </span>
              <span className="w-24 text-right">
                {needs.totes.regularTotal !== undefined && (
                  <span className="mr-1.5 text-stone-600 line-through">${needs.totes.regularTotal.toFixed(2)}</span>
                )}
                <span className={needs.totes.regularTotal !== undefined ? "font-bold text-emerald-300" : ""}>
                  ${needs.totes.total.toFixed(2)}
                </span>
              </span>
            </li>
          </ul>
          <p className="border-t border-slate-800 px-3 py-2 text-base text-[#C3CEDD]">
            Full boards, sheets, packs and boxes at typical home-center prices ({RETAIL_PRICES_CHECKED}). Prices vary by store and region.
          </p>
        </div>
      )}

      {open.tools && needs && (
        <div id="build-needs-tools" className="mt-2 rounded-xl border border-slate-800 bg-slate-950/60">
          <p className="border-b border-slate-800 px-3 py-2 text-base font-bold text-stone-300">Tools</p>
          <ul className="grid grid-cols-1 gap-x-3 gap-y-2 px-3 py-3 text-base sm:grid-cols-2">
            {needs.tools.map((t, i) => (
              <li key={t} className="flex items-center gap-1.5 text-stone-300">
                <Check className={`h-3 w-3 shrink-0 ${i < needs.powerTools ? "text-yellow-400" : "text-emerald-400"}`} aria-hidden />
                <span className={i < needs.powerTools ? "font-semibold text-white" : ""}>{t}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-slate-800 px-3 py-2 text-base text-[#C3CEDD]">
            The plan&apos;s own checklist for this build. Power tools first. The guide shows where each one is used.
          </p>
        </div>
      )}
    </section>
  );
}
