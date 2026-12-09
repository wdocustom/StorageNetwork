"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the designer
//
//   ┌──────────────────────────────────────────┬──────────────┐
//   │ size label            Finished X-ray Framing │  controls   │
//   │                 3D view                  │  (scrolls)   │
//   │ selected member   undo redo recenter     │              │
//   ├──────────────────────────────────────────┤              │
//   │ issues: errors block the plan, warnings don't            │
//   └──────────────────────────────────────────┴──────────────┘
// On a phone the controls drop below the view.
//
// Below the view: the materials list, priced at Home Depot (near the buyer
// once they give a ZIP). The cut list, drawings and the build guide are
// later phases; the frame shown here is the real one the plans are built from.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, CheckCircle2, Loader2, Maximize, Redo2, Undo2, XCircle } from "lucide-react";
import StructureInspector from "@/components/structures/StructureInspector";
import StructureMaterials from "@/components/structures/StructureMaterials";
import type { StructureView, StructureViewportProps } from "@/components/structures/StructureViewport3D";
import { useStructureDesigner } from "@/components/structures/useStructureDesigner";
import { formatFeetInches, formatInches } from "@/lib/builder/units";
import { getStructureStock } from "@/lib/structures/catalog";

const StructureViewport3D = dynamic(() => import("@/components/structures/StructureViewport3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-stone-400" />
    </div>
  ),
});

const VIEWS: { id: StructureView; label: string }[] = [
  { id: "finished", label: "Finished" },
  { id: "xray", label: "X-ray" },
  { id: "framing", label: "Framing" },
  { id: "inside", label: "Inside" },
];

const ft = (inches: number) => {
  const f = inches / 12;
  return Number.isInteger(f) ? `${f}′` : formatFeetInches(inches);
};

