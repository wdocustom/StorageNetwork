"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the 3D build guide (/designs/<token>/build)
//
// Walks a paid shed or coop design one step at a time, from the same steps
// the building plans print (build-steps.ts): the pieces a step adds show in
// yellow, everything built before stays, everything still to come is
// hidden, and the camera glides to look at the step from where a builder
// would stand. The step card says what to do, what to check, the parts by
// cut-list mark (tap one to find it in 3D) and the materials.
//
// Progress (the step open and the steps ticked off) is kept on the device
// per design, so a builder can pick up on site where they left off. A link
// to one step (?step=wall-front) opens it; the plans' step pages link here.
// Everything is computed in the browser from the design: no network needed
// once the page has loaded, except the optional reworded steps.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, Camera, Check, ChevronLeft, ChevronRight, Lightbulb, ListChecks, Loader2, Maximize, X } from "lucide-react";
import { writePlanSteps } from "@/app/actions/structure-plans";
import { preloadSnapshotLogo, takeSnapshot } from "@/components/structures/snapshot";
import { formatFeetInches } from "@/lib/builder/units";
import { buildSteps, type BuildPhase } from "@/lib/structures/build-steps";
import { cutList, sheetCodes, stepSheet } from "@/lib/structures/drawings";
import { frameStructure } from "@/lib/structures/framing";
import { guideFrame, membersOfMark, progressKey, readProgress, stepFromParam } from "@/lib/structures/guide";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { projectHeadline } from "@/lib/structures/projects";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import type { StepWritings } from "@/lib/structures/step-writer";

const StructureViewport3D = dynamic(() => import("@/components/structures/StructureViewport3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-slate-500" />
    </div>
  ),
});

const PHASE_NAMES: Record<BuildPhase, string> = {
  site: "Site and foundation",
  floor: "Floor",
  walls: "Walls",
  roof: "Roof framing",
  skin: "Roofing and siding",
  openings: "Doors and windows",
  extras: "Finishing",
};

const ft = (n: number) => formatFeetInches(Math.round(n * 16) / 16);
const nominal = (s: string) => s.replace("x", "×");
const EMPTY = new Set<string>();

