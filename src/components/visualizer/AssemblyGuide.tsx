"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import { CanvasTexture, Group, Material, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import IndustrialCaster, { CASTER_HEIGHT } from "./IndustrialCaster";
import { createPlywoodMaterial, createPlywoodTopMaterial, createStudioPineMaterials } from "./woodTextures";
import { lumberGeometry, lumberVariant } from "./lumberGeometry";
import { StudioFloor, StudioStage, studioDpr, useStudioQuality } from "./StudioStage";
import ConstructionScrew from "./ConstructionScrew";
import type { GuideScene, GuideStep, PartGroup, PartVisibility, ScenePart } from "@/lib/guide-scene";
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

const PartLabelContext = createContext<{ selected: string | null; setSelected: (id: string | null) => void } | null>(null);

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
      }}
    >
      {children}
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
}

const ZERO: [number, number, number] = [0, 0, 0];
const LAID_DOWN: [number, number, number] = [-Math.PI / 2, 0, 0];
const UPRIGHT: [number, number, number] = [0, 0, 0];

/** Bevel radius for a board kind (lumberGeometry) */
const RADIUS: Record<ScenePart["kind"], number> = { pine: 0.12, plywood: 0.03, plytop: 0.06, caster: 0 };

function boardMaterial(kind: ScenePart["kind"], ghost: boolean): Material[] {
  if (kind === "plywood") return ghost ? PLYWOOD_GHOST : PLYWOOD_MAT;
  if (kind === "plytop") return ghost ? PLYTOP_GHOST : PLYTOP_MAT;
  return ghost ? PINE_GHOST : PINE_MAT;
}

/** One board, caster or brace of the scene, as the server laid it out. */
function ScenePiece({ part, vis }: { part: ScenePart; vis: PartVisibility }) {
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
      </HoverablePart>
    );
  }
  const size = part.size ?? [1, 1, 1];
  const geo = lumberGeometry(size, lumberVariant(part.pos), RADIUS[part.kind]);
  const mat = boardMaterial(part.kind, vis === "ghosted");
  const solid = vis === "visible";
  if (part.rz != null) {
    // Braces: rotated in the plane of the back face, screws in their own frame
    return (
      <group position={part.pos} rotation={[0, 0, part.rz]}>
        <mesh geometry={geo} material={mat} castShadow={solid} receiveShadow={solid} />
        {solid &&
          part.screws?.map((s, k) => (
            <ConstructionScrew key={k} position={s.pos} rotation={s.rot} length={s.len} label={s.label} visible />
          ))}
      </group>
    );
  }
  if (part.label && solid) {
    return (
      <HoverablePart label={part.label} position={part.pos}>
        <mesh geometry={geo} material={mat} castShadow receiveShadow />
      </HoverablePart>
    );
  }
  return <mesh position={part.pos} geometry={geo} material={mat} castShadow={solid} receiveShadow={solid} />;
}

