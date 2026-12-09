"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what was tapped in the finished 3D view
//
// A wall opens its wall card; a door, window, vent, pop door or clean-out
// opens its own controls (type, size, wall, where along it, height); the
// run opens the run's. The same controls as the side panel's, so a change
// here is the same change there.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect } from "react";
import { X } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { OpeningCard, RunSection } from "@/components/structures/StructureInspector";
import StructureWallCard from "@/components/structures/StructureWallCard";
import { OPENING_NAMES } from "@/lib/structures/designer/edits";
import type { PickedItem } from "@/lib/structures/render/plan";

export default function StructureItemCard({ d, item, onClose, className = "" }: { d: Designer; item: PickedItem; onClose: () => void; className?: string }) {
  const opening = item.kind === "opening" ? d.spec.openings.find((o) => o.id === item.id) : undefined;
  const coop = d.spec.kind === "coop" ? d.spec.coop : undefined;
  // Gone (removed, or the run taken off): nothing left to show
  const gone = (item.kind === "opening" && !opening) || (item.kind === "run" && !coop?.run);
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  if (gone) return null;
  if (item.kind === "wall") return <StructureWallCard d={d} wall={item.wall} onClose={onClose} className={className} />;

  const title = opening ? `${(OPENING_NAMES as Record<string, string>)[opening.type] ?? "Opening"}, ${opening.wall} wall` : "The run";
  return (
    <section aria-label={title} className={`rounded-xl bg-slate-950/95 p-3 text-sm shadow-lg ${className}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <b className="block text-[15px]">{title}</b>
        <button type="button" onClick={onClose} aria-label="Done" className="-m-1.5 flex h-10 w-10 flex-none items-center justify-center rounded-lg hover:bg-slate-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      {opening && <OpeningCard d={d} o={opening} />}
      {item.kind === "run" && coop && <RunSection d={d} coop={coop} />}
    </section>
  );
}
