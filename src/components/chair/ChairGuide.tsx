"use client";

// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY CHAIR — the interactive 3D build guide
//
// One model (lib/chair/types.ts, worked out on the server) drives it all:
//   overview   the finished chair, turning slowly: spin it, tap any piece
//   cut        the blank board laid flat with its marks and cut lines; the
//              offcuts fall away to leave the piece
//   assemble   the chair so far; this step's pieces fly into place, then
//              its screws drive in
//   finish     the finished chair again
// The look is the tote rack guide's: studio pine, studio light, the same
// step card and screws.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls, Outlines } from "@react-three/drei";
import { Box3, Euler, Matrix4, Quaternion, Vector3, type Group, type Material, MeshStandardMaterial } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { ChevronLeft, ChevronRight, ChevronDown, Lightbulb, Package, Wrench, RotateCcw } from "lucide-react";
import { createStudioPineMaterials } from "@/components/visualizer/woodTextures";
import { StudioFloor, StudioStage, studioDpr, useStudioQuality } from "@/components/visualizer/StudioStage";
import ConstructionScrew from "@/components/visualizer/ConstructionScrew";
import { outlineCenter, slabGeometry } from "./chairGeometry";
import type { ChairCutPlan, ChairModel, ChairPart, ChairScrew, ChairStep, V2, V3 } from "@/lib/chair/types";

/** Scene units per inch: the chair is ~40" long, about 1.7 units */
const S = 1 / 24;

let PINE: Material[] | null = null;
let GLOW: Material[] | null = null;
function pine(): Material[] {
  if (!PINE) PINE = createStudioPineMaterials(7);
  return PINE;
}
function glow(): Material[] {
  if (!GLOW) {
    GLOW = pine().map((m) => {
      const g = (m as MeshStandardMaterial).clone();
      g.emissive.set("#facc15");
      g.emissiveIntensity = 0.22;
      return g;
    });
  }
  return GLOW;
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

/** Which parts are standing at a step, and which this step adds */
function partsAt(model: ChairModel, stepIndex: number): { shown: Set<string>; adding: Set<string> } {
  const step = model.steps[stepIndex];
  if (step.kind === "overview" || step.kind === "finish") {
    return { shown: new Set(model.parts.map((p) => p.id)), adding: new Set() };
  }
  const shown = new Set<string>(["base-r", "base-l"]);
  for (let i = 0; i <= stepIndex; i++) for (const id of model.steps[i].adds) shown.add(id);
  return { shown, adding: new Set(step.adds) };
}

// ═══════════════════════════════════════════════════════════════════════════
// Pieces and screws
// ═══════════════════════════════════════════════════════════════════════════

function PartMesh({
  part,
  index,
  adding,
  clock,
  selected,
  onSelect,
}: {
  part: ChairPart;
  index: number;
  adding: boolean;
  clock: React.MutableRefObject<number>;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const ref = useRef<Group>(null);
  const geo = useMemo(() => slabGeometry(part.outline, part.thick, part.grain, index), [part, index]);
  const matrix = useMemo(() => new Matrix4().fromArray(part.matrix), [part]);
  const delay = adding ? (index % 3) * 0.18 : 0;

  useFrame(() => {
    if (!ref.current) return;
    const k = adding ? ease((clock.current - delay) / 0.9) : 1;
    ref.current.position.set(part.explode[0] * (1 - k), part.explode[1] * (1 - k), part.explode[2] * (1 - k));
  });

  return (
    <group ref={ref}>
      <mesh
        geometry={geo}
        matrixAutoUpdate={false}
        matrix={matrix}
        material={selected ? glow() : pine()}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelect(part.id);
        }}
      >
        {selected && <Outlines thickness={3.5} color="#facc15" toneMapped={false} />}
      </mesh>
    </group>
  );
}

const DOWN = new Vector3(0, -1, 0);
function screwRotation(dir: V3): [number, number, number] {
  const q = new Quaternion().setFromUnitVectors(DOWN, new Vector3(...dir).normalize());
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
}