function ExplodedAssembly({ scene, mode, stepIndex, squareTapes, floor = false }: ExplodedAssemblyProps) {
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

  return (
    <group scale={[S, S, S]}>
      {floor && <StudioFloor getY={getFloorY} size={4000} />}
      <AnimatedRotation targetRot={assemblyRotation}>
        <group position={[-cx, -cy, -cz]}>
          {scene.parts.map((part, i) => {
            const pv = vis(part.group);
            if (pv === "hidden") return null;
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

          {scene.screwSets.map((set, k) =>
            vis(set.group) === "visible" && (!set.when || set.when.includes(stepKey))
              ? set.screws.map((s, i) => (
                  <ConstructionScrew
                    key={`${k}-${i}`}
                    position={s.pos}
                    rotation={s.rot}
                    length={s.len}
                    label={s.label}
                    visible
                  />
                ))
              : null,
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
// CAMERA RIG — adapts to step camera hints with smooth transitions
// ═══════════════════════════════════════════════════════════════════════════

function GuideCameraRig({
  scene,
  cameraHint,
  distanceScale = 1,
}: {
  scene: GuideScene;
  cameraHint?: string;
  /** < 1 frames the unit tighter (print renders have no zoom control) */
  distanceScale?: number;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<any>(null);
  const targetPos = useRef(new Vector3());
  const isFirstRender = useRef(true);
  const isAnimating = useRef(false);

  const sw = scene.totalW * S;
  const sh = scene.overallH * S;
  // Framed for a 30"-deep unit whatever its depth, so every module sits the same
  const sd = 30 * S;
  const maxDim = Math.max(sw, sh, sd);
  const dist = maxDim * 2.8 * distanceScale;

  useEffect(() => {
    let px: number, py: number, pz: number;
    switch (cameraHint) {
      case "side":
      case "close-side":
        px = dist * 1.4;
        py = dist * 0.5;
        pz = dist * 0.3;
        break;
      case "front":
        px = dist * 0.2;
        py = dist * 0.5;
        pz = dist * 1.4;
        break;
      case "bottom":
        px = dist * 0.8;
        py = -dist * 0.3;
        pz = dist * 1.0;
        break;
      case "top-down":
        px = dist * 0.1;
        py = dist * 1.2;
        pz = dist * 0.3;
        break;
      case "laid-front":
        // Elevated 3/4 view looking down at unit laid on its front
        px = dist * 0.8;
        py = dist * 1.2;
        pz = dist * 0.6;
        break;
      case "laid-bottom":
        // Angled view showing bottom plate area of laid-down unit
        px = dist * 0.6;
        py = dist * 1.0;
        pz = dist * 0.9;
        break;
      default:
        px = dist * 0.9;
        py = dist * 0.65;
        pz = dist * 1.1;
    }

    targetPos.current.set(px, py, pz);

    // Instant position on first render, smooth after
    if (isFirstRender.current) {
      camera.position.set(px, py, pz);
      camera.lookAt(0, 0, 0);
      isFirstRender.current = false;
    } else {
      // Start animating toward new target on step change
      isAnimating.current = true;
    }

    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [camera, dist, cameraHint]);

  // Smooth camera transitions between steps — stops once close enough
  // so OrbitControls has full authority for user zoom/pan/rotate
  // The moment the user touches the view, the glide stops and the camera is
  // theirs (otherwise it drags them back to the step's angle).
  useFrame((_, delta) => {
    if (!isAnimating.current) return;
    // Frame-rate independent ease: about 0.6s to arrive on any screen
    camera.position.lerp(targetPos.current, 1 - Math.exp(-Math.min(delta, 0.1) * 7));
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
    // Close enough: land exactly and hand over
    if (camera.position.distanceTo(targetPos.current) < dist * 0.01) {
      camera.position.copy(targetPos.current);
      controlsRef.current?.update();
      isAnimating.current = false;
    }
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
      target={[0, 0, 0]}
      enableDamping
      dampingFactor={0.08}
      onStart={() => {
        isAnimating.current = false;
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
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            className="ml-auto flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-stone-300 transition hover:border-yellow-400/50 hover:text-yellow-300"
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

  // The piece whose label is showing (tap to show, tap again to hide).
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const partLabels = useMemo(() => ({ selected: selectedPart, setSelected: setSelectedPart }), [selectedPart]);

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

  const quality = useStudioQuality();
  const stageExtent = Math.max(scene.totalW, scene.overallH, scene.depth) * S;

  return (
    <div className="relative h-full w-full bg-slate-950">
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

        <GuideCameraRig scene={scene} cameraHint={mode === "step" ? currentStep?.cameraHint : "overview"} />

        <ExplodedAssembly scene={scene} mode={mode} stepIndex={stepIndex} squareTapes={tapeProps} floor />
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
            {/* Square check: once both tapes land, what "square" means */}
            {currentStep.squareCheck && squareTapes.on && tapesLanded >= 2 && (
              <div className="pointer-events-none absolute inset-x-4 top-16 flex justify-center sm:top-4">
                <p className="rounded-xl border border-yellow-400/35 bg-slate-900/90 px-3 py-1.5 text-center text-xs font-bold text-stone-100 shadow-lg backdrop-blur">
                  <span className="text-emerald-400">✓</span> {guideMeasure('Diagonals match within ±1/8" = square')}
                </p>
              </div>
            )}
            {/* Config badge — top left */}
            <div className="pointer-events-none absolute left-4 top-4 max-w-[calc(100%-5.5rem)]">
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
              className={`pointer-events-auto absolute bottom-4 left-4 right-4 flex flex-col sm:right-auto sm:w-[400px] ${
                // Leave the top-left badge + hud panel uncovered on short screens
                hud ? "max-h-[min(70vh,calc(100dvh-15rem))]" : "max-h-[70vh]"
              }`}
            >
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