export default function StructureGuide({ token, name, spec }: { token: string; name: string; spec: StructureSpec }) {
  const { framing, slabs, steps, rows, markOf, codes } = useMemo(() => {
    const framing = frameStructure(spec);
    const slabs = buildSurfaces(spec, framing);
    const lines = takeoff(spec, framing, slabs).lines;
    const rows = cutList(framing.members);
    const markOf = new Map<string, string>();
    for (const r of rows) for (const id of r.ids) markOf.set(id, r.mark);
    return { framing, slabs, steps: buildSteps(spec, framing, lines), rows, markOf, codes: sheetCodes(framing) };
  }, [spec]);
  const rowOf = useMemo(() => new Map(rows.map((r) => [r.mark, r])), [rows]);

  // ── Where we are ───────────────────────────────────────────────────────
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const saved = readProgress(window.localStorage.getItem(progressKey(token)), steps);
    const linked = stepFromParam(new URLSearchParams(window.location.search).get("step"), steps);
    setStep(linked ?? saved.step);
    setDone(saved.done);
    setReady(true);
    preloadSnapshotLogo();
  }, [token, steps]);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(progressKey(token), JSON.stringify({ step, done }));
    } catch {
      // Private mode or full: progress just isn't kept
    }
    const url = new URL(window.location.href);
    url.searchParams.set("step", steps[step].id);
    window.history.replaceState(null, "", url);
  }, [ready, step, done, token, steps]);

  // Reworded steps, when the server has them; the engine's words until then
  const [writing, setWriting] = useState<StepWritings>({});
  useEffect(() => {
    let live = true;
    writePlanSteps(token)
      .then((w) => live && setWriting(w))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token]);

  const current = steps[step];
  const frame = useMemo(() => guideFrame(steps, framing.members, slabs, step), [steps, framing, slabs, step]);
  const words = writing[current.id];
  const sheet = stepSheet(current.sheet, codes);
  const isDone = done.includes(current.id);

  // ── 3D ─────────────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<string | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  const [recenter, setRecenter] = useState(0);
  useEffect(() => {
    setSelected(null);
    setMark(null);
  }, [step]);
  const marked = useMemo(() => (mark ? new Set(membersOfMark(current, mark, markOf)) : EMPTY), [mark, current, markOf]);
  const selectedMark = selected ? markOf.get(selected) ?? null : null;
  const picked = selectedMark ? rowOf.get(selectedMark) : null;

  const go = useCallback((n: number) => setStep(Math.max(0, Math.min(steps.length - 1, n))), [steps.length]);
  const next = useCallback(() => setStep((s) => Math.min(steps.length - 1, s + 1)), [steps.length]);
  const back = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back]);

  const toggleDone = () => setDone((d) => (d.includes(current.id) ? d.filter((x) => x !== current.id) : [...d, current.id]));

  const snapshot = useRef<(() => HTMLCanvasElement) | null>(null);
  const [snap, setSnap] = useState<"idle" | "busy" | "saved">("idle");
  const takePicture = async () => {
    const draw = snapshot.current;
    if (!draw || snap === "busy") return;
    setSnap("busy");
    const caption = `${name}, step ${step + 1}: ${current.title}`;
    const result = await takeSnapshot(draw, caption, `${name.replace(/[^\w -]+/g, "").trim() || "build"} step ${step + 1}.png`);
    setSnap(result === "failed" ? "idle" : "saved");
    if (result !== "failed") window.setTimeout(() => setSnap("idle"), 2000);
  };

  const [list, setList] = useState(false);
  const doneCount = done.length;
  const iconBtn = "flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/95 text-white shadow disabled:opacity-60";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-950 text-white lg:h-[100dvh]">
      {/* ── Header ── */}
      <header className="flex-none border-b border-slate-800">
        <div className="flex items-center gap-3 px-3 py-2.5 sm:px-5">
          <Link href={`/designs/${token}`} aria-label="Back to the design" className="flex h-10 w-10 flex-none items-center justify-center rounded-xl hover:bg-slate-800">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-extrabold sm:text-lg">{name}</h1>
            <p className="truncate text-xs text-slate-300 sm:text-sm">
              {projectHeadline(spec)}. Step {step + 1} of {steps.length}
              {doneCount > 0 ? `, ${doneCount} done` : ""}
            </p>
          </div>
          <button type="button" onClick={() => setList(true)} aria-label="All steps" className="flex min-h-10 flex-none items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold hover:bg-slate-800">
            <ListChecks className="h-4 w-4" /> <span className="hidden sm:inline">All steps</span>
          </button>
        </div>
        {/* Progress through the build */}
        <div className="h-1 bg-slate-800" aria-hidden>
          <div className="h-1 bg-yellow-400 transition-[width] duration-300" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* ── 3D ── */}
        <div className="relative h-[46dvh] flex-none bg-slate-900 lg:h-auto lg:flex-1">
          <StructureViewport3D
            spec={spec}
            members={frame.members}
            slabs={frame.slabs}
            run={frame.run ? framing.run : null}
            view={frame.seeThrough ? "xray" : "finished"}
            floorTop={framing.floor.floorTop}
            selectedId={selected}
            onSelect={(id) => {
              setSelected(id);
              setMark(null);
            }}
            pickFrame
            fresh={frame.fresh}
            marked={marked}
            frameRequest={step * 1000 + recenter}
            fitKey={`${spec.width}|${spec.depth}`}
            direction={frame.direction}
            snapshot={snapshot}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing_page_logo.png" alt="" aria-hidden className="pointer-events-none absolute right-3 top-3 h-7 w-auto select-none opacity-75 sm:h-8" />
          {current.adds.length > 0 && (
            <div className="absolute left-3 top-3 flex max-w-[70%] items-center gap-2 rounded-lg bg-slate-950/85 px-2.5 py-1.5 text-xs font-semibold sm:text-sm">
              <span className="inline-block h-3 w-3 flex-none rounded-sm bg-yellow-400" aria-hidden />
              {current.adds.length} new {current.adds.length === 1 ? "piece" : "pieces"} in yellow{frame.seeThrough ? ", the walls see-through" : ""}
            </div>
          )}
          {picked && (
            <div role="status" className="absolute bottom-[4.25rem] left-3 right-3 flex items-start gap-2 rounded-xl bg-slate-950/95 px-3 py-2 text-sm shadow sm:right-auto sm:max-w-sm">
              <span className="flex h-6 min-w-6 flex-none items-center justify-center rounded-md bg-blue-400 px-1 text-xs font-extrabold text-slate-950">{picked.mark}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{picked.label}</span>
                <span className="block text-slate-300">
                  {nominal(picked.stock)}, cut to {ft(picked.length)}
                </span>
              </span>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="-m-1 flex h-8 w-8 flex-none items-center justify-center rounded-lg hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="absolute bottom-3 right-3 flex gap-2">
            <button type="button" onClick={() => void takePicture()} disabled={snap === "busy"} aria-label={snap === "saved" ? "Picture saved" : "Save a picture of this step"} className={iconBtn}>
              {snap === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : snap === "saved" ? <Check className="h-5 w-5 text-emerald-400" /> : <Camera className="h-5 w-5" />}
            </button>
            <button type="button" onClick={() => setRecenter((r) => r + 1)} className={`${iconBtn} w-auto gap-1.5 px-3 text-sm font-medium`}>
              <Maximize className="h-4 w-4" /> Recenter
            </button>
          </div>
        </div>

        {/* ── Step card ── */}
        <section aria-labelledby="step-title" className="flex min-h-0 flex-1 flex-col lg:w-[400px] lg:flex-none lg:border-l lg:border-slate-800">
          <div className="flex-1 overflow-y-auto px-4 pb-6 pt-4 sm:px-5">
            <p className="text-sm font-semibold text-yellow-300">
              Step {step + 1}. {PHASE_NAMES[current.phase]}
            </p>
            <h2 id="step-title" className="mt-0.5 text-xl font-extrabold leading-tight">
              {current.title}
            </h2>

            <ol className="mt-3 space-y-2.5">
              {(words?.instructions ?? current.instructions).map((t, i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-snug text-slate-100">
                  <span className="mt-px flex h-6 w-6 flex-none items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-yellow-300">{i + 1}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>

            {words?.tip && (
              <p className="mt-4 flex gap-2 rounded-xl bg-yellow-400/10 px-3 py-2.5 text-sm text-yellow-50">
                <Lightbulb className="mt-0.5 h-4 w-4 flex-none text-yellow-300" />
                <span>{words.tip}</span>
              </p>
            )}

            {current.checks.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900 p-3">
                <h3 className="text-sm font-bold">Check before you move on</h3>
                <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
                  {current.checks.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={toggleDone}
              aria-pressed={isDone}
              className={`mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold ${isDone ? "bg-emerald-500/15 text-emerald-200" : "border border-slate-700 hover:bg-slate-800"}`}
            >
              <Check className="h-4 w-4" /> {isDone ? "Done" : "Mark this step done"}
            </button>

            {current.parts.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">Parts</h3>
                <p className="text-xs text-slate-400">Tap one to find it in 3D. Marks match the cut list.</p>
                <ul className="mt-2 divide-y divide-slate-800 rounded-xl border border-slate-800">
                  {current.parts.map((p) => {
                    const on = mark === p.mark || selectedMark === p.mark;
                    return (
                      <li key={p.mark}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            setSelected(null);
                            setMark((m) => (m === p.mark ? null : p.mark));
                          }}
                          className={`flex min-h-11 w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm ${on ? "bg-blue-500/15" : "hover:bg-slate-900"}`}
                        >
                          <span className={`flex h-6 min-w-6 flex-none items-center justify-center rounded-md px-1 text-xs font-extrabold ${on ? "bg-blue-400 text-slate-950" : "bg-slate-800 text-yellow-300"}`}>{p.mark}</span>
                          <span className="min-w-0 flex-1">
                            {p.qty} × {p.label}
                          </span>
                          <span className="flex-none tabular-nums text-slate-300">{ft(p.length)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {current.materials.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">Materials</h3>
                <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
                  {current.materials.map((m, i) => (
                    <li key={i}>
                      <span className="tabular-nums">{m.qty.toLocaleString("en-US")}</span> {m.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {sheet && <p className="mt-5 text-sm text-slate-400">Drawing: sheet {sheet} in your building plans.</p>}
          </div>

          {/* ── Back / next ── */}
          <nav aria-label="Steps" className="sticky bottom-0 flex flex-none gap-2 border-t border-slate-800 bg-slate-950 px-3 py-3 sm:px-5">
            <button type="button" onClick={back} disabled={step === 0} className="flex min-h-12 flex-1 items-center justify-center gap-1 rounded-xl border border-slate-700 text-sm font-semibold hover:bg-slate-800 disabled:opacity-40">
              <ChevronLeft className="h-5 w-5" /> Back
            </button>
            {step < steps.length - 1 ? (
              <button type="button" onClick={next} className="flex min-h-12 flex-[2] items-center justify-center gap-1 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                Next: {steps[step + 1].title} <ChevronRight className="h-5 w-5 flex-none" />
              </button>
            ) : (
              <Link href={`/designs/${token}`} className="flex min-h-12 flex-[2] items-center justify-center gap-1 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                Done: back to the design
              </Link>
            )}
          </nav>
        </section>
      </div>

      {/* ── All steps ── */}
      {list && (
        <div role="dialog" aria-modal="true" aria-labelledby="steps-title" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={() => setList(false)}>
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-2xl bg-slate-900 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <h2 id="steps-title" className="font-extrabold">
                All steps
              </h2>
              <button type="button" onClick={() => setList(false)} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="overflow-y-auto p-2">
              {steps.map((s, i) => {
                const fin = done.includes(s.id);
                const here = i === step;
                const newPhase = i === 0 || steps[i - 1].phase !== s.phase;
                return (
                  <li key={s.id}>
                    {newPhase && <p className="px-2 pb-1 pt-3 text-xs font-semibold text-slate-400">{PHASE_NAMES[s.phase]}</p>}
                    <button
                      type="button"
                      aria-current={here ? "step" : undefined}
                      onClick={() => {
                        go(i);
                        setList(false);
                      }}
                      className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2 text-left text-sm ${here ? "bg-yellow-400/15 font-semibold text-yellow-100" : "hover:bg-slate-800"}`}
                    >
                      <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${fin ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-200"}`}>{fin ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
                      {s.title}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
