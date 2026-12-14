"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the 3D build guide (/designs/<token>/build)
//
// Walks a paid shed or coop design one step at a time, from the same steps
// the building plans print. The steps, cut list, nailing and marked boards
// are worked out on the server for this one design and come in as `data`
// (lib/server/structure-guide.ts); only the 3D is drawn here: the pieces a step adds show in
// yellow, everything built before stays, everything still to come is
// hidden, and the camera glides to look at the step from where a builder
// would stand. The step card says what to do, what to check, the parts by
// cut-list mark (tap one to find it in 3D) and the materials.
//
// Progress (the step open and the steps ticked off) is kept on the device
// per design, so a builder can pick up on site where they left off. A link
// to one step (?step=wall-front) opens it; the plans' step pages link here.
// No network needed once the page has loaded, except the optional reworded
// steps.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, ArrowUpFromLine, Camera, Check, ChevronLeft, ChevronRight, Expand, Lightbulb, ListChecks, Loader2, Maximize, MessageCircle, MessageCircleQuestion, Shrink, X } from "lucide-react";
import { askAboutStep, writePlanSteps, type GuideSource } from "@/app/actions/structure-plans";
import PlanHelpChat from "@/components/plans/PlanHelpChat";
import { setProjectStepDone } from "@/app/actions/structure-projects";
import type { GuideMotion } from "@/components/structures/StructureViewport3D";
import { preloadSnapshotLogo, takeSnapshot } from "@/components/structures/snapshot";
import { PhotoViewer, StepPhotosSection, useStepPhotos } from "@/components/guide/StepPhotos";
import { formatFeetInches } from "@/lib/builder/units";
import { getStructureStock } from "@/lib/structures/catalog";
import BoardCutDiagram from "@/components/structures/BoardCutDiagram";
import { frameStructure } from "@/lib/structures/framing";
import { explode, FLAT, guideFrame, membersOfMark, progressKey, readProgress, stepFromParam, stepWall, wallHinge, type Vec3 } from "@/lib/structures/guide";
import { PHASE_NAMES, type StructureGuideData } from "@/lib/structures/guide-data";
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

const ft = (n: number) => formatFeetInches(Math.round(n * 16) / 16);
const nominal = (s: string) => s.replace("x", "×");
/** "2x4 Treated", from the catalog; the bare id if it isn't there */
const stockName = (id: string) => (getStructureStock(id)?.label ?? nominal(id)).replace(/(\d)x(\d)/g, "$1×$2");
const EMPTY = new Set<string>();
/** On every guide: the plans are licensed for one build, not for copying */
const GUIDE_COPYRIGHT = `© ${new Date().getFullYear()} Storage Network · Licensed for one build of this design · No copying or resale`;

export interface StructureGuideProps {
  /** Whose build: a homeowner's paid design or an installer's own project */
  source: GuideSource;
  name: string;
  spec: StructureSpec;
  /** The steps, cut list and marked boards for this design, from the server */
  data: StructureGuideData;
  /** Where the back arrow and the last step go */
  backHref: string;
  backLabel: string;
  /**
   * A project's steps marked done, from the server: the customer follows
   * them on their project page, so for a project these win over the device's
   */
  sharedDone?: string[];
}

