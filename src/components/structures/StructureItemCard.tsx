"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what was tapped in the finished 3D view
//
// A wall opens its wall card; a door, window, vent, pop door or clean-out
// opens its own controls (type, size, wall, where along it, height); the
// run, the roof, the nests and a shed's ramp open theirs. The same controls
// as the side panel's, so a change here is the same change there.
//
// Where it shows: at the top of the side panel on a wide screen (a back
// arrow returns to all the settings), in a sheet above the tab bar on a
// phone or tablet, and over the view in full screen.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import StructureInspector, { NestControls, OpeningCard, RampControls, RunSection, TabLabel } from "@/components/structures/StructureInspector";
import StructureWallCard, { wallSubtitle } from "@/components/structures/StructureWallCard";
import { OPENING_NAMES } from "@/lib/structures/designer/edits";
import type { PickedItem } from "@/lib/structures/render/plan";
import type { StructureSpec } from "@/lib/structures/spec";

const WALL_NAMES = { front: "Front", back: "Back", left: "Left", right: "Right" } as const;

/** Still there to show: a removed opening, a run taken off, no nests or no ramp leaves nothing */
export function itemExists(spec: StructureSpec, item: PickedItem): boolean {
  if (item.kind === "opening") return spec.openings.some((o) => o.id === item.id);
  if (item.kind === "run") return !!spec.coop?.run;
  if (item.kind === "nests") return !!spec.coop && spec.coop.nests.count > 0;
  if (item.kind === "ramp") return !!spec.ramp;
  return true;
}

function titleOf(spec: StructureSpec, item: PickedItem): { title: string; sub?: string } {
  switch (item.kind) {
    case "wall":
      return { title: `${WALL_NAMES[item.wall]} wall`, sub: wallSubtitle(spec, item.wall) };
    case "opening": {
      const o = spec.openings.find((x) => x.id === item.id);
      return { title: o ? `${(OPENING_NAMES as Record<string, string>)[o.type] ?? "Opening"}, ${o.wall} wall` : "Opening" };
    }
    case "run":
      return { title: "The run" };
    case "roof":
      return { title: "Roof" };
    case "nests":
      return { title: "Nest boxes", sub: spec.coop ? `${spec.coop.nests.count} on the ${spec.coop.nests.side} wall` : undefined };
    case "ramp":
      return { title: "Ramp" };
  }
}

/** The tapped thing's controls, without a frame around them */
function ItemBody({ d, item, onPick }: { d: Designer; item: PickedItem; onPick: (item: PickedItem) => void }) {
  const coop = d.spec.kind === "coop" ? d.spec.coop : undefined;
  if (item.kind === "wall") return <StructureWallCard d={d} wall={item.wall} onPick={onPick} />;
  if (item.kind === "roof") return <StructureInspector d={d} tab="roof" />;
  // The run's own section, its title already said above
  if (item.kind === "run")
    return coop ? (
      <TabLabel.Provider value="Run">
        <RunSection d={d} coop={coop} />
      </TabLabel.Provider>
    ) : null;
  const opening = item.kind === "opening" ? d.spec.openings.find((o) => o.id === item.id) : undefined;
  return (
    <div className="px-4 py-3 text-sm">
      {opening && <OpeningCard d={d} o={opening} />}
      {item.kind === "nests" && coop && <NestControls d={d} coop={coop} />}
      {item.kind === "ramp" && <RampControls d={d} />}
    </div>
  );
}

export type ItemCardPlace = "panel" | "sheet" | "overlay";

export default function StructureItemCard({
  d,
  item,
  onClose,
  onPick,
  place,
  className = "",
}: {
  d: Designer;
  item: PickedItem;
  onClose: () => void;
  /** Open another item from this one (a wall's door, its nests) */
  onPick: (item: PickedItem) => void;
  place: ItemCardPlace;
  className?: string;
}) {
  const gone = !itemExists(d.spec, item);
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  // A new item: back to the top, and the title in focus for a screen reader
  const heading = useRef<HTMLHeadingElement>(null);
  const key = item.kind === "opening" ? item.id : item.kind === "wall" ? item.wall : item.kind;
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [key]);
  // The sheet's handle: a swipe down puts it away
  const swipe = useRef<{ y: number; id: number } | null>(null);
  if (gone) return null;
  const { title, sub } = titleOf(d.spec, item);

  const titleBlock: ReactNode = (
    <div className="min-w-0">
      <h2 ref={heading} tabIndex={-1} className="text-base font-bold leading-tight outline-none">
        {title}
      </h2>
      {sub && <p className="mt-0.5 text-[13px] text-slate-400">{sub}</p>}
    </div>
  );
  const close = (
    <button type="button" onClick={onClose} aria-label="Done" className="-mr-1.5 flex h-11 w-11 flex-none items-center justify-center rounded-xl hover:bg-slate-800">
      <X className="h-5 w-5" />
    </button>
  );

  if (place === "panel") {
    return (
      <section aria-label={title} className={className}>
        <div className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900 px-4 pb-3 pt-2">
          <button type="button" onClick={onClose} className="-ml-2 mb-1 flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden /> All settings
          </button>
          {titleBlock}
        </div>
        <ItemBody d={d} item={item} onPick={onPick} />
      </section>
    );
  }

  if (place === "sheet") {
    return (
      <section
        aria-label={title}
        className={`fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex max-h-[calc(52dvh-4rem)] flex-col rounded-t-2xl border-t border-slate-800 bg-slate-900 shadow-[0_-12px_32px_rgba(0,0,0,0.14)] ${className}`}
      >
        <div
          className="touch-none border-b border-slate-800 px-4 pb-2"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            swipe.current = { y: e.clientY, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            const s = swipe.current;
            swipe.current = null;
            if (s && s.id === e.pointerId && e.clientY - s.y > 48) onClose();
          }}
          onPointerCancel={() => (swipe.current = null)}
        >
          <div aria-hidden className="mx-auto mb-1.5 mt-2 h-1 w-10 rounded-full bg-slate-700" />
          <div className="flex items-center justify-between gap-3">
            {titleBlock}
            {close}
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain pb-2">
          <ItemBody d={d} item={item} onPick={onPick} />
        </div>
      </section>
    );
  }

  return (
    <section aria-label={title} className={`flex flex-col rounded-xl bg-slate-950/95 shadow-lg ${className}`}>
      <div className="flex items-center justify-between gap-3 px-4 pt-2">
        {titleBlock}
        {close}
      </div>
      <div className="min-h-0 overflow-y-auto">
        <ItemBody d={d} item={item} onPick={onPick} />
      </div>
    </section>
  );
}
