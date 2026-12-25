"use client";

// ═══════════════════════════════════════════════════════════════════════════
// PLAN RACK 3D — a whole DIY plan design in 3D, built the way the plan
// builds it: 2×4 ripped rails, every module where it goes (side by side
// within a unit, upper tiers stacked), units side by side. Positions come
// from designLayout, the same layout as the system map and the PDF.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { CASTER_IN, designLayout, isMiniDesign, isMiniUnit, type TotePlanDesign } from "@/lib/tote-plans";
import type { StackedModule3D } from "@/components/visualizer/Rack3D";

// Browser only (ssr: false): WebGL can't render on the server, and this
// keeps three.js (~1 MB) out of the server bundle.
const Rack3D = dynamic(() => import("@/components/visualizer/Rack3D"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-stone-400" />
    </div>
  ),
});

/** Every module of a design, placed for the 3D view (inches). */
export function planModules3D(design: TotePlanDesign): StackedModule3D[] {
  const layout = designLayout(design);
  return layout.modules.map((m) => {
    const unit = design.units[m.unitIndex];
    // The layout lifts rolling units by the plan's caster height; the 3D
    // adds its own caster model's height instead.
    const y = m.y - (unit.hasWheels ? CASTER_IN : 0);
    const topY = Math.max(...layout.modules.filter((o) => o.unitIndex === m.unitIndex).map((o) => o.y));
    return {
      x: m.x,
      y,
      cols: m.cols,
      rows: m.rows,
      rolling: unit.hasWheels,
      hasWheels: unit.hasWheels && y === 0,
      hasTop: unit.hasTop && !unit.stack && m.y === topY,
      // Peaked rack: plywood only where no level stands on this module
      ...(unit.hasTop && unit.stack
        ? {
            tops: layout.units[m.unitIndex].tops
              .filter((t) => Math.abs(t.y - (m.y + m.h)) < 0.01)
              .map((t) => ({ from: Math.max(t.x, m.x) - m.x, to: Math.min(t.x + t.w, m.x + m.w) - m.x }))
              .filter((t) => t.to - t.from > 0.01),
          }
        : {}),
      sideways: m.sideways,
      toteType: unit.toteType,
      ...(isMiniUnit(unit) ? { mini: true } : {}),
    };
  });
}

export default function PlanRack3D({ design }: { design: TotePlanDesign }) {
  const modules = useMemo(() => planModules3D(design), [design]);
  const first = design.units[0];
  return (
    <Rack3D
      cols={first.cols}
      rows={first.rows}
      toteType={first.toteType === "GM" ? "GM" : "HDX"}
      toteColor="black"
      unitType={isMiniDesign(design) ? "mini" : "standard"}
      orientation={first.sideways ? "sideways" : "standard"}
      hasTotes={false}
      hasWheels={first.hasWheels}
      hasTop={first.hasTop}
      use2x4Rails
      stackedModules={modules}
      // The rack is the subject here: no diagonal watermark over it
      watermarkText=""
    />
  );
}