export default function StructureGuide({ source, name, spec, data, backHref, backLabel, sharedDone }: StructureGuideProps) {
  /** Progress and photos are kept per build on the device */
  const token = "design" in source ? source.design : `project:${source.project}`;
  // The frame and skin for the 3D; the steps and cut list from the server
  const { framing, slabs } = useMemo(() => {
    const framing = frameStructure(spec);
    return { framing, slabs: buildSurfaces(spec, framing) };
  }, [spec]);
  const { steps, rows } = data;
  const markOf = useMemo(() => {
    const out = new Map<string, string>();
    for (const r of rows) for (const id of r.ids) out.set(id, r.mark);
    return out;
  }, [rows]);
  const rowOf = useMemo(() => new Map(rows.map((r) => [r.mark, r])), [rows]);
  // Each angled part as it's marked, by cut-list mark
  const cutOf = useMemo(() => new Map(Object.entries(data.cuts)), [data.cuts]);

  // ── Where we are ───────────────────────────────────────────────────────
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const saved = readProgress(window.localStorage.getItem(progressKey(token)), steps);
    const linked = stepFromParam(new URLSearchParams(window.location.search).get("step"), steps);
    setStep(linked ?? saved.step);
    setDone(sharedDone ? sharedDone.filter((id) => steps.some((s) => s.id === id)) : saved.done);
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
    writePlanSteps(source)
      .then((w) => live && setWriting(w))
      .catch(() => {});
    return () => {
      live = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const current = steps[step];
  const frame = useMemo(() => guideFrame(steps, framing.members, slabs, step), [steps, framing, slabs, step]);
  const words = writing[current.id];
  const sheet = current.sheet;
  const isDone = done.includes(current.id);

  // ── 3D ─────────────────────────────────────────────────────────────────
  const [selected, setSelected] = useState<string | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  const [recenter, setRecenter] = useState(0);
  // A wall step opens with the wall flat on the deck, as it's framed; "Stand it up" raises it
  const [standing, setStanding] = useState(false);
  const [exploded, setExploded] = useState(false);
  useEffect(() => {
    setSelected(null);
    setMark(null);
    setStanding(false);
  }, [step]);
  const wall = stepWall(current);
  const hinge = useMemo(() => (wall ? wallHinge(spec, framing.floor.floorTop, wall) : null), [wall, spec, framing]);
  const motion = useMemo<GuideMotion | null>(() => {
    if (exploded || frame.fresh.size === 0) return null;
    const key = `${current.id}`;
    if (hinge) return { key, ids: frame.fresh, hinge: { ...hinge, angle: standing ? 0 : FLAT } };
    return { key, ids: frame.fresh, drop: 14 };
  }, [exploded, frame.fresh, current.id, hinge, standing]);
  const shownMembers = useMemo(() => (exploded ? explode(frame.members) : frame.members), [exploded, frame.members]);
  // Looking down a little more at a wall lying on the deck
  const direction = useMemo<Vec3>(() => {
    const d = frame.direction;
    if (!hinge) return d;
    const v: Vec3 = [d[0], d[1] + 0.6, d[2]];
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  }, [frame.direction, hinge]);

  // ── Progress photos, kept on this device ──────────────────────────────
  const stepNumber = (id: string) => steps.findIndex((s) => s.id === id) + 1;
  const photos = useStepPhotos(token, name, stepNumber);

  // ── Message a builder (buyers of an unlocked design; ?help=1 opens it) ──
  const designToken = "design" in source ? source.design : null;
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    if (designToken && new URLSearchParams(window.location.search).get("help") === "1") setHelpOpen(true);
  }, [designToken]);

  // ── Questions ──────────────────────────────────────────────────────────
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState<{ step: string; q: string; a: string; error?: boolean }[]>([]);
  const ask = async () => {
    const q = question.trim();
    if (q.length < 3 || asking) return;
    setAsking(true);
    try {
      const r = await askAboutStep(source, current.id, q);
      setAnswers((list) => [...list, { step: current.id, q, a: r.ok ? r.answer : r.error, error: !r.ok }]);
      if (r.ok) setQuestion("");
    } catch {
      setAnswers((list) => [...list, { step: current.id, q, a: "Couldn't answer just now. Everything you need is in the step and the plans.", error: true }]);
    } finally {
      setAsking(false);
    }
  };
  const stepAnswers = answers.filter((x) => x.step === current.id);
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

  // A project's marks are saved for the customer to see; put back if that fails
  const [doneError, setDoneError] = useState<string | null>(null);
  const shared = "project" in source;
  const toggleDone = () => {
    const id = current.id;
    const on = !done.includes(id);
    const flip = (want: boolean) => setDone((d) => (want ? (d.includes(id) ? d : [...d, id]) : d.filter((x) => x !== id)));
    flip(on);
    setDoneError(null);
    if (!("project" in source)) return;
    setProjectStepDone(source.project, id, on)
      .catch(() => ({ ok: false as const, error: "Couldn't save that. Check your connection and try again." }))
      .then((r) => {
        if (r.ok) return;
        flip(!on);
        setDoneError(r.error);
      });
  };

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
          <Link href={backHref} aria-label={backLabel} className="flex h-10 w-10 flex-none items-center justify-center rounded-xl hover:bg-slate-800">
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
            members={shownMembers}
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
            direction={direction}
            motion={motion}
            snapshot={snapshot}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing_page_logo.png" alt="" aria-hidden className="pointer-events-none absolute right-3 top-3 h-7 w-auto select-none opacity-75 sm:h-8" />
          <p className="pointer-events-none absolute right-3 top-11 select-none text-[10px] font-medium text-slate-600 sm:top-12">{GUIDE_COPYRIGHT}</p>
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
                  {stockName(picked.stock)}, cut to {ft(picked.length)}
                </span>
                {picked.ends && <span className="block text-yellow-200">Ends: {picked.ends}</span>}
                {cutOf.has(picked.mark) && <span className="block text-xs text-slate-400">How to mark it: see {picked.mark} under Parts below.</span>}
              </span>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="-m-1 flex h-8 w-8 flex-none items-center justify-center rounded-lg hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="absolute bottom-3 left-3 flex gap-2">
            {hinge && !exploded && (
              <button type="button" onClick={() => setStanding((v) => !v)} aria-pressed={standing} className="flex h-11 items-center gap-1.5 rounded-xl bg-yellow-400 px-3 text-sm font-semibold text-slate-950 shadow hover:bg-yellow-300">
                <ArrowUpFromLine className={`h-4 w-4 transition-transform ${standing ? "rotate-180" : ""}`} /> {standing ? "Lay it flat" : "Stand it up"}
              </button>
            )}
            <button type="button" onClick={() => {
                setExploded((v) => !v);
                setRecenter((r) => r + 1);
              }} aria-pressed={exploded} aria-label={exploded ? "Put it back together" : "Pull it apart"} className={`${iconBtn} w-auto gap-1.5 px-3 text-sm font-medium`}>
              {exploded ? <Shrink className="h-4 w-4" /> : <Expand className="h-4 w-4" />} <span className="hidden sm:inline">{exploded ? "Put together" : "Pull apart"}</span>
            </button>
          </div>
          <div className="absolute bottom-3 right-3 flex gap-2">
            <button type="button" onClick={() => void takePicture()} disabled={snap === "busy"} aria-label={snap === "saved" ? "Picture saved" : "Save a picture of this step"} className={iconBtn}>
              {snap === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : snap === "saved" ? <Check className="h-5 w-5 text-emerald-400" /> : <Camera className="h-5 w-5" />}
            </button>
            <button type="button" onClick={() => setRecenter((r) => r + 1)} className={`${iconBtn} w-auto gap-1.5 px-3 text-sm font-medium`}>
              <Maximize className="h-4 w-4" /> <span className="hidden sm:inline">Recenter</span>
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
            {doneError ? (
              <p role="alert" className="mt-1.5 text-sm text-amber-200">
                {doneError}
              </p>
            ) : (
              shared && <p className="mt-1.5 text-xs text-slate-400">Your customer sees the steps you mark done on their project page.</p>
            )}

            {current.parts.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">Parts</h3>
                <p className="text-xs text-slate-400">Tap one to find it in 3D{current.parts.some((p) => cutOf.has(p.mark)) ? " and, for an angled one, see how to mark it" : ""}. Marks match the cut list.</p>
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
                            <span className="block text-xs text-slate-400">
                              {stockName(p.stock)}
                              {p.ends ? `. Ends: ${p.ends}` : ", square ends"}
                            </span>
                          </span>
                          <span className="flex-none tabular-nums text-slate-300">{ft(p.length)}</span>
                        </button>
                        {on && cutOf.has(p.mark) && (
                          <div className="border-t border-slate-800 bg-slate-900/60 px-3 pb-3 pt-1">
                            <BoardCutDiagram cut={cutOf.get(p.mark)!} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {current.fastenings.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">Fasteners</h3>
                <ul className="mt-2 divide-y divide-slate-800 rounded-xl border border-slate-800">
                  {current.fastenings.map((f) => (
                    <li key={f.joint} className="px-3 py-2 text-sm">
                      <span className="block font-semibold text-white">{f.joint}</span>
                      <span className="block text-slate-200">
                        {f.use}. {f.where}.
                      </span>
                      {f.alternatives.length > 0 && <span className="block text-xs text-slate-400">Or: {f.alternatives.join("; ")}</span>}
                      {f.source === "default" && <span className="block text-xs text-amber-200">No code table covers this joint; this is our default. Follow your local code if it says otherwise.</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-slate-400">
                  {current.fastenings.some((f) => f.source === "code") ? `${data.notes.code} ` : ""}
                  {current.treated ? data.notes.treated : ""}
                </p>
              </div>
            )}

            {current.materials.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-bold">Materials</h3>
                <ul className="mt-1.5 space-y-1 text-sm text-slate-200">
                  {current.materials.map((m, i) => (
                    <li key={i} className="tabular-nums">
                      {m}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {sheet && <p className="mt-5 text-sm text-slate-400">Drawing: sheet {sheet} in your building plans.</p>}

            <StepPhotosSection photos={photos} step={current.id} />

            {/* ── Ask about this step ── */}
            <div className="mt-5 rounded-xl border border-slate-800 p-3">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <MessageCircleQuestion className="h-4 w-4 text-yellow-300" /> Stuck? Ask about this step
              </h3>
              {stepAnswers.map((x, i) => (
                <div key={i} className="mt-2.5 text-sm">
                  <p className="font-semibold text-slate-100">{x.q}</p>
                  <p className={`mt-0.5 ${x.error ? "text-amber-200" : "text-slate-200"}`}>{x.a}</p>
                </div>
              ))}
              <form
                className="mt-2.5 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask();
                }}
              >
                <label className="sr-only" htmlFor="step-question">
                  Your question about this step
                </label>
                <input
                  id="step-question"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={400}
                  placeholder="Which way do the studs face?"
                  className="min-h-11 min-w-0 flex-1 rounded-lg bg-slate-800 px-3 text-[15px] text-white placeholder:text-slate-400"
                />
                <button type="submit" disabled={asking || question.trim().length < 3} className="flex min-h-11 flex-none items-center gap-1.5 rounded-lg bg-yellow-400 px-3 text-sm font-semibold text-slate-950 disabled:opacity-50">
                  {asking && <Loader2 className="h-4 w-4 animate-spin" />} Ask
                </button>
              </form>
              <p className="mt-1.5 text-xs text-slate-400">Answers come from this step. Measurements only ever come from your plans.</p>
              {designToken && (
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-yellow-400/40 text-sm font-semibold text-yellow-300 hover:bg-yellow-400/10"
                >
                  <MessageCircle className="h-4 w-4" /> Need a person? Message a builder
                </button>
              )}
            </div>
            {designToken && (
              <PlanHelpChat
                kind="design"
                token={designToken}
                context={`Step ${step + 1}: ${current.title}`}
                open={helpOpen}
                onOpenChange={setHelpOpen}
                hideLauncher
              />
            )}
            <p className="mt-5 text-[11px] text-slate-500">
              {GUIDE_COPYRIGHT}.{" "}
              <Link href="/legal/terms#plan-license" className="underline hover:text-slate-300">
                License terms
              </Link>
            </p>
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
              <Link href={backHref} className="flex min-h-12 flex-[2] items-center justify-center gap-1 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                Done: {backLabel.toLowerCase()}
              </Link>
            )}
          </nav>
        </section>
      </div>

      <PhotoViewer photos={photos} stepNumber={stepNumber} />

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
                      <span className="min-w-0 flex-1">{s.title}</span>
                      {photos.countFor(s.id) > 0 && (
                        <span className="flex flex-none items-center gap-1 text-xs text-slate-400">
                          <Camera className="h-3.5 w-3.5" aria-hidden /> {photos.countFor(s.id)}
                          <span className="sr-only"> photos</span>
                        </span>
                      )}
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
