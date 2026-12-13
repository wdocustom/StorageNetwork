"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — one wall, tapped in the 3D view or the plan
//
// What a buyer reaches for on a wall: how long it is (the building's width
// or depth), how tall the walls are, its siding and color (an accent wall),
// what's in it, and on a coop whether the run and the nests go on it.
// Everything edits the spec through designer/edits.ts, as the side panel
// does; this is a shortcut to the same controls.
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import { ChevronRight, Plus, X } from "lucide-react";
import { ConfirmRemove } from "@/components/structures/StructureInspector";
import { openingName } from "@/lib/structures/opening-name";
import type { PickedItem } from "@/lib/structures/render/plan";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { formatFeetInches, formatInches } from "@/lib/builder/units";
import {
  addOpening,
  addRun,
  OPENING_NAMES,
  openingTypesFor,
  removeOpening,
  setCoop,
  setRun,
  setSize,
  setWallFinish,
  sizeLimits,
  type DesignerOpeningType,
} from "@/lib/structures/designer/edits";
import { SIDING_COLORS, SIDING_LABELS, wallColor, wallSiding, type Siding } from "@/lib/structures/render/finishes";
import { FACINGS, wallFacings } from "@/lib/structures/site";
import { PRECUT_WALL_HEIGHT, TALL_PRECUT_WALL_HEIGHT, type StructureSpec, type WallId } from "@/lib/structures/spec";

const WALL_NAMES: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };

/** Lengths offered as chips, feet: the common ones within what the designer frames, and the current one */
function lengthChoices(spec: StructureSpec, along: "width" | "depth"): number[] {
  const lim = sizeLimits(spec)[along];
  const common = spec.kind === "coop" ? [3, 4, 5, 6, 8, 10, 12, 16] : [8, 10, 12, 14, 16, 20, 24];
  const now = spec[along] / 12;
  return [...new Set([...common.filter((f) => f * 12 >= lim.min && f * 12 <= lim.max), now])].sort((a, b) => a - b);
}

/** Wall heights offered as chips, inches: low ones for coops, the precut heights for sheds, and the current one */
function heightChoices(spec: StructureSpec): number[] {
  const common = spec.kind === "coop" ? [48, 60, 72, PRECUT_WALL_HEIGHT] : [PRECUT_WALL_HEIGHT, TALL_PRECUT_WALL_HEIGHT, 120];
  return [...new Set([...common, spec.wallHeight])].sort((a, b) => a - b);
}

function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className="min-h-9 rounded-full border border-slate-800 bg-slate-800/60 px-3 text-[13px] font-semibold aria-pressed:border-yellow-400 aria-pressed:bg-yellow-400/10 aria-pressed:text-yellow-200"
    >
      {children}
    </button>
  );
}

/** "12′ long, faces south": under the wall's name */
export function wallSubtitle(spec: StructureSpec, wall: WallId): string {
  const length = wall === "front" || wall === "back" ? spec.width : spec.depth;
  const facing = spec.site.facing ? FACINGS.find((f) => f.id === wallFacings(spec.site.facing!)[wall])?.label : null;
  return `${formatFeetInches(length)} long${facing ? `, faces ${facing.toLowerCase()}` : ""}`;
}