function DrivingScrew({ screw, i, clock, start }: { screw: ChairScrew; i: number; clock: React.MutableRefObject<number>; start: number }) {
  const ref = useRef<Group>(null);
  const rot = useMemo(() => screwRotation(screw.dir), [screw]);
  const t0 = start + (i % 8) * 0.08;
  useFrame(() => {
    if (!ref.current) return;
    const k = ease((clock.current - t0) / 0.55);
    // backed out along its axis, then driven home
    const back = (1 - k) * (screw.len + 1.2);
    ref.current.position.set(screw.pos[0] - screw.dir[0] * back, screw.pos[1] - screw.dir[1] * back, screw.pos[2] - screw.dir[2] * back);
    ref.current.visible = clock.current > t0 - 0.05;
  });
  return (
    <group ref={ref}>
      <ConstructionScrew position={[0, 0, 0]} rotation={rot} length={screw.len} label={screw.label} visible />
    </group>
  );
}

function PartLabel({ part }: { part: ChairPart }) {
  const at = useMemo(() => {
    const [u, v] = outlineCenter(part.outline);
    return new Vector3(u, v, part.thick).applyMatrix4(new Matrix4().fromArray(part.matrix));
  }, [part]);
  return (
    <Html position={at} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
      <div className="w-max max-w-[220px] rounded-xl bg-slate-950/90 px-3 py-2 text-center shadow-xl ring-1 ring-yellow-400/40">
        <p className="text-xs font-extrabold text-white">
          <span className="mr-1 rounded bg-yellow-400 px-1 text-[10px] font-black text-gray-950">{part.mark}</span>
          {part.name}
        </p>
        <p className="mt-0.5 text-[11px] leading-snug text-stone-300">{part.cut}</p>
      </div>
    </Html>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// The chair
// ═══════════════════════════════════════════════════════════════════════════

function Chair({
  model,
  stepIndex,
  clock,
  selected,
  onSelect,
}: {
  model: ChairModel;
  stepIndex: number;
  clock: React.MutableRefObject<number>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const step = model.steps[stepIndex];
  const { shown, adding } = partsAt(model, stepIndex);
  const screwsStart = adding.size ? 1.25 : 0.2;
  const sel = model.parts.find((p) => p.id === selected);
  return (
    <group>
      {model.parts.map((p, i) =>
        shown.has(p.id) ? (
          <PartMesh key={`${p.id}-${stepIndex}`} part={p} index={i} adding={adding.has(p.id)} clock={clock} selected={selected === p.id} onSelect={onSelect} />
        ) : null,
      )}
      {step.screws.map((si, i) => (
        <DrivingScrew key={`${stepIndex}-${si}`} screw={model.screws[si]} i={i} clock={clock} start={screwsStart} />
      ))}
      {sel && shown.has(sel.id) && <PartLabel part={sel} />}
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// The cut bench: one blank laid flat, marked, cut
// ═══════════════════════════════════════════════════════════════════════════

/** Board (u, v) → bench (x, z) with the board centered, top face up */
function benchMatrix(plan: ChairCutPlan): Matrix4 {
  const w = plan.rip ?? plan.blank.width;
  const full = plan.rip ? 5.5 : w;
  // u → +x, v → -z (away from you), w → +y
  return new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)).setPosition(-plan.blank.len / 2, 0, full / 2);
}

function CutBench({ plan, clock }: { plan: ChairCutPlan; clock: React.MutableRefObject<number> }) {
  const m = useMemo(() => benchMatrix(plan), [plan]);
  const T = 1.5;
  const piece = useMemo(() => slabGeometry(plan.outline, T, [1, 0], 3), [plan]);
  // A ripped board shows its rip strip falling away first
  const waste = useMemo(() => {
    const w: V2[][] = [];
    if (plan.rip) {
      w.push([
        [0, plan.rip],
        [plan.blank.len, plan.rip],
        [plan.blank.len, 5.5],
        [0, 5.5],
      ]);
    }
    return [...w, ...plan.waste];
  }, [plan]);
  const at = (p: V2, lift = T + 0.04) => new Vector3(p[0], p[1], lift).applyMatrix4(m);
  const pieceCenter = outlineCenter(plan.outline);

  return (
    <group>
      <mesh geometry={piece} matrixAutoUpdate={false} matrix={m} material={pine()} castShadow receiveShadow />
      {waste.map((w, i) => (
        <WasteBit key={i} poly={w} m={m} i={i} clock={clock} away={pieceCenter} />
      ))}
      {/* cut lines, then marks */}
      {plan.lines.map(([a, b], i) => (
        <Line key={i} points={[at(a), at(b)]} color="#e03e2d" lineWidth={2.5} dashed dashSize={0.9} gapSize={0.6} />
      ))}
      {plan.marks.map((mk, i) => {
        // Stack labels of marks close together (5" down under 3-1/2" down)
        const near = plan.marks.slice(0, i).filter((o) => Math.hypot(o.at[0] - mk.at[0], o.at[1] - mk.at[1]) < 2.5).length;
        return (
        <group key={i} position={at(mk.at)}>
          <mesh>
            <sphereGeometry args={[0.32, 16, 12]} />
            <meshStandardMaterial color="#e03e2d" emissive="#e03e2d" emissiveIntensity={0.35} />
          </mesh>
          <Html center position={[0, 1.6, near * 2.4]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
            <span className="whitespace-nowrap rounded-md bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white shadow">{mk.label}</span>
          </Html>
        </group>
        );
      })}
      {plan.holes.map((h, i) => (
        <mesh key={`h${i}`} position={at(h.at, T + 0.01)} rotation={[0, 0, 0]}>
          {h.kind === "pocket" ? <boxGeometry args={[0.9, 0.04, 0.38]} /> : <cylinderGeometry args={[0.16, 0.16, 0.04, 16]} />}
          <meshStandardMaterial color="#3b2f22" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function WasteBit({ poly, m, i, clock, away }: { poly: V2[]; m: Matrix4; i: number; clock: React.MutableRefObject<number>; away: V2 }) {
  const ref = useRef<Group>(null);
  const geo = useMemo(() => slabGeometry(poly, 1.5, [1, 0], 5 + i), [poly, i]);
  const c = outlineCenter(poly);
  // slide away from the piece, in bench space
  const dirBoard = new Vector3(c[0] - away[0], c[1] - away[1], 0);
  if (dirBoard.lengthSq() < 1e-6) dirBoard.set(0, 1, 0);
  const dir = dirBoard.normalize().transformDirection(m);
  const t0 = 1.4 + i * 0.25;
  useFrame(() => {
    if (!ref.current) return;
    const k = ease((clock.current - t0) / 0.8);
    ref.current.position.set(dir.x * k * 6, -k * 4, dir.z * k * 6);
    ref.current.visible = k < 0.999;
  });
  return (
    <group ref={ref}>
      <mesh geometry={geo} matrixAutoUpdate={false} matrix={m} castShadow>
        <meshStandardMaterial color="#d7c3a0" roughness={0.8} transparent opacity={0.92} />
      </mesh>
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Camera: eases to each step's view, then it's yours to orbit
// ═══════════════════════════════════════════════════════════════════════════

function CameraRig({ box, view, stepKey, spin, fit = 0.9 }: { box: Box3; view: V3; stepKey: string; spin: boolean; fit?: number }) {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const anim = useRef({ t: 0, fromP: new Vector3(), fromT: new Vector3(), toP: new Vector3(), toT: new Vector3(), on: false });

  useEffect(() => {
    const center = box.getCenter(new Vector3());
    const r = box.getSize(new Vector3()).length() / 2;
    // Fit the narrower of the two fields of view (a phone is taller than wide)
    const cam = camera as unknown as { fov: number; aspect: number };
    const vfov = (cam.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
    const dist = (r / Math.sin(Math.min(vfov, hfov) / 2)) * fit;
    const d = new Vector3(...view).normalize();
    const a = anim.current;
    a.fromP.copy(camera.position);
    a.fromT.copy(controls?.target ?? center);
    a.toT.copy(center);
    a.toP.copy(center).addScaledVector(d, dist);
    a.t = 0;
    a.on = true;
  }, [stepKey, box, view, camera, controls, fit]);

  useFrame((_, dt) => {
    const a = anim.current;
    if (!a.on) return;
    a.t = Math.min(1, a.t + dt / 0.9);
    const k = ease(a.t);
    camera.position.lerpVectors(a.fromP, a.toP, k);
    if (controls) {
      controls.target.lerpVectors(a.fromT, a.toT, k);
      controls.update();
    } else camera.lookAt(a.toT);
    if (a.t >= 1) a.on = false;
  });

  useEffect(() => {
    if (controls) controls.autoRotate = spin;
  }, [controls, spin]);
  return null;
}

function Clock({ clock }: { clock: React.MutableRefObject<number> }) {
  useFrame((_, dt) => {
    clock.current += Math.min(dt, 0.05);
  });
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// The guide
// ═══════════════════════════════════════════════════════════════════════════

function chairBox(model: ChairModel): Box3 {
  const b = new Box3();
  for (const p of model.parts) {
    const m = new Matrix4().fromArray(p.matrix);
    for (const [u, v] of p.outline) for (const w of [0, p.thick]) b.expandByPoint(new Vector3(u, v, w).applyMatrix4(m));
  }
  return b;
}

export default function ChairGuide({ model, onOpenPlans, initialStep = 0 }: { model: ChairModel; onOpenPlans?: () => void; initialStep?: number }) {
  const [stepIndex, setStepIndex] = useState(initialStep);
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const clock = useRef(0);
  const quality = useStudioQuality();
  const step = model.steps[stepIndex];
  const total = model.steps.length;
  const plan = step.kind === "cut" ? model.cuts.find((c) => c.mark === step.cut) ?? null : null;

  const chairBounds = useMemo(() => chairBox(model), [model]);
  const box = useMemo(() => {
    if (!plan) return chairBounds;
    const len = plan.blank.len;
    return new Box3(new Vector3(-len / 2, 0, -4), new Vector3(len / 2, 3, 4));
  }, [plan, chairBounds]);
  const scaledBox = useMemo(() => new Box3(box.min.clone().multiplyScalar(S), box.max.clone().multiplyScalar(S)), [box]);

  const go = (i: number) => {
    const n = Math.max(0, Math.min(total - 1, i));
    if (n === stepIndex) return;
    clock.current = 0;
    setSelected(null);
    setStepIndex(n);
  };
  const replay = () => {
    clock.current = 0;
  };

  // Keyboard: ← →
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(stepIndex + 1);
      if (e.key === "ArrowLeft") go(stepIndex - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const isCut = step.kind === "cut";
  const counted = step.kind === "overview" ? null : stepIndex;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#d9dcdf]">
      {/* 3D */}
      <div className="relative min-h-0 flex-1">
        <Canvas
          shadows
          dpr={studioDpr(quality)}
          camera={{ position: [2.2, 1.3, 2.6], fov: 35, near: 0.05, far: 100 }}
          onPointerMissed={() => setSelected(null)}
          gl={{ preserveDrawingBuffer: true }}
        >
          <StudioStage extent={1.8} quality={quality} />
          <Clock clock={clock} />
          <group scale={S}>
            {plan ? (
              <CutBench key={plan.mark} plan={plan} clock={clock} />
            ) : (
              <Chair model={model} stepIndex={stepIndex} clock={clock} selected={selected} onSelect={setSelected} />
            )}
          </group>
          <StudioFloor getY={() => -0.001} size={40} />
          <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={0.6} maxDistance={8} maxPolarAngle={Math.PI / 2 - 0.04} autoRotateSpeed={0.6} />
          <CameraRig box={scaledBox} view={step.view} stepKey={`${stepIndex}`} spin={step.kind === "overview" || step.kind === "finish"} fit={plan ? 1.3 : 0.95} />
        </Canvas>

        {/* Header */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <div className="pointer-events-auto rounded-xl bg-slate-950/85 px-3 py-2 shadow-lg">
            <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-400">{isCut ? `Cut list · ${step.cut}` : "Interactive 3D build guide"}</p>
            <p className="text-sm font-extrabold text-white">{model.name}</p>
            <p className="text-[11px] text-stone-400">
              {step.kind === "overview" ? "Tap any piece · drag to spin" : isCut && plan ? `Make ${plan.qty} · ${plan.stock}${plan.rip ? ` ripped to ${plan.rip}"` : ""}` : "Tap any piece · drag to spin"}
            </p>
          </div>
          {onOpenPlans && (
            <button
              type="button"
              onClick={onOpenPlans}
              className="pointer-events-auto rounded-xl bg-slate-950/85 px-3 py-2 text-xs font-bold text-white shadow-lg hover:text-yellow-300"
            >
              Printable plans
            </button>
          )}
        </div>
      </div>

      {/* Step card */}
      <div className={`relative z-10 flex shrink-0 flex-col border-t border-slate-700 bg-slate-900 ${expanded ? "max-h-[62%]" : ""}`}>
        <div className="shrink-0 px-4 py-3">
          <div className="mb-1 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-yellow-400 text-xs font-black text-gray-950">{counted ?? "★"}</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
              {counted === null ? "Overview" : `Step ${counted} of ${total - 1}`}
            </span>
            {step.kind !== "overview" && (
              <button
                type="button"
                onClick={replay}
                className="ml-auto flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300"
              >
                <RotateCcw className="h-3 w-3" aria-hidden />
                Replay
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((x) => !x)}
              aria-expanded={expanded}
              className={`${step.kind === "overview" ? "ml-auto " : ""}flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300`}
            >
              {expanded ? "Hide details" : "Details"}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
            </button>
          </div>
          <h2 className="text-base font-extrabold text-white">{step.title}</h2>
          <p className="mt-0.5 text-xs leading-snug text-stone-400">{step.summary}</p>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-yellow-400 transition-all duration-500" style={{ width: `${((stepIndex + 1) / total) * 100}%` }} />
          </div>
        </div>

        {expanded && (
          <div className="scrollbar-dark min-h-0 flex-1 overflow-y-auto border-t border-slate-800">
            <ol className="space-y-2 px-5 py-4">
              {step.instructions.map((line, i) => (
                <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-stone-300">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-yellow-400">{i + 1}</span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
            {step.proTip && (
              <div className="mx-5 mb-4 flex gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                <p className="text-xs leading-relaxed text-emerald-100">
                  <b className="text-emerald-300">Pro tip: </b>
                  {step.proTip}
                </p>
              </div>
            )}
            <div className="grid gap-4 border-t border-slate-800 px-5 py-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                  <Package className="h-3.5 w-3.5" aria-hidden />
                  For this step
                </p>
                <ul className="space-y-1">
                  {step.materials.map((m) => (
                    <li key={m} className="text-xs text-stone-300">{m}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-stone-500">
                  <Wrench className="h-3.5 w-3.5" aria-hidden />
                  Tools
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {step.tools.map((t) => (
                    <span key={t} className="rounded-md border border-slate-700 px-2 py-0.5 text-[11px] text-stone-300">{t}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex shrink-0 gap-2 border-t border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={() => go(stepIndex - 1)}
            disabled={stepIndex === 0}
            className="flex min-h-12 items-center gap-1 rounded-xl border border-slate-700 px-4 text-sm font-bold text-stone-300 transition hover:text-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Back
          </button>
          <button
            type="button"
            onClick={() => (stepIndex === total - 1 ? onOpenPlans?.() : go(stepIndex + 1))}
            className="flex min-h-12 flex-1 items-center justify-center gap-1 rounded-xl bg-yellow-400 text-sm font-black uppercase tracking-wide text-gray-950 transition hover:bg-yellow-300"
          >
            {stepIndex === 0 ? "Start build guide" : stepIndex === total - 1 ? "Printable plans" : "Next step"}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

export type { ChairStep };