export default function StructureDesigner() {
  const d = useStructureDesigner();
  const { spec, framing, validation, view, selected } = d;
  const [stats, setStats] = useState<Parameters<NonNullable<StructureViewportProps["onStats"]>>[0] | null>(null);
  const onStats = useCallback((s: NonNullable<typeof stats>) => setStats(s), []);

  const fitKey = [spec.width, spec.depth, spec.wallHeight, spec.roof.style, spec.roof.pitch, spec.roof.eaveOverhang].join("|");
  const pitches =
    spec.roof.style === "saltbox" && spec.roof.saltbox ? `${spec.roof.pitch}/12 and ${spec.roof.saltbox.steepPitch}/12` : spec.roof.style === "gambrel" && spec.roof.gambrel ? `${spec.roof.gambrel.lowerPitch}/12 and ${spec.roof.gambrel.upperPitch}/12` : `${spec.roof.pitch}/12`;
  const label = `${ft(spec.width)} × ${ft(spec.depth)} ${spec.roof.style} · ${pitches} · ${formatInches(spec.wallHeight)} walls`;

  return (
    <div className="min-h-screen bg-[#fbfaf7] text-stone-900">
      <header className="bg-[#e6cfa6] px-4 pb-5 pt-4 sm:px-[5vw]">
        <div className="mx-auto max-w-[1400px]">
          <p className="text-sm font-semibold uppercase tracking-wide text-stone-700">Storage Network Plans · Preview</p>
          <h1 className="mt-1 max-w-[28ch] text-[clamp(26px,3.4vw,40px)] font-extrabold leading-[1.05]">Design a shed or chicken coop in 3D, framed member by member</h1>
          <p className="mt-2 max-w-[62ch] text-stone-700">
            Pick a size, a roof and where the doors go. For a coop, say how many birds: nests, roosts and vents are sized for the flock. The framing
            updates with every change: every stud, header and rafter is the one the plans will call for.
          </p>
          {/* Nothing to buy here yet: say so, and point to the plans that are for sale */}
          <p className="mt-3 inline-block rounded-lg bg-white/70 px-3 py-1.5 text-sm font-semibold text-stone-800">
            Shed and coop plans are coming soon. This designer is a preview.{" "}
            <a href="/plans" className="underline underline-offset-2">
              Tote rack plans are available now
            </a>
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4 sm:px-[5vw] lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="relative h-[clamp(380px,62vh,680px)] overflow-hidden rounded-2xl bg-gradient-to-b from-[#d9e6ee] to-[#f4efe6] shadow-[0_1px_0_#ddd2c0]">
            <StructureViewport3D
              spec={spec}
              members={framing.members}
              slabs={d.slabs}
              view={view}
              floorTop={framing.floor.floorTop}
              selectedId={selected?.id ?? null}
              onSelect={d.select}
              frameRequest={d.frameRequest}
              fitKey={fitKey}
              onStats={onStats}
            />

            <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
              <div className="pointer-events-auto rounded-xl bg-white/95 px-3 py-2 text-sm shadow-lg">
                <b className="block font-extrabold">{label}</b>
                <span className="text-stone-500">
                  {framing.stats.memberCount} framing members · {Math.round(framing.stats.area)} sq ft
                </span>
              </div>
              <div role="group" aria-label="View" className="pointer-events-auto inline-flex gap-0.5 rounded-xl border border-stone-200 bg-white p-0.5 shadow-lg">
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={view === v.id}
                    onClick={() => d.setView(v.id)}
                    className="min-h-[40px] rounded-lg px-3 text-sm font-medium aria-pressed:bg-blue-700 aria-pressed:text-white"
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2">
              <div className="pointer-events-auto max-w-[min(100%,22rem)]">
                {selected ? (
                  <div className="rounded-xl bg-white/95 px-3 py-2 text-sm shadow-lg">
                    <b className="block">{selected.label}</b>
                    <span className="text-stone-600">
                      {getStructureStock(selected.stock)?.label ?? selected.stock} · cut to {formatInches(Math.round(selected.length * 16) / 16)}
                    </span>
                    <span className="block font-mono text-[11px] text-stone-400">{selected.id}</span>
                  </div>
                ) : (
                  view !== "finished" && (
                    <span className="rounded-lg bg-white/90 px-2.5 py-1.5 text-[13px] text-stone-600 shadow">
                      {view === "inside" ? "Drag to look around. Tap a stud or rafter to see its cut" : "Tap a member to see its cut"}
                    </span>
                  )
                )}
              </div>
              <div className="pointer-events-auto flex gap-1.5">
                <button type="button" onClick={d.undo} disabled={!d.canUndo} aria-label="Undo" className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-white shadow disabled:opacity-40">
                  <Undo2 className="h-5 w-5" />
                </button>
                <button type="button" onClick={d.redo} disabled={!d.canRedo} aria-label="Redo" className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-white shadow disabled:opacity-40">
                  <Redo2 className="h-5 w-5" />
                </button>
                <button type="button" onClick={d.frame} aria-label="Recenter" className="flex h-11 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-sm font-medium shadow">
                  <Maximize className="h-4 w-4" /> <span className="hidden sm:inline">Recenter</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3" aria-live="polite">
            {validation.ok ? (
              <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> The framing checks out for this design.
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm font-medium text-red-700">
                <XCircle className="h-4 w-4" /> {validation.errors.length} {validation.errors.length === 1 ? "thing needs" : "things need"} fixing before this can become a
                plan:
              </p>
            )}
            <ul className="mt-1 space-y-1 break-words text-sm">
              {validation.errors.map((e, i) => (
                <li key={`e${i}`} className="text-red-700">
                  {e.message}
                </li>
              ))}
              {validation.warnings.map((w, i) => (
                <li key={`w${i}`} className="flex gap-1.5 text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" /> {w.message}
                </li>
              ))}
            </ul>
            {/* Browser-only numbers: shown once the 3D view reports, so the server's render matches */}
            {stats && (
              <p className="mt-2 break-words font-mono text-[11px] text-stone-400">
                framed in {d.ms.toFixed(1)} ms · {stats.groups} member shapes · {stats.calls} draw calls · {Math.round(stats.triangles / 1000)}k triangles
              </p>
            )}
          </div>

          <StructureMaterials d={d} />
        </div>

        <aside aria-label="Design controls" className="rounded-2xl border border-stone-200 bg-white lg:max-h-[calc(100vh-2rem)] lg:overflow-auto lg:sticky lg:top-4 lg:self-start">
          <StructureInspector d={d} />
        </aside>
      </main>
    </div>
  );
}