/** One thing in the wall: its name and size opens it; the × asks, then removes it */
function InWallRow({ label, detail, onOpen, remove }: { label: string; detail?: string; onOpen: () => void; remove?: { name: string; go: () => void } }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="border-b border-slate-800 last:border-0">
      <div className="flex items-center">
        <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left hover:bg-slate-800">
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-slate-100">{label}</span>
            {detail && <span className="text-slate-400"> {detail}</span>}
          </span>
          <ChevronRight className="h-4 w-4 flex-none text-slate-500" aria-hidden />
        </button>
        {remove && (
          <button
            type="button"
            aria-label={`Remove ${remove.name}`}
            aria-expanded={asking}
            onClick={() => setAsking((a) => !a)}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {asking && remove && <ConfirmRemove name={remove.name} onRemove={remove.go} onKeep={() => setAsking(false)} />}
      {asking && <div className="h-2" />}
    </li>
  );
}

export default function StructureWallCard({ d, wall, onPick, listRun = true }: { d: Designer; wall: WallId; onPick: (item: PickedItem) => void; /** The plan has no run card to open */ listRun?: boolean }) {
  const { spec } = d;
  const along: "width" | "depth" = wall === "front" || wall === "back" ? "width" : "depth";
  const length = spec[along];
  const name = `${WALL_NAMES[wall]} wall`;
  const own = spec.finishes.perWall?.[wall];
  const on = spec.openings.filter((o) => o.wall === wall).sort((a, b) => a.offset - b.offset);
  const coop = spec.kind === "coop" ? spec.coop : undefined;
  const leanTo = spec.roof.style === "lean-to";

  const add = (type: DesignerOpeningType) => d.change((s) => addOpening(s, type, wall).spec);
  const nestsHere = !!coop && coop.nests.count > 0 && coop.nests.side === wall;
  const runHere = listRun && !!coop?.run && coop.run.side === wall;
  const moveRunHere = () => d.change((s) => (s.coop?.run ? setRun(s, { side: wall }) : setRun(addRun(s), { side: wall })));

  return (
    <div className="px-4 py-3 text-sm">
      <div className="mb-2.5">
        <div className="mb-1 text-[13px] text-slate-400">Length (the building&apos;s {along})</div>
        <div role="group" aria-label={`${name} length`} className="flex flex-wrap gap-1.5">
          {lengthChoices(spec, along).map((f) => (
            <Chip key={f} on={Math.abs(f * 12 - length) < 1e-6} onClick={() => d.change((s) => setSize(s, { [along]: f * 12 }))}>
              {Number.isInteger(f) ? `${f}′` : formatFeetInches(f * 12)}
            </Chip>
          ))}
        </div>
      </div>

      <div className="mb-2.5">
        <div className="mb-1 text-[13px] text-slate-400">{leanTo ? "Wall height (the low wall; the high wall follows the slope)" : "Wall height (all four walls)"}</div>
        <div role="group" aria-label="Wall height" className="flex flex-wrap gap-1.5">
          {heightChoices(spec).map((h) => (
            <Chip key={h} on={Math.abs(h - spec.wallHeight) < 1e-6} onClick={() => d.change((s) => setSize(s, { wallHeight: h }))}>
              {formatFeetInches(h)}
            </Chip>
          ))}
        </div>
      </div>

      <div className="mb-2.5">
        <div className="mb-1 text-[13px] text-slate-400">Siding on this wall</div>
        <div role="group" aria-label={`${name} siding`} className="flex flex-wrap gap-1.5">
          {(Object.keys(SIDING_LABELS) as Siding[]).map((t) => (
            <Chip key={t} on={wallSiding(spec, wall) === t} onClick={() => d.change((s) => setWallFinish(s, wall, { siding: t }))}>
              {SIDING_LABELS[t]}
            </Chip>
          ))}
        </div>
        <div role="group" aria-label={`${name} color`} className="mt-2 flex flex-wrap items-center gap-2">
          {SIDING_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={wallColor(spec, wall) === c.id}
              aria-label={c.label}
              title={c.label}
              onClick={() => d.change((s) => setWallFinish(s, wall, { color: c.id }))}
              style={{ background: c.hex }}
              className="h-8 w-8 rounded-full border-2 border-white/10 aria-pressed:outline aria-pressed:outline-[3px] aria-pressed:outline-offset-2 aria-pressed:outline-yellow-400"
            />
          ))}
          {own && (
            <button type="button" onClick={() => d.change((s) => setWallFinish(s, wall, { siding: undefined, color: undefined }))} className="text-[13px] font-semibold text-yellow-300 underline underline-offset-2">
              Same as the rest
            </button>
          )}
        </div>
      </div>

      <div className="mb-1">
        <div className="mb-1 text-[13px] text-slate-400">In this wall</div>
        {on.length || nestsHere || runHere ? (
          <ul className="mb-2 rounded-xl border border-slate-800 px-1">
            {on.map((o) => (
              <InWallRow
                key={o.id}
                label={((OPENING_NAMES as Record<string, string>)[o.type] ?? "Opening").replace(" (hardware cloth)", "").replace(" (build them)", "")}
                detail={`${formatInches(o.width)} × ${formatInches(o.height)}`}
                onOpen={() => onPick({ kind: "opening", id: o.id })}
                remove={{ name: openingName(spec.openings, o.id), go: () => d.change((s) => removeOpening(s, o.id)) }}
              />
            ))}
            {nestsHere && <InWallRow label="Nest boxes" detail={`${coop!.nests.count}`} onOpen={() => onPick({ kind: "nests" })} />}
            {runHere && <InWallRow label="The run" detail={`${formatFeetInches(coop!.run!.length)} out`} onOpen={() => onPick({ kind: "run" })} />}
          </ul>
        ) : (
          <p className="mb-1.5 text-[13px] text-slate-400">Nothing yet</p>
        )}
        <div role="group" aria-label={`Add to the ${name.toLowerCase()}`} className="flex flex-wrap gap-1.5">
          {openingTypesFor(spec).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => add(t)}
              aria-label={`Add a ${OPENING_NAMES[t].toLowerCase()} to the ${name.toLowerCase()}`}
              className="flex min-h-9 items-center gap-1 rounded-full border border-dashed border-slate-700 px-2.5 text-[13px] font-medium text-slate-200 hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> {OPENING_NAMES[t].replace(" (hardware cloth)", "").replace(" (build them)", "")}
            </button>
          ))}
        </div>
      </div>

      {coop && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-800 pt-2.5">
          <Chip on={coop.run?.side === wall} onClick={moveRunHere} label={`Run on the ${name.toLowerCase()}`}>
            {coop.run?.side === wall ? "The run is here" : coop.run ? "Move the run here" : "Add a run here"}
          </Chip>
          {coop.nests.count > 0 && (
            <Chip on={coop.nests.side === wall} onClick={() => d.change((s) => setCoop(s, { nests: { ...s.coop!.nests, side: wall } }))} label={`Nests on the ${name.toLowerCase()}`}>
              {coop.nests.side === wall ? "The nests are here" : "Move the nests here"}
            </Chip>
          )}
        </div>
      )}
    </div>
  );
}
