"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html, Outlines } from "@react-three/drei";
import { CanvasTexture, Color, Group, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import IndustrialCaster, { CASTER_HEIGHT } from "./IndustrialCaster";
import { createPlywoodMaterial, createPlywoodTopMaterial, createStudioPineMaterials } from "./woodTextures";
import { lumberGeometry, lumberVariant } from "./lumberGeometry";
import { StudioFloor, StudioStage, studioDpr, useStudioQuality } from "./StudioStage";
import ConstructionScrew from "./ConstructionScrew";
import type { GuideScene, GuideStep, PartGroup, PartVisibility, ScenePart, SceneScrew, StepFocus, V3 } from "@/lib/guide-scene";
import { toFraction } from "@/lib/utils";
import { useMeasure } from "@/lib/measure-units";
import {
  ChevronRight,
  ChevronLeft,
  Play,
  RotateCcw,
  Wrench,
  CheckCircle2,
  Package,
  Lightbulb,
  Hammer,
  Ruler,
} from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// The guide draws a GuideScene computed on the server (lib/server/guide-scene.ts):
// no build rules (dimensions, rail heights, screw layouts, step text) live in
// this browser code. Units in the scene are inches.
// ═══════════════════════════════════════════════════════════════════════════

/** For the title badges: "MINI" = Mini Tote Rack */
type ToteType = "HDX" | "GM" | "MINI";

const S = 1 / 48; // Inches-to-scene scale factor

/** Shown in the guide (terms: /legal/terms#plan-license) */
const GUIDE_COPYRIGHT = `© ${new Date().getFullYear()} Storage Network · Licensed for your personal build · No copying or resale`;

// ═══════════════════════════════════════════════════════════════════════════
// MATERIALS
// ═══════════════════════════════════════════════════════════════════════════

// Boards use lumberGeometry(): material [0] = long faces, [1] = sawn ends,
// both mapped at real scale in inches.
const PINE_MAT: Material[] = createStudioPineMaterials(7);

/** Plywood face texture spread over ~24" squares under lumberGeometry's inch UVs. */
function realScalePlywood(m: MeshStandardMaterial): MeshStandardMaterial {
  m.map?.repeat.set(2, 1 / 3);
  return m;
}
const PLYWOOD_FACE = realScalePlywood(createPlywoodMaterial(137));
const PLYWOOD_MAT: Material[] = [PLYWOOD_FACE, PLYWOOD_FACE];
const PLYTOP_FACE = realScalePlywood(createPlywoodTopMaterial(250));
const PLYTOP_MAT: Material[] = [PLYTOP_FACE, PLYTOP_FACE];

// Ghosted variants (semi-transparent)
function ghostOf(mats: Material[]): Material[] {
  const seen = new Map<Material, Material>();
  return mats.map((m) => {
    const hit = seen.get(m);
    if (hit) return hit;
    const g = m.clone();
    g.transparent = true;
    g.opacity = 0.12;
    g.depthWrite = false;
    seen.set(m, g);
    return g;
  });
}
const PINE_GHOST = ghostOf(PINE_MAT);
const PLYWOOD_GHOST = ghostOf(PLYWOOD_MAT);
const PLYTOP_GHOST = ghostOf(PLYTOP_MAT);

// Highlighted variants: the pieces a step's close-up is joining glow yellow
// (FocusDirector pulses the glow, then fades it out once they're on).
const GLOW_COLOR = new Color("#facc15");
const GLOW_MATS = new Set<MeshStandardMaterial>();
function glowOf(mats: Material[]): Material[] {
  const seen = new Map<Material, Material>();
  return mats.map((m) => {
    const hit = seen.get(m);
    if (hit) return hit;
    const g = m.clone();
    if (g instanceof MeshStandardMaterial) {
      g.emissive = GLOW_COLOR.clone();
      g.emissiveIntensity = 0;
      GLOW_MATS.add(g);
    }
    seen.set(m, g);
    return g;
  });
}
const PINE_GLOW = glowOf(PINE_MAT);
const PLYWOOD_GLOW = glowOf(PLYWOOD_MAT);
const PLYTOP_GLOW = glowOf(PLYTOP_MAT);

// ═══════════════════════════════════════════════════════════════════════════
// SNAP MODE — when true, animations jump straight to their targets so a
// still frame can be captured right away (PDF step renders).
// ═══════════════════════════════════════════════════════════════════════════

const SnapContext = createContext(false);

// ═══════════════════════════════════════════════════════════════════════════
// ANIMATED GROUP — lerps position via useFrame with opacity fade
// ═══════════════════════════════════════════════════════════════════════════

interface AnimatedGroupProps {
  targetPos: [number, number, number];
  children: React.ReactNode;
  speed?: number;
}

function AnimatedGroup({ targetPos, children, speed = 0.06 }: AnimatedGroupProps) {
  const ref = useRef<Group>(null);
  const target = useMemo(() => new Vector3(...targetPos), [targetPos]);
  const snap = useContext(SnapContext);

  useFrame(() => {
    if (!ref.current) return;
    ref.current.position.lerp(target, snap ? 1 : speed);
  });

  return <group ref={ref}>{children}</group>;
}

// ═══════════════════════════════════════════════════════════════════════════
// ANIMATED ROTATION — lerps rotation via useFrame for smooth tipping
// ═══════════════════════════════════════════════════════════════════════════

function AnimatedRotation({
  targetRot,
  children,
  speed = 0.08,
}: {
  targetRot: [number, number, number];
  children: React.ReactNode;
  speed?: number;
}) {
  const ref = useRef<Group>(null);
  const target = useRef(new Vector3(...targetRot));
  const k = useContext(SnapContext) ? 1 : speed;

  useEffect(() => {
    target.current.set(...targetRot);
  }, [targetRot[0], targetRot[1], targetRot[2]]);

  useFrame(() => {
    if (!ref.current) return;
    const r = ref.current.rotation;
    r.x += (target.current.x - r.x) * k;
    r.y += (target.current.y - r.y) * k;
    r.z += (target.current.z - r.z) * k;
  });

  return <group ref={ref}>{children}</group>;
}

// ═══════════════════════════════════════════════════════════════════════════
// HOVERABLE PART WRAPPER — shows a piece's dimensions/material
//
// Mouse: on hover. Touch (and click): tap a piece to show its label, tap it
// again (or tap empty space) to hide it, so the label isn't only visible
// while a finger is held on it, under the thumb. One label at a time; the
// guide clears it when the build steps open. A tap that turned into a drag
// (rotating the view) doesn't count.
// ═══════════════════════════════════════════════════════════════════════════

const PartLabelContext = createContext<{
  selected: string | null;
  setSelected: (id: string | null) => void;
  /** Pan the camera so a tapped piece (and its label) sits mid-screen */
  centerOn?: (p: Vector3) => void;
} | null>(null);

/** True inside the piece whose label is showing: its meshes draw an outline. */
const OutlinedContext = createContext(false);

/** A yellow silhouette around the parent mesh while its piece is selected (or hovered with a mouse). */
function SelectOutline() {
  const on = useContext(OutlinedContext);
  // Not screenspace: thickness is in pixels, so it reads the same at any zoom
  return on ? <Outlines thickness={3.5} color="#facc15" toneMapped={false} /> : null;
}

/** Pixels a press can move and still count as a tap, not a rotate. */
const TAP_SLOP_PX = 8;

function HoverablePart({
  children,
  label,
  position,
  visible = true,
}: {
  children: React.ReactNode;
  label: string;
  position?: [number, number, number];
  visible?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const id = useId();
  const shared = useContext(PartLabelContext);
  const [localSelected, setLocalSelected] = useState(false);
  const selected = shared ? shared.selected === id : localSelected;
  const measure = useMeasure();

  if (!visible) return <>{children}</>;

  return (
    <group
      position={position}
      onPointerOver={(e) => {
        e.stopPropagation();
        // Touch "hovers" only while the finger is down: taps handle touch.
        if (e.nativeEvent.pointerType !== "mouse") return;
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={(e) => {
        if (e.nativeEvent.pointerType !== "mouse") return;
        setHovered(false);
        document.body.style.cursor = "auto";
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta > TAP_SLOP_PX) return; // dragged to rotate the view
        if (shared) shared.setSelected(selected ? null : id);
        else setLocalSelected((v) => !v);
        // Showing the label: bring the piece to the middle so the whole label fits
        if (!selected) shared?.centerOn?.(e.eventObject.getWorldPosition(new Vector3()));
      }}
    >
      <OutlinedContext.Provider value={hovered || selected}>{children}</OutlinedContext.Provider>
      {(hovered || selected) && (
        <Html center position={[0, 2, 0]} style={{ pointerEvents: "none" }}>
          <div
            style={{
              background: "rgba(15, 23, 42, 0.95)",
              color: "#fbbf24",
              padding: "8px 14px",
              borderRadius: "10px",
              fontSize: "11px",
              fontWeight: 700,
              whiteSpace: "normal",
              border: "1px solid rgba(251, 191, 36, 0.3)",
              boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
              maxWidth: "280px",
              width: "max-content",
              textAlign: "center",
              lineHeight: 1.4,
            }}
          >
            {measure(label)}
          </div>
        </Html>
      )}
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SQUARE CHECK — two tape measures across the back face's diagonals
//
// For the steps where the frame lies on its front and gets checked for
// square (step.squareCheck). Real-world scale: a 3" case and a 1" blade, so
// it reads as a tool next to a 6-foot rack. The hook stays on one corner and
// the case pulls out to the opposite corner; then the second tape does the
// other diagonal. Each shows its length when it lands, then a callout says
// they should match within 1/8". Snapshots (PDF) draw both laid out, with
// the callout painted into the image (no HTML in a captured frame).
// ═══════════════════════════════════════════════════════════════════════════

/** Seconds: wait for the step card to collapse, pull each tape, pause between. */
const TAPE_DELAY = 0.45;
const TAPE_PULL = 1.1;
const TAPE_GAP = 0.3;

const TAPE_BLADE_W = 1; // inches
const TAPE_CASE = { len: 3, w: 3, h: 1.6 };

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** A 12" stretch of tape blade: red with white 1/8", 1/2" and inch ticks (reads on white and on pine, and in print). Repeats along the blade. */
function makeBladeTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 64;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#dc2626";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#ffffff";
  const perIn = c.width / 12;
  for (let i = 0; i < 96; i++) {
    const x = (i / 8) * perIn;
    const h = i % 8 === 0 ? 30 : i % 4 === 0 ? 20 : 11;
    g.fillRect(x, 0, i % 8 === 0 ? 3 : 2, h);
  }
  g.font = "bold 22px sans-serif";
  for (let i = 1; i < 12; i++) g.fillText(String(i), i * perIn + 5, 56);
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A label painted into the scene (for snapshots, where HTML isn't captured). */
function makeLabelTexture(lines: string[]): { texture: CanvasTexture; aspect: number } | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return null;
  const font = (bold: boolean) => `${bold ? 800 : 600} 44px sans-serif`;
  g.font = font(true);
  const w = Math.ceil(Math.max(...lines.map((l, i) => ((g.font = font(i === 0)), g.measureText(l).width)))) + 64;
  const lineH = 58;
  c.width = w;
  c.height = lines.length * lineH + 36;
  g.fillStyle = "rgba(15, 23, 42, 0.94)";
  g.beginPath();
  g.roundRect(0, 0, c.width, c.height, 22);
  g.fill();
  lines.forEach((l, i) => {
    g.font = font(i === 0);
    g.fillStyle = i === 0 ? "#fbbf24" : "#e5e7eb";
    g.fillText(l, 32, 18 + lineH * (i + 1) - 14);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return { texture: t, aspect: c.width / c.height };
}

const tapeLabelStyle: React.CSSProperties = {
  background: "rgba(15, 23, 42, 0.92)",
  color: "#fbbf24",
  padding: "3px 8px",
  borderRadius: "8px",
  fontSize: "11px",
  fontWeight: 800,
  whiteSpace: "nowrap",
  border: "1px solid rgba(251, 191, 36, 0.35)",
  boxShadow: "0 2px 10px rgba(0,0,0,0.35)",
};

/** One tape: hook at `from`, the case pulled out to `to` (inches, on a face whose normal is +Z). */
function TapeMeasure({
  from,
  to,
  z,
  progress,
}: {
  from: [number, number];
  to: [number, number];
  z: number;
  /** 0…1 how far the case has been pulled (read every frame) */
  progress: React.MutableRefObject<number>;
}) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const blade = useRef<Mesh>(null);
  const caseRef = useRef<Group>(null);
  const texture = useMemo(() => makeBladeTexture(), []);
  useEffect(() => () => texture?.dispose(), [texture]);

  useFrame(() => {
    const l = Math.max(0.001, len * progress.current);
    if (blade.current) {
      blade.current.scale.x = l;
      blade.current.position.x = l / 2;
      blade.current.visible = progress.current > 0.002;
    }
    if (texture) texture.repeat.x = l / 12;
    if (caseRef.current) caseRef.current.position.x = l;
  });

  return (
    <group position={[from[0], from[1], z]} rotation={[0, 0, angle]}>
      {/* Hook, over the corner */}
      <mesh position={[-0.12, 0, 0.12]}>
        <boxGeometry args={[0.24, TAPE_BLADE_W + 0.2, 0.36]} />
        <meshStandardMaterial color="#4b5563" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Blade */}
      <mesh ref={blade} position={[0, 0, 0.03]} scale={[0.001, 1, 1]}>
        <planeGeometry args={[1, TAPE_BLADE_W]} />
        <meshStandardMaterial map={texture ?? undefined} color={texture ? "#ffffff" : "#dc2626"} roughness={0.6} />
      </mesh>
      {/* Case: red body, dark face, lying flat */}
      <group ref={caseRef}>
        <mesh position={[TAPE_CASE.len / 2, 0, TAPE_CASE.h / 2]} castShadow>
          <boxGeometry args={[TAPE_CASE.len, TAPE_CASE.w, TAPE_CASE.h]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.45} />
        </mesh>
        <mesh position={[TAPE_CASE.len / 2 + 0.2, 0, TAPE_CASE.h + 0.01]}>
          <boxGeometry args={[TAPE_CASE.len - 0.9, TAPE_CASE.w - 0.9, 0.04]} />
          <meshStandardMaterial color="#111827" roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

function SquareCheckTapes({
  width,
  height,
  z,
  y0,
  realWidth,
  runKey,
  onLanded,
}: {
  /** Back face as drawn (inches): x 0…width, y y0…y0+height, at depth z */
  width: number;
  height: number;
  z: number;
  y0: number;
  /** Real plate length, for the reading (plywood plates run a little longer than drawn) */
  realWidth: number;
  /** Changes each time the tapes are switched on: replays the pull */
  runKey: number;
  /** How many tapes have landed (0, 1, 2) — the guide shows the callout at 2 */
  onLanded?: (n: number) => void;
}) {
  const snap = useContext(SnapContext);
  const measure = useMeasure();
  const p1 = useRef(snap ? 1 : 0);
  const p2 = useRef(snap ? 1 : 0);
  const started = useRef<number | null>(null);
  const [landed, setLanded] = useState(snap ? 2 : 0);

  useEffect(() => {
    started.current = null;
    p1.current = snap ? 1 : 0;
    p2.current = snap ? 1 : 0;
    setLanded(snap ? 2 : 0);
  }, [runKey, snap]);

  useFrame(({ clock }) => {
    if (snap) return;
    if (started.current == null) started.current = clock.elapsedTime;
    const t = clock.elapsedTime - started.current - TAPE_DELAY;
    p1.current = easeInOut(Math.min(1, Math.max(0, t / TAPE_PULL)));
    p2.current = easeInOut(Math.min(1, Math.max(0, (t - TAPE_PULL - TAPE_GAP) / TAPE_PULL)));
    const n = (p1.current >= 1 ? 1 : 0) + (p2.current >= 1 ? 1 : 0);
    if (n !== landed) {
      setLanded(n);
      onLanded?.(n);
    }
  });

  // Inset a hair so the hooks catch the corners, not the air beside them.
  const i = 0.4;
  const a: [number, number] = [i, y0 + i];
  const b: [number, number] = [width - i, y0 + height - i];
  const c: [number, number] = [width - i, y0 + i];
  const d: [number, number] = [i, y0 + height - i];
  const diagonal = `${toFraction(Math.hypot(realWidth, height))}"`;
  const reading = measure(diagonal);
  const callout = measure('Match within ±1/8" = square');

  const snapLabel = useMemo(
    () => (snap ? makeLabelTexture([measure(`Both diagonals ${diagonal}`), callout]) : null),
    [snap, measure, diagonal, callout],
  );
  useEffect(() => () => snapLabel?.texture.dispose(), [snapLabel]);

  const lift = 2.2; // labels float just above the tapes
  const mid = (p: [number, number], q: [number, number], f: number): [number, number, number] => [
    p[0] + (q[0] - p[0]) * f,
    p[1] + (q[1] - p[1]) * f,
    z + lift,
  ];

  return (
    <group>
      <TapeMeasure from={a} to={b} z={z} progress={p1} />
      <TapeMeasure from={c} to={d} z={z + 0.05} progress={p2} />
      {!snap && landed >= 1 && (
        <Html position={mid(a, b, 0.22)} center style={{ pointerEvents: "none" }}>
          <div style={tapeLabelStyle}>{reading}</div>
        </Html>
      )}
      {!snap && landed >= 2 && (
        <>
          <Html position={mid(c, d, 0.22)} center style={{ pointerEvents: "none" }}>
            <div style={tapeLabelStyle}>{reading}</div>
          </Html>
        </>
      )}
      {/* Faces the camera, upright, so it reads straight in the printed step */}
      {snapLabel && (
        <sprite position={[width / 2, y0 + height / 2, z + 6]} scale={[width * 0.62, (width * 0.62) / snapLabel.aspect, 1]}>
          <spriteMaterial map={snapLabel.texture} transparent toneMapped={false} depthTest={false} />
        </sprite>
      )}
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PART PRIMITIVES — with visibility/ghost support + hover labels
// ═══════════════════════════════════════════════════════════════════════════

function FadeGroup({
  vis,
  children,
}: {
  vis: PartVisibility;
  children: React.ReactNode;
}) {
  const ref = useRef<Group>(null);
  const targetOpacity = vis === "visible" ? 1 : vis === "ghosted" ? 0.12 : 0;
  const currentOpacity = useRef(targetOpacity);

  useFrame(() => {
    currentOpacity.current += (targetOpacity - currentOpacity.current) * 0.08;
    if (!ref.current) return;
    ref.current.visible = currentOpacity.current > 0.01;
  });

  if (vis === "hidden") return null;

  return <group ref={ref}>{children}</group>;
}

// ═══════════════════════════════════════════════════════════════════════════
// FOCUS CLOSE-UP — a joining step's pieces slide in and get their screws
//
// The server picks the pieces (step.focus): e.g. the top two rails of one
// ladder, or both plates at the end nearest the camera. While the camera
// zooms in, each piece waits highlighted beside its spot, slides in, then
// its screws drive one at a time, spinning. Then the glow fades and the
// step's other screws (held back so they don't float in the air before the
// plate is there) appear. Snapshots (PDF) skip all of it.
// ═══════════════════════════════════════════════════════════════════════════

/** Seconds */
const FOCUS = { lead: 0.9, slide: 0.65, settle: 0.12, drive: 0.24, gap: 0.07, between: 0.2, fade: 0.7 };

interface FocusPlan {
  beats: { slideStart: number; slideEnd: number; screwStarts: number[] }[];
  /** When the first piece is in place (held screw sets appear) */
  firstLand: number;
  /** When the last screw is in */
  end: number;
}

function planFocus(focus: StepFocus, screwCount: (b: StepFocus["beats"][number]) => number): FocusPlan {
  let t = FOCUS.lead;
  const beats = focus.beats.map((b) => {
    const slideStart = t;
    const slideEnd = t + FOCUS.slide;
    const n = screwCount(b);
    const screwStarts = Array.from({ length: n }, (_, k) => slideEnd + FOCUS.settle + k * (FOCUS.drive + FOCUS.gap));
    t = (n ? screwStarts[n - 1] + FOCUS.drive : slideEnd) + FOCUS.between;
    return { slideStart, slideEnd, screwStarts };
  });
  return { beats, firstLand: beats[0]?.slideEnd ?? 0, end: t };
}

/** Seconds since the close-up began; starts on the first frame that asks. */
type FocusClock = { t0: number | null };
function focusTime(c: FocusClock, now: number): number {
  if (c.t0 == null) c.t0 = now;
  return now - c.t0;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Pulses the highlight while pieces go on, then fades it out. */
function FocusDirector({ clock, plan }: { clock: FocusClock; plan: FocusPlan }) {
  useFrame(({ clock: c }) => {
    const t = focusTime(clock, c.elapsedTime);
    const k =
      t < plan.end
        ? 0.42 + 0.2 * Math.sin(t * 6)
        : 0.42 * (1 - clamp01((t - plan.end) / FOCUS.fade));
    for (const m of GLOW_MATS) m.emissiveIntensity = k;
  });
  return null;
}

/** A piece being joined: waits at `from`, then slides into place. */
function FocusPiece({
  part,
  from,
  slideStart,
  clock,
  ownScrews,
}: {
  part: ScenePart;
  from: V3;
  slideStart: number;
  clock: FocusClock;
  /** The close-up drives this piece's own screws (braces) */
  ownScrews: boolean;
}) {
  const ref = useRef<Group>(null);
  useFrame(({ clock: c }) => {
    if (!ref.current) return;
    const e = easeOut(clamp01((focusTime(clock, c.elapsedTime) - slideStart) / FOCUS.slide));
    ref.current.position.set(from[0] * (1 - e), from[1] * (1 - e), from[2] * (1 - e));
  });
  return (
    <group ref={ref} position={from}>
      <ScenePiece part={part} vis="visible" glow hideScrews={ownScrews} />
    </group>
  );
}

/** Seconds the seat ring takes to spread and fade */
const SEAT_RING = 0.4;

/** One screw driving in: out by its length, spinning in to seat, with a ring that pops as it seats (screws are small on screen). */
function DrivenScrew({
  screw,
  start,
  clock,
  parent,
}: {
  screw: SceneScrew;
  start: number;
  clock: FocusClock;
  /** For a part's own screws: the part's position and Z rotation */
  parent?: { pos: V3; rz: number };
}) {
  const ref = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const ringMat = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock: c }) => {
    if (!ref.current) return;
    const t = focusTime(clock, c.elapsedTime) - start;
    ref.current.visible = t >= 0;
    const p = clamp01(t / FOCUS.drive);
    // Model: head at the origin, tip toward -Y — back it out along +Y
    ref.current.position.y = screw.len * (1 - easeOut(p));
    ref.current.rotation.y = -p * Math.PI * 6;
    if (ring.current && ringMat.current) {
      const r = (t - FOCUS.drive) / SEAT_RING;
      ring.current.visible = r >= 0 && r < 1;
      ring.current.scale.setScalar(0.6 + 1.6 * easeOut(clamp01(r)));
      ringMat.current.opacity = 0.9 * (1 - clamp01(r));
    }
  });
  const body = (
    <group position={screw.pos} rotation={screw.rot}>
      <group ref={ref} visible={false}>
        <ConstructionScrew position={[0, 0, 0]} length={screw.len} label={screw.label} visible />
      </group>
      {/* Seat ring, flat on the face the head lands on */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} visible={false} renderOrder={10}>
        <ringGeometry args={[0.45, 0.62, 32]} />
        <meshBasicMaterial ref={ringMat} color="#facc15" transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
  return parent ? (
    <group position={parent.pos} rotation={[0, 0, parent.rz]}>
      {body}
    </group>
  ) : (
    body
  );
}

/** Screws that wait until the first piece is in place. */
function HeldGroup({ clock, until, children }: { clock: FocusClock; until: number; children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock: c }) => {
    if (ref.current) ref.current.visible = focusTime(clock, c.elapsedTime) >= until;
  });
  return (
    <group ref={ref} visible={false}>
      {children}
    </group>
  );
}

/** A frame point (inches) in world units: the assembly is centered, scaled, and maybe laid on its front. */
function frameToWorld(scene: GuideScene, laid: boolean, p: V3): Vector3 {
  const x = (p[0] - scene.totalW / 2) * S;
  const y = (p[1] - scene.overallH / 2) * S;
  const z = (p[2] - scene.depth / 2) * S;
  // Laid: rotation -90° about X takes (x, y, z) to (x, z, -y)
  return laid ? new Vector3(x, z, -y) : new Vector3(x, y, z);
}

/** A shot at a frame-space box, from a frame-space direction. */
function boxShot(scene: GuideScene, laid: boolean, min: V3, max: V3, view: V3, key: string, pad: number, dur: number): Shot {
  const a = frameToWorld(scene, laid, min);
  const b = frameToWorld(scene, laid, max);
  const o = frameToWorld(scene, laid, [scene.totalW / 2, scene.overallH / 2, scene.depth / 2]);
  const dir = frameToWorld(scene, laid, [
    scene.totalW / 2 + view[0],
    scene.overallH / 2 + view[1],
    scene.depth / 2 + view[2],
  ])
    .sub(o)
    .normalize();
  const corners: Vector3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) corners.push(frameToWorld(scene, laid, [x, y, z]));
  return { key, center: a.clone().add(b).multiplyScalar(0.5), dir, corners, pad, dur };
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPLODED VIEW ENGINE v2
//
// Mode: "exploded" | "step"
// In "exploded" mode, all parts get explosion offsets.
// In "step" mode, parts animate to positions based on step with fades.
// ═══════════════════════════════════════════════════════════════════════════

interface ExplodedAssemblyProps {
  scene: GuideScene;
  mode: "exploded" | "step";
  stepIndex: number;
  /** Square-check tape measures: shown while on; a new runKey replays the pull */
  squareTapes?: { on: boolean; runKey: number; onLanded?: (n: number) => void };
  /** Studio floor under the model: follows it as it tips over */
  floor?: boolean;
  /** Changes to replay the step's close-up */
  replayKey?: number;
}

const ZERO: [number, number, number] = [0, 0, 0];
const LAID_DOWN: [number, number, number] = [-Math.PI / 2, 0, 0];
const UPRIGHT: [number, number, number] = [0, 0, 0];

/** Bevel radius for a board kind (lumberGeometry) */
const RADIUS: Record<ScenePart["kind"], number> = { pine: 0.12, plywood: 0.03, plytop: 0.06, caster: 0 };

function boardMaterial(kind: ScenePart["kind"], ghost: boolean, glow = false): Material[] {
  if (kind === "plywood") return ghost ? PLYWOOD_GHOST : glow ? PLYWOOD_GLOW : PLYWOOD_MAT;
  if (kind === "plytop") return ghost ? PLYTOP_GHOST : glow ? PLYTOP_GLOW : PLYTOP_MAT;
  return ghost ? PINE_GHOST : glow ? PINE_GLOW : PINE_MAT;
}

/** One board, caster or brace of the scene, as the server laid it out. */
function ScenePiece({
  part,
  vis,
  glow = false,
  hideScrews = false,
}: {
  part: ScenePart;
  vis: PartVisibility;
  /** Being joined in the step's close-up: highlighted */
  glow?: boolean;
  /** Its own screws are being driven by the close-up instead */
  hideScrews?: boolean;
}) {
  if (vis === "hidden") return null;
  if (part.kind === "caster") {
    if (vis === "ghosted") {
      return (
        <mesh position={[part.pos[0], CASTER_HEIGHT / 2, part.pos[2]]}>
          <boxGeometry args={[3, CASTER_HEIGHT, 3]} />
          <meshStandardMaterial color="#888" transparent opacity={0.15} depthWrite={false} />
        </mesh>
      );
    }
    return (
      <HoverablePart label={part.label ?? ""} position={part.pos}>
        <IndustrialCaster position={[0, 0, 0]} />
        {/* Outline target: the caster's box (the model is many small parts) */}
        <mesh position={[0, CASTER_HEIGHT / 2, 0]}>
          <boxGeometry args={[3.4, CASTER_HEIGHT, 3.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          <SelectOutline />
        </mesh>
      </HoverablePart>
    );
  }
  const size = part.size ?? [1, 1, 1];
  const geo = lumberGeometry(size, lumberVariant(part.pos), RADIUS[part.kind]);
  const mat = boardMaterial(part.kind, vis === "ghosted", glow);
  const solid = vis === "visible";
  if (part.rz != null) {
    // Braces: rotated in the plane of the back face, screws in their own frame
    const brace = (
      <group rotation={[0, 0, part.rz]}>
        <mesh geometry={geo} material={mat} castShadow={solid} receiveShadow={solid}>
          {solid && part.label ? <SelectOutline /> : null}
        </mesh>
        {solid &&
          !hideScrews &&
          part.screws?.map((s, k) => (
            <ConstructionScrew key={k} position={s.pos} rotation={s.rot} length={s.len} label={s.label} visible />
          ))}
      </group>
    );
    return part.label && solid ? (
      <HoverablePart label={part.label} position={part.pos}>
        {brace}
      </HoverablePart>
    ) : (
      <group position={part.pos}>{brace}</group>
    );
  }
  if (part.label && solid) {
    return (
      <HoverablePart label={part.label} position={part.pos}>
        <mesh geometry={geo} material={mat} castShadow receiveShadow>
          <SelectOutline />
        </mesh>
      </HoverablePart>
    );
  }
  return <mesh position={part.pos} geometry={geo} material={mat} castShadow={solid} receiveShadow={solid} />;
}

function ExplodedAssembly({ scene, mode, stepIndex, squareTapes, floor = false, replayKey = 0 }: ExplodedAssemblyProps) {
  const { totalW, frameH, overallH, depth, lift } = scene;
  const cx = totalW / 2;
  const cy = overallH / 2;
  const cz = depth / 2;
  const exploded = mode === "exploded";
  const step = scene.steps[stepIndex] ?? scene.steps[0];

  // The exploded view shows every part this build has (the scene holds only those)
  const vis = (group: PartGroup): PartVisibility => (exploded ? "visible" : step.partStates[group]);

  const assemblyRotation = !exploded && step.laid ? LAID_DOWN : UPRIGHT;

  /** Where a part's channel sits right now: exploded offset, or this step's move. */
  const target = (part: ScenePart): [number, number, number] => {
    if (!part.ch) return ZERO;
    if (exploded) return part.exp ?? ZERO;
    return step.offsets?.[part.ch] ?? ZERO;
  };

  // Floor: the model's lowest point, tracked with the same easing the tip
  // (AnimatedRotation) and the exploded drop (AnimatedGroup) use.
  const floorState = useRef({ rot: assemblyRotation[0], drop: 0 });
  const floorTarget = useRef({ rot: 0, drop: 0, cy, cz });
  floorTarget.current = { rot: assemblyRotation[0], drop: exploded ? scene.explodeDrop : 0, cy, cz };
  const getFloorY = useCallback(() => {
    const f = floorState.current;
    const t = floorTarget.current;
    f.rot += (t.rot - f.rot) * 0.08;
    f.drop += (t.drop - f.drop) * 0.06;
    // Lowest corner of the (cy, cz) half-extents after tipping about X
    return -(t.cy * Math.abs(Math.cos(f.rot)) + t.cz * Math.abs(Math.sin(f.rot))) - f.drop - 0.05;
  }, []);

  const stepKey = exploded ? "exploded" : step.id;

  // The step's joining close-up (none in the exploded view or a snapshot)
  const snap = useContext(SnapContext);
  const focus = !exploded && !snap ? step.focus : undefined;
  const plan = useMemo(
    () =>
      focus
        ? planFocus(focus, (b) =>
            b.screws === "own" ? (scene.parts[b.part]?.screws?.length ?? 0) : (b.screws?.idx.length ?? 0),
          )
        : null,
    [focus, scene.parts],
  );
  // A fresh clock per step and per replay
  const clock = useMemo<FocusClock>(() => ({ t0: null }), [focus, replayKey]);
  const focusBeatOf = useMemo(() => new Map(focus?.beats.map((b, k) => [b.part, k]) ?? []), [focus]);
  /** "set:index" of the screws the close-up drives itself */
  const drivenScrews = useMemo(
    () =>
      new Set(
        focus?.beats.flatMap((b) => {
          const sc = b.screws;
          return sc && sc !== "own" ? sc.idx.map((i) => `${sc.set}:${i}`) : [];
        }) ?? [],
      ),
    [focus],
  );

  return (
    <group scale={[S, S, S]}>
      {floor && <StudioFloor getY={getFloorY} size={4000} />}
      <AnimatedRotation targetRot={assemblyRotation}>
        <group position={[-cx, -cy, -cz]}>
          {scene.parts.map((part, i) => {
            const pv = vis(part.group);
            if (pv === "hidden") return null;
            const beat = focus && plan ? focusBeatOf.get(i) : undefined;
            if (beat != null && focus && plan && pv === "visible") {
              const b = focus.beats[beat];
              return (
                <FadeGroup key={`${i}-${replayKey}`} vis={pv}>
                  <AnimatedGroup targetPos={target(part)}>
                    <FocusPiece
                      part={part}
                      from={b.from}
                      slideStart={plan.beats[beat].slideStart}
                      clock={clock}
                      ownScrews={b.screws === "own"}
                    />
                  </AnimatedGroup>
                </FadeGroup>
              );
            }
            return (
              <FadeGroup key={i} vis={pv}>
                {part.ch ? (
                  <AnimatedGroup targetPos={target(part)}>
                    <ScenePiece part={part} vis={pv} />
                  </AnimatedGroup>
                ) : (
                  <ScenePiece part={part} vis={pv} />
                )}
              </FadeGroup>
            );
          })}

          {scene.screwSets.map((set, k) => {
            if (vis(set.group) !== "visible" || (set.when && !set.when.includes(stepKey))) return null;
            const screws = set.screws.map((s, i) =>
              drivenScrews.has(`${k}:${i}`) ? null : (
                <ConstructionScrew key={`${k}-${i}`} position={s.pos} rotation={s.rot} length={s.len} label={s.label} visible />
              ),
            );
            return plan && focus?.holdSets?.includes(k) ? (
              <HeldGroup key={`${k}-${replayKey}`} clock={clock} until={plan.firstLand}>
                {screws}
              </HeldGroup>
            ) : (
              <group key={k}>{screws}</group>
            );
          })}

          {/* The close-up's screws, driven one at a time */}
          {focus && plan && (
            <group key={`driven-${replayKey}`}>
              <FocusDirector clock={clock} plan={plan} />
              {focus.beats.flatMap((b, bi) => {
                const part = scene.parts[b.part];
                if (!part || vis(part.group) !== "visible") return [];
                if (b.screws === "own") {
                  return (part.screws ?? []).map((sc, k) => (
                    <DrivenScrew
                      key={`${bi}-${k}`}
                      screw={sc}
                      start={plan.beats[bi].screwStarts[k]}
                      clock={clock}
                      parent={{ pos: part.pos, rz: part.rz ?? 0 }}
                    />
                  ));
                }
                const set = b.screws ? scene.screwSets[b.screws.set] : undefined;
                return (b.screws?.idx ?? []).map((idx, k) =>
                  set?.screws[idx] ? (
                    <DrivenScrew key={`${bi}-${k}`} screw={set.screws[idx]} start={plan.beats[bi].screwStarts[k]} clock={clock} />
                  ) : null,
                );
              })}
            </group>
          )}

          {/* Square check: tapes across the back face (it faces up, laid on its front) */}
          {!exploded && step.squareCheck && squareTapes?.on && (
            <SquareCheckTapes
              key={squareTapes.runKey}
              width={totalW}
              height={frameH}
              y0={lift}
              // Over the corner braces once they're on, else on the bare face
              z={depth + (vis("backSupports") !== "hidden" ? scene.braceThick : 0)}
              realWidth={scene.plateLen}
              runKey={squareTapes.runKey}
              onLanded={squareTapes.onLanded}
            />
          )}
        </group>
      </AnimatedRotation>
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CAMERA RIG — glides to each step's view, or to a close-up (Shot)
//
// Every view change is a timed, eased glide of both the camera and the point
// it orbits, starting from wherever the camera is, so a close-up works from
// any angle the user left it at. The moment the user touches the view, the
// glide stops and the camera is theirs. Close-ups are framed inside the part
// of the screen the step card and top badges leave uncovered (insets).
// ═══════════════════════════════════════════════════════════════════════════

/** A close-up: look at `center` (world units) from direction `dir`, fitting the box `corners`. */
interface Shot {
  key: string;
  center: Vector3;
  dir: Vector3;
  corners: Vector3[];
  /** > 1 leaves room around the subject */
  pad: number;
  /** Seconds */
  dur: number;
}

/** Screen pixels covered by the overlays: close-ups center in what's left. */
interface Insets {
  top: number;
  bottom: number;
  left: number;
}

/** What the guide can ask of the camera from outside the rig. */
interface RigApi {
  /** Pan so a world point sits in the middle of the uncovered screen */
  centerOn: (p: Vector3) => void;
}

interface Glide {
  fromP: Vector3;
  fromT: Vector3;
  toP: Vector3;
  toT: Vector3;
  dur: number;
  t0: number | null;
}

const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0 };
const WORLD_UP = new Vector3(0, 1, 0);

function GuideCameraRig({
  scene,
  cameraHint,
  viewKey,
  shot,
  insets,
  api,
  distanceScale = 1,
}: {
  scene: GuideScene;
  cameraHint?: string;
  /** A new key glides to this view (each step, replay, tape toggle) */
  viewKey?: string;
  /** A close-up instead of the hint's preset view */
  shot?: Shot | null;
  insets?: React.MutableRefObject<Insets>;
  api?: React.MutableRefObject<RigApi | null>;
  /** < 1 frames the unit tighter (print renders have no zoom control) */
  distanceScale?: number;
}) {
  const { camera, size } = useThree();
  const controlsRef = useRef<any>(null);
  const isFirstRender = useRef(true);
  const glide = useRef<Glide | null>(null);

  const sw = scene.totalW * S;
  const sh = scene.overallH * S;
  // Framed for a 30"-deep unit whatever its depth, so every module sits the same
  const sd = 30 * S;
  const maxDim = Math.max(sw, sh, sd);
  const dist = maxDim * 2.8 * distanceScale;

  const presetPos = useCallback(
    (hint?: string): Vector3 => {
      switch (hint) {
        case "side":
        case "close-side":
          return new Vector3(dist * 1.4, dist * 0.5, dist * 0.3);
        case "front":
          return new Vector3(dist * 0.2, dist * 0.5, dist * 1.4);
        case "bottom":
          return new Vector3(dist * 0.8, -dist * 0.3, dist * 1.0);
        case "top-down":
          return new Vector3(dist * 0.1, dist * 1.2, dist * 0.3);
        case "laid-front":
          // Elevated 3/4 view looking down at unit laid on its front
          return new Vector3(dist * 0.8, dist * 1.2, dist * 0.6);
        case "laid-bottom":
          // Angled view showing bottom plate area of laid-down unit
          return new Vector3(dist * 0.6, dist * 1.0, dist * 0.9);
        default:
          return new Vector3(dist * 0.9, dist * 0.65, dist * 1.1);
      }
    },
    [dist],
  );

  /** Camera position + orbit point that put `center` mid-way in the uncovered screen at distance d, looking along -dir. */
  const framed = useCallback(
    (center: Vector3, dir: Vector3, d: number) => {
      const cam = camera as { fov?: number };
      const vfov = (((cam.fov ?? 40) * Math.PI) / 180) / 2;
      const ins = insets?.current ?? NO_INSETS;
      const H = Math.max(size.height, 1);
      // Screen offset (px) of the uncovered area's center from the canvas center
      const dx = ins.left / 2;
      const dy = (ins.bottom - ins.top) / 2;
      const perPx = (2 * d * Math.tan(vfov)) / H;
      const look = dir.clone().negate();
      const right = new Vector3().crossVectors(look, WORLD_UP);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      const up = new Vector3().crossVectors(right, look).normalize();
      const target = center.clone().addScaledVector(right, -dx * perPx).addScaledVector(up, -dy * perPx);
      return { pos: target.clone().addScaledVector(dir, d), target };
    },
    [camera, insets, size.height],
  );

  /** Distance at which every corner fits inside the uncovered screen, looking at `center` along -dir. */
  const fitDistance = useCallback(
    (center: Vector3, dir: Vector3, corners: Vector3[]) => {
      const cam = camera as { fov?: number };
      const tanV0 = Math.tan((((cam.fov ?? 40) * Math.PI) / 180) / 2);
      const ins = insets?.current ?? NO_INSETS;
      const W = Math.max(size.width, 1);
      const H = Math.max(size.height, 1);
      const tanV = tanV0 * Math.max(0.3, (H - ins.top - ins.bottom) / H);
      const tanH = tanV0 * (W / H) * Math.max(0.3, (W - ins.left) / W);
      const look = dir.clone().negate();
      const right = new Vector3().crossVectors(look, WORLD_UP);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      const up = new Vector3().crossVectors(right, look).normalize();
      let need = 0;
      for (const c of corners) {
        const o = c.clone().sub(center);
        const along = o.dot(dir);
        need = Math.max(need, along + Math.abs(o.dot(right)) / tanH, along + Math.abs(o.dot(up)) / tanV);
      }
      return need;
    },
    [camera, insets, size.width, size.height],
  );

  const startGlide = useCallback(
    (toP: Vector3, toT: Vector3, dur: number) => {
      const target = controlsRef.current?.target ?? new Vector3();
      glide.current = { fromP: camera.position.clone(), fromT: target.clone(), toP, toT, dur, t0: null };
    },
    [camera],
  );

  useEffect(() => {
    let toP: Vector3;
    let toT: Vector3;
    if (shot) {
      const d = fitDistance(shot.center, shot.dir, shot.corners) * shot.pad;
      ({ pos: toP, target: toT } = framed(shot.center, shot.dir, d));
    } else {
      toP = presetPos(cameraHint);
      toT = new Vector3();
    }

    // Instant on first render, a glide after
    if (isFirstRender.current) {
      isFirstRender.current = false;
      camera.position.copy(toP);
      camera.lookAt(toT);
      controlsRef.current?.target.copy(toT);
      controlsRef.current?.update();
      return;
    }
    startGlide(toP, toT, shot ? shot.dur : 0.8);
    // The view moves on a new key (or a new framing), not on every re-render
  }, [viewKey, shot?.key, dist]);

  useEffect(() => {
    if (!api) return;
    api.current = {
      centerOn: (p: Vector3) => {
        const target = controlsRef.current?.target ?? new Vector3();
        const offset = camera.position.clone().sub(target);
        const d = offset.length();
        const { target: toT } = framed(p, offset.clone().normalize(), d);
        startGlide(toT.clone().add(offset), toT, 0.45);
      },
    };
    return () => {
      api.current = null;
    };
  }, [api, camera, framed, startGlide]);

  useFrame(({ clock }) => {
    const g = glide.current;
    if (!g) return;
    if (g.t0 == null) g.t0 = clock.elapsedTime;
    const p = Math.min(1, (clock.elapsedTime - g.t0) / g.dur);
    const e = easeInOut(p);
    camera.position.lerpVectors(g.fromP, g.toP, e);
    if (controlsRef.current) {
      controlsRef.current.target.lerpVectors(g.fromT, g.toT, e);
      controlsRef.current.update();
    } else {
      camera.lookAt(g.toT);
    }
    if (p >= 1) glide.current = null;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      autoRotate={false}
      enablePan
      panSpeed={0.5}
      rotateSpeed={0.6}
      zoomSpeed={0.8}
      minPolarAngle={0.1}
      maxPolarAngle={Math.PI * 0.85}
      minDistance={0.15}
      maxDistance={dist * 5}
      enableDamping
      dampingFactor={0.08}
      onStart={() => {
        glide.current = null;
      }}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP CARD v2 — tools, pro tips, materials, fasteners
// ═══════════════════════════════════════════════════════════════════════════

function StepCard({
  step,
  stepIndex,
  totalSteps,
  onNext,
  onPrev,
  onReset,
  expanded,
  onToggleExpanded,
  squareTapesOn = false,
  onToggleSquareTapes,
  onReplay,
}: {
  step: GuideStep;
  stepIndex: number;
  totalSteps: number;
  onNext: () => void;
  onPrev: () => void;
  onReset: () => void;
  /** Collapsed = compact bar (title, 2-line instruction, nav) so the 3D view stays usable */
  expanded: boolean;
  onToggleExpanded: () => void;
  /** Square-check steps: the tape measures are showing in the 3D */
  squareTapesOn?: boolean;
  onToggleSquareTapes?: () => void;
  /** Steps with a joining close-up: play it again */
  onReplay?: () => void;
}) {
  // Step text and quantities come resolved from the server (lib/server/guide-scene.ts)
  const materials = step.materials;
  const isLast = stepIndex === totalSteps - 1;
  const measure = useMeasure();
  const resolvedInstruction = measure(step.instruction);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Step header */}
      <div className={`shrink-0 border-b border-slate-700 ${expanded ? "px-5 py-4" : "px-4 py-3"}`}>
        <div className="mb-1 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-yellow-400 text-xs font-black text-gray-950">
            {stepIndex + 1}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
            Step {stepIndex + 1} of {totalSteps}
          </span>
          {step.focus && onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="ml-auto flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300"
            >
              <Play className="h-3 w-3" aria-hidden />
              Replay
            </button>
          )}
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            className={`${step.focus && onReplay ? "" : "ml-auto "}flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300`}
          >
            {expanded ? "Hide details" : "Details"}
            <ChevronRight className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-90" : "-rotate-90"}`} />
          </button>
        </div>
        <h3 className={`${expanded ? "text-lg" : "text-base"} font-extrabold text-white`}>{measure(step.title)}</h3>
        {!expanded && (
          <button type="button" onClick={onToggleExpanded} className="mt-1 block text-left">
            <span className="line-clamp-2 text-xs leading-snug text-stone-400">{resolvedInstruction}</span>
          </button>
        )}
        {/* Collapsed bar on a square-check step: the same switch as the Pro Tip */}
        {!expanded && step.squareCheck && onToggleSquareTapes && (
          <button
            type="button"
            onClick={onToggleSquareTapes}
            aria-pressed={squareTapesOn}
            className="mt-2 flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
          >
            {squareTapesOn ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />
                Tape measures on · hide
              </>
            ) : (
              <>
                <span className="relative flex h-1.5 w-1.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </span>
                <Ruler className="h-3 w-3" aria-hidden />
                Pro tip: check for square in 3D
              </>
            )}
          </button>
        )}
        {/* Progress bar */}
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-yellow-400 transition-all duration-500"
            style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
          />
        </div>
      </div>

      {/* Scrollable content area */}
      <div className={`scrollbar-dark min-h-0 flex-1 overflow-y-auto ${expanded ? "" : "hidden"}`}>
        {/* Instruction */}
        <div className="border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-2">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" />
            <p className="text-sm leading-relaxed text-stone-300">
              {resolvedInstruction}
            </p>
          </div>
        </div>

        {/* Tools required */}
        {step.tools.length > 0 && (
          <div className="border-b border-slate-800 px-5 py-3">
            <div className="mb-2 flex items-center gap-1.5">
              <Hammer className="h-3.5 w-3.5 text-orange-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
                Tools
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {step.tools.map((tool, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-stone-300"
                  title={tool.detail ? measure(tool.detail) : undefined}
                >
                  {measure(tool.name)}
                  {tool.detail && (
                    <span className="text-stone-600">({measure(tool.detail)})</span>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Screw callout */}
        {step.screwType && (
          <div className="border-b border-slate-800 px-5 py-3">
            <div className="rounded-lg border border-yellow-400/20 bg-yellow-400/5 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                Fastener
              </p>
              <p className="mt-0.5 text-sm font-semibold text-white">
                {measure(step.screwType.label, { keep: true })}
              </p>
              <p className="text-[11px] text-stone-400">
                {measure(step.screwType.description)}
              </p>
            </div>
          </div>
        )}

        {/* Material checklist */}
        <div className="px-5 py-4">
          <div className="mb-2 flex items-center gap-1.5">
            <Package className="h-3.5 w-3.5 text-yellow-400" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
              Materials for this step
            </span>
          </div>
          <ul className="space-y-1.5">
            {materials.map((m, i) => (
              <li
                key={i}
                className="flex items-center gap-2.5 rounded-lg bg-slate-800/60 px-3 py-2"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">{measure(m.name, { keep: true })}</p>
                  <p className="text-[10px] text-stone-500">{measure(m.detail)}</p>
                </div>
                <span className="font-mono text-sm font-bold text-yellow-400">
                  ×{m.qty}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Pro tip — on square-check steps it also shows the tape measures in 3D */}
        {step.proTip && (
          <div className="px-5 pb-4">
            {step.squareCheck && onToggleSquareTapes ? (
              <button
                type="button"
                onClick={onToggleSquareTapes}
                aria-pressed={squareTapesOn}
                className={`group w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                  squareTapesOn
                    ? "border-emerald-400/50 bg-emerald-500/10"
                    : "border-emerald-500/20 bg-emerald-500/5 hover:border-emerald-400/40 hover:bg-emerald-500/10"
                }`}
              >
                <div className="flex items-start gap-2">
                  <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Pro Tip</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-stone-400">{measure(step.proTip)}</p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                      {squareTapesOn ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />
                          Showing in 3D · tap to hide
                        </>
                      ) : (
                        <>
                          <span className="relative flex h-1.5 w-1.5" aria-hidden>
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          </span>
                          <Ruler className="h-3 w-3" aria-hidden />
                          Tap to see it in 3D
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </button>
            ) : (
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
                <div className="flex items-start gap-2">
                  <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Pro Tip</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-stone-400">{measure(step.proTip)}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation — always visible at bottom */}
      <div className={`shrink-0 border-t border-slate-700 ${expanded ? "px-5 py-4" : "px-4 py-2.5"}`}>
        <div className="flex gap-2">
          {stepIndex > 0 ? (
            <button
              onClick={onPrev}
              className="flex items-center gap-1 rounded-lg border border-slate-600 px-4 py-2.5 text-xs font-bold uppercase text-stone-300 transition-colors hover:border-stone-400 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
          ) : (
            <button
              onClick={onReset}
              className="flex items-center gap-1 rounded-lg border border-slate-600 px-4 py-2.5 text-xs font-bold uppercase text-stone-300 transition-colors hover:border-stone-400 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Exploded
            </button>
          )}
          <button
            onClick={isLast ? onReset : onNext}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-yellow-400 py-2.5 text-xs font-bold uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300"
          >
            {isLast ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                Restart
              </>
            ) : (
              <>
                Next Step
                <ChevronRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN EXPORT — AssemblyGuide v2
//
// Full-screen 3D viewport with floating step card overlay.
// The step card is an absolute-positioned window inside the viewport,
// not a sidebar — works on all screen sizes.
// ═══════════════════════════════════════════════════════════════════════════

interface AssemblyGuideProps {
  /** The finished guide for this module, built on the server (lib/server/guide-scene.ts) */
  scene: GuideScene;
  /** For the title badges only */
  cols: number;
  rows: number;
  toteType: ToteType;
  hasWheels?: boolean;
  hasTop?: boolean;
  onClose?: () => void;
  /** Replaces the "{cols}×{rows} {tote} Storage Unit" title (e.g. "Module A") */
  label?: string;
  /** Extra panel stacked under the top-left badge (e.g. a module map) */
  hud?: React.ReactNode;
  /** Called with the step shown (1-based) and the step count, in step mode */
  onStep?: (step: number, total: number) => void;
}

export default function AssemblyGuide({
  scene,
  cols,
  rows,
  toteType,
  hasWheels: hasWheelsProp = true,
  hasTop = false,
  onClose,
  label,
  hud,
  onStep,
}: AssemblyGuideProps) {
  // Mini racks never roll (a 2×3 plate is narrower than a caster plate)
  const hasWheels = toteType === "MINI" ? false : hasWheelsProp;
  const steps = scene.steps;

  const [mode, setMode] = useState<"exploded" | "step">("exploded");
  // Phones start with the compact step bar so the 3D view stays usable;
  // wider screens have room beside the model for the full card.
  const [detailsOpen, setDetailsOpen] = useState(
    () => typeof window === "undefined" || window.matchMedia("(min-width: 640px)").matches,
  );
  const [stepIndex, setStepIndex] = useState(0);

  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (mode === "step" && steps.length) onStep?.(stepIndex + 1, steps.length);
  }, [mode, stepIndex, steps.length, onStep]);

  // The camera rig's controls, and the screen the overlays leave uncovered
  const rigApi = useRef<RigApi | null>(null);
  const insets = useRef<Insets>({ ...NO_INSETS });
  const rootRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // The piece whose label is showing (tap to show, tap again to hide).
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const partLabels = useMemo(
    () => ({ selected: selectedPart, setSelected: setSelectedPart, centerOn: (p: Vector3) => rigApi.current?.centerOn(p) }),
    [selectedPart],
  );

  // Replays the step's joining close-up
  const [replay, setReplay] = useState(0);

  const handleStartBuild = useCallback(() => {
    setSelectedPart(null);
    setMode("step");
    setStepIndex(0);
  }, []);

  const handleNext = useCallback(() => {
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  }, [steps.length]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  const handleReset = useCallback(() => {
    setSelectedPart(null);
    setMode("exploded");
    setStepIndex(0);
  }, []);

  // A label from one step shouldn't linger into the next.
  useEffect(() => setSelectedPart(null), [stepIndex]);

  // Square-check tape measures (Pro Tip on steps that check for square).
  // Turning them on folds the step card away first, so the 3D is in view
  // when the tapes start pulling. They stay until the Pro Tip is tapped
  // again, or the step changes.
  const [squareTapes, setSquareTapes] = useState({ on: false, runKey: 0 });
  const [tapesLanded, setTapesLanded] = useState(0);
  const tapeProps = useMemo(() => ({ ...squareTapes, onLanded: setTapesLanded }), [squareTapes]);
  const guideMeasure = useMeasure();
  useEffect(() => setSquareTapes((t) => (t.on ? { ...t, on: false } : t)), [stepIndex, mode]);
  const toggleSquareTapes = useCallback(() => {
    if (squareTapes.on) {
      setSquareTapes({ ...squareTapes, on: false });
      return;
    }
    setDetailsOpen(false);
    setSelectedPart(null);
    setTapesLanded(0);
    setSquareTapes({ on: true, runKey: squareTapes.runKey + 1 });
  }, [squareTapes]);

  // Phones: the badges cover the top, the step card the bottom. Wider
  // screens: the card sits on the left. Close-ups frame what's left.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const r = root.getBoundingClientRect();
      const card = cardRef.current?.getBoundingClientRect();
      const badge = badgeRef.current?.getBoundingClientRect();
      if (window.matchMedia("(min-width: 640px)").matches) {
        insets.current = { top: 0, bottom: 0, left: card ? card.right - r.left + 16 : 0 };
      } else {
        insets.current = {
          top: badge ? badge.bottom - r.top + 8 : 0,
          bottom: card ? r.bottom - card.top + 8 : 0,
          left: 0,
        };
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    if (cardRef.current) ro.observe(cardRef.current);
    if (badgeRef.current) ro.observe(badgeRef.current);
    return () => ro.disconnect();
  }, [mode, stepIndex, detailsOpen]);

  // Where the camera goes: the square check zooms out over the whole back
  // face (tapes and their readings in view); a joining step zooms into its
  // close-up; any other step glides to its preset view.
  const tapesShowing = mode === "step" && !!currentStep?.squareCheck && squareTapes.on;
  const shot = useMemo<Shot | null>(() => {
    if (mode !== "step" || !currentStep) return null;
    const laid = !!currentStep.laid;
    if (tapesShowing) {
      return boxShot(
        scene,
        laid,
        [0, scene.lift, scene.depth],
        [scene.totalW, scene.lift + scene.frameH, scene.depth + 2],
        [0.25, -0.45, 1],
        `square-${currentStep.id}-${squareTapes.runKey}`,
        1.08,
        1.2,
      );
    }
    const f = currentStep.focus;
    return f ? boxShot(scene, laid, f.box.min, f.box.max, f.view, `focus-${currentStep.id}-${replay}`, 1.1, 1.6) : null;
  }, [mode, currentStep, scene, tapesShowing, squareTapes.runKey, replay]);
  const viewKey = `${mode}:${stepIndex}:${replay}:${tapesShowing ? squareTapes.runKey : "-"}`;

  const quality = useStudioQuality();
  const stageExtent = Math.max(scene.totalW, scene.overallH, scene.depth) * S;

  return (
    <div ref={rootRef} className="relative h-full w-full bg-slate-950">
      {/* ── Full-screen 3D Viewport ─────────────────────────────────── */}
      <PartLabelContext.Provider value={partLabels}>
      <Canvas
        shadows
        flat
        dpr={studioDpr(quality)}
        camera={{ fov: 40 }}
        gl={{ antialias: false, alpha: false }}
        style={{ touchAction: "none", position: "absolute", inset: 0 }}
        onPointerMissed={() => setSelectedPart(null)}
      >
        {/* Studio look: soft light, AO, gray seamless floor (tone mapping is a post effect) */}
        <StudioStage extent={stageExtent} quality={quality} />

        <GuideCameraRig
          scene={scene}
          cameraHint={mode === "step" ? currentStep?.cameraHint : "overview"}
          viewKey={viewKey}
          shot={shot}
          insets={insets}
          api={rigApi}
        />

        <ExplodedAssembly
          scene={scene}
          mode={mode}
          stepIndex={stepIndex}
          squareTapes={tapeProps}
          floor
          replayKey={replay}
        />
      </Canvas>
      </PartLabelContext.Provider>

      {/* ── HTML Overlay Layer (above Canvas) ──────────────────────── */}
      <div className="pointer-events-none absolute inset-0 z-10">
        {/* Close button — top right (always visible) */}
        {onClose && (
          <button
            onClick={onClose}
            className="pointer-events-auto absolute right-4 top-4 rounded-full bg-slate-900/80 p-2.5 text-white shadow-lg backdrop-blur transition-colors hover:bg-slate-800"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        )}

        {/* Exploded mode — top-left label + bottom-center Start button */}
        {mode === "exploded" && (
          <>
            <div className="pointer-events-none absolute left-4 top-4 max-w-[calc(100%-5.5rem)]">
              <div className="rounded-xl bg-slate-900/90 px-5 py-3 shadow-xl backdrop-blur">
                <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-400">
                  Exploded View
                </p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  {label ?? (toteType === "MINI" ? `${cols}×${rows} Mini Tote Rack` : `${cols}×${rows} ${toteType} Storage Unit`)}
                </p>
                <p className="text-xs text-stone-400">
                  Tap any piece for dimensions
                  {hasWheels ? " — with casters" : ""}
                  {hasTop ? " — with top" : ""}
                </p>
                <p className="mt-1.5 text-[10px] text-stone-500">{GUIDE_COPYRIGHT}</p>
              </div>
              {hud && <div className="pointer-events-auto mt-2">{hud}</div>}
            </div>

            <div className="absolute inset-x-0 bottom-8 flex justify-center">
              <button
                onClick={handleStartBuild}
                className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-yellow-400 px-10 py-4 text-lg font-extrabold uppercase tracking-wider text-gray-950 shadow-2xl shadow-yellow-400/30 transition-all hover:-translate-y-1 hover:bg-yellow-300 hover:shadow-yellow-400/50"
              >
                <Play className="h-6 w-6" />
                Start Build Guide
              </button>
            </div>
          </>
        )}

        {/* Step mode — floating step card (bottom-left) + config badge (top-left) */}
        {mode === "step" && currentStep && (
          <>
            {/* Config badge — top left */}
            <div ref={badgeRef} className="pointer-events-none absolute left-4 top-4 max-w-[calc(100%-5.5rem)]">
              <div className="rounded-lg bg-slate-900/80 px-3 py-1.5 shadow-lg backdrop-blur">
                <p className="text-[10px] font-bold text-stone-400">
                  {label ? `${label} · ` : ""}
                  {cols}×{rows} {toteType === "MINI" ? "Mini" : toteType}
                  {hasWheels ? " + Wheels" : ""}
                  {hasTop ? " + Top" : ""}
                </p>
                <p className="text-[9px] text-stone-500">{GUIDE_COPYRIGHT}</p>
              </div>
              {hud && <div className="pointer-events-auto mt-2">{hud}</div>}
            </div>

            {/* Floating Step Card — bottom left on desktop, bottom full-width on mobile */}
            <div
              ref={cardRef}
              className={`pointer-events-auto absolute bottom-4 left-4 right-4 flex flex-col sm:right-auto sm:w-[400px] ${
                // Leave the top-left badge + hud panel uncovered on short screens
                hud ? "max-h-[min(70vh,calc(100dvh-15rem))]" : "max-h-[70vh]"
              }`}
            >
              {/* Square check: once both tapes land, what "square" means — just
                  above the card, clear of the badges and toolbar up top */}
              {currentStep.squareCheck && squareTapes.on && tapesLanded >= 2 && (
                <div className="pointer-events-none mb-2 flex shrink-0 justify-center">
                  <p className="rounded-xl border border-yellow-400/35 bg-slate-900/90 px-3 py-1.5 text-center text-xs font-bold text-stone-100 shadow-lg backdrop-blur">
                    <span className="text-emerald-400">✓</span> {guideMeasure('Diagonals match within ±1/8" = square')}
                  </p>
                </div>
              )}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl backdrop-blur-sm">
                <StepCard
                  step={currentStep}
                  stepIndex={stepIndex}
                  totalSteps={steps.length}
                  onNext={handleNext}
                  onPrev={handlePrev}
                  onReset={handleReset}
                  expanded={detailsOpen}
                  onToggleExpanded={() => setDetailsOpen((v) => !v)}
                  squareTapesOn={squareTapes.on}
                  onToggleSquareTapes={toggleSquareTapes}
                  onReplay={() => {
                    setSelectedPart(null);
                    setReplay((r) => r + 1);
                  }}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP SNAPSHOTS — renders every guide step offscreen, one still per step
//
// Feeds the printable PDF the same scenes, camera angles and ghosting as
// the interactive guide. Each step gets a fresh Canvas so the camera rig
// places itself instantly, and SnapContext makes the parts land on their
// targets on the first frame.
// ═══════════════════════════════════════════════════════════════════════════

export interface AssemblyStepSnapshot {
  stepId: string;
  imageDataUrl: string;
}

const SNAPSHOT_SETTLE_FRAMES = 12;

function FrameCapture({ onCapture }: { onCapture: (dataUrl: string) => void }) {
  const { gl, scene, camera } = useThree();
  const frames = useRef(0);
  const done = useRef(false);

  useFrame(() => {
    if (done.current) return;
    frames.current += 1;
    if (frames.current < SNAPSHOT_SETTLE_FRAMES) return;
    done.current = true;
    gl.render(scene, camera);
    onCapture(gl.domElement.toDataURL("image/jpeg", 0.9));
  });

  return null;
}

export function AssemblyStepSnapshots({
  scene,
  width = 1400,
  height = 1050,
  onProgress,
  onComplete,
}: {
  /** The module's guide, built on the server (lib/server/guide-scene.ts) */
  scene: GuideScene;
  width?: number;
  height?: number;
  onProgress?: (done: number, total: number) => void;
  onComplete: (snapshots: AssemblyStepSnapshot[]) => void;
}) {
  const steps = scene.steps;
  const [index, setIndex] = useState(0);
  const results = useRef<AssemblyStepSnapshot[]>([]);

  const handleCapture = useCallback(
    (dataUrl: string) => {
      const step = steps[index];
      results.current.push({ stepId: step.id, imageDataUrl: dataUrl });
      onProgress?.(results.current.length, steps.length);
      if (index + 1 < steps.length) {
        setIndex(index + 1);
      } else {
        onComplete(results.current);
      }
    },
    [index, steps, onProgress, onComplete],
  );

  const step = steps[index];
  if (!step || results.current.length >= steps.length) return null;

  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        left: -10000,
        top: 0,
        width,
        height,
        pointerEvents: "none",
      }}
    >
      <SnapContext.Provider value>
        <Canvas
          key={step.id}
          shadows
          dpr={1}
          camera={{ fov: 40 }}
          gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
          style={{ width, height }}
        >
          <color attach="background" args={["#ffffff"]} />
          <ambientLight intensity={0.85} />
          <directionalLight
            position={[12, 18, 12]}
            intensity={1.0}
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-4}
            shadow-camera-right={4}
            shadow-camera-top={4}
            shadow-camera-bottom={-4}
            shadow-bias={-0.0002}
          />
          <directionalLight position={[-10, 12, -8]} intensity={0.5} />
          <directionalLight position={[0, 6, -12]} intensity={0.3} />
          <hemisphereLight args={["#ffffff", "#f5ead6", 0.5]} />
          {/* No ContactShadows: its plane captures as a solid gray wedge. */}
          <GuideCameraRig scene={scene} cameraHint={step.cameraHint} distanceScale={0.62} />
          <ExplodedAssembly
            scene={scene}
            mode="step"
            stepIndex={index}
            // Square-check steps print with the tapes laid across the diagonals
            squareTapes={{ on: true, runKey: 0 }}
          />
          <FrameCapture onCapture={handleCapture} />
        </Canvas>
      </SnapContext.Provider>
    </div>
  );
}
