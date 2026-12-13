"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — 3D view
//
// Draws the frame the engine produced, member for member, and the finished
// skin over it:
//   Finished   siding, roof, trim, doors and windows, opaque
//   X-ray      the skin faint, the frame showing through
//   Framing    the frame alone
//   Inside     the finished building from within: standing inside the
//              front wall at eye height (render/inside.ts), drag to look
//              around; studs and rafters show, as in a shell
//
// The frame is one InstancedMesh per distinct member shape (instances.ts)
// and one merged set of outlines: a 12×20 shed is a few dozen draw calls
// whatever its member count. The skin is one mesh per finish material.
// Frames render on demand (only while the view moves or the design
// changes), which keeps a phone cool.
//
// In X-ray and Framing, tap a member to select it (its label, stock and cut
// length show in the designer). Drag to orbit, right-drag or two fingers to
// pan, wheel or pinch to zoom.
//
// Same lighting, lumber materials and 1/48 scale as the Custom Builder.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {
  BufferGeometry,
  Color,
  EdgesGeometry,
  Euler,
  CanvasTexture,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
  Float32BufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  MathUtils,
  Matrix4,
  Plane,
  Ray,
  Vector2,
  Quaternion,
  Vector3,
  type DirectionalLight,
  type Group,
  type PerspectiveCamera,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { PIECE_EDGE_COLOR, TextureGuard } from "@/components/builder/PieceBody";
import { finishMaterials, lumberMaterials, memberGeometry, slabGeometries } from "@/components/structures/meshes";
import type { RunInfo, RunPanel } from "@/lib/structures/framing";
import type { Member } from "@/lib/structures/members";
import { groupMembers, type MemberGroup } from "@/lib/structures/render/instances";
import type { Slab, SurfaceMaterial } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { insideCamera } from "@/lib/structures/render/inside";
import { PICK_MARGIN, PICK_MARGIN_TOUCH, pickFromHits, type PickedItem, type TapHit } from "@/lib/structures/render/plan";
import { bearingDirection, critterSkirt, gravelPad } from "@/lib/structures/site";
import { GRAVEL_PAD } from "@/lib/structures/rules/site";
import { meshOf, type Mesh } from "@/lib/structures/rules/coop";

/** Inches → scene units */
const S = 1 / 48;
const FOV = 40;
/** Wider inside, as a person standing in the room sees it */
const INSIDE_FOV = 72;
/** Inside, the camera turns about a point this close in front of it (scene units) */
const LOOK_RADIUS = 0.01;
const SELECT_COLOR = new Color("#60a5fa");
/** The build guide: the pieces this step adds */
const FRESH_COLOR = new Color("#ffc93c");
/** How long the camera takes to glide to a new step, ms */
const GLIDE_MS = 650;
const WHITE = new Color("#ffffff");
/** Pointer travel (px) under which a press counts as a tap, not an orbit */
const TAP_PX = 5;

export type StructureView = "finished" | "xray" | "framing" | "inside";

export interface StructureViewportProps {
  spec: StructureSpec;
  members: Member[];
  slabs: Slab[];
  /** A coop's run: its cloth, apron and roof (its frame is in `members`) */
  run?: RunInfo | null;
  view: StructureView;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Finished view: a tap on a wall, a door, window or vent in it, or the run (null: nothing takes taps) */
  onPick?: ((item: PickedItem) => void) | null;
  /** Finished view: the picked door, window or vent, which a drag slides along its wall */
  dragOpening?: string | null;
  /** A drag's new center from the wall's left end, inches (null: the drag ended) */
  onDragOpening?: (id: string, offset: number | null) => void;
  /** Top of the subfloor, inches: the Inside view stands on it */
  floorTop: number;
  /** Bump to frame the whole structure */
  frameRequest: number;
  /** When this changes (a new size or roof), the camera reframes, keeping its direction */
  fitKey: string;
  /** Keep the drawn frame so the canvas can be saved as a picture (the design PDF) */
  capture?: boolean;
  /** Filled with a function that draws the current view and returns it as a canvas (the camera button) */
  snapshot?: MutableRefObject<(() => HTMLCanvasElement) | null>;
  /** Build guide: these members drawn yellow (the step's new pieces) */
  fresh?: ReadonlySet<string>;
  /** Build guide: these members drawn blue (a part tapped in the list) */
  marked?: ReadonlySet<string>;
  /** Members take taps in the finished view too (the build guide) */
  pickFrame?: boolean;
  /**
   * Build guide: some members move as a group: they drop into place when
   * `key` changes, and/or turn about a hinge (a wall framed flat on the
   * deck, then stood up). Angles in radians, 0 = where the frame puts them.
   */
  motion?: GuideMotion | null;
  /** Look from this way when framing (unit vector, +z the front), gliding there; otherwise the current direction */
  direction?: [number, number, number];
  /** Renderer stats for the perf check: draw calls and triangles of the last frame */
  onStats?: (stats: { calls: number; triangles: number; groups: number; members: number }) => void;
}

export interface GuideMotion {
  /** A new key restarts the drop and snaps the hinge to its angle */
  key: string;
  ids: ReadonlySet<string>;
  /** Drop in from this far above, inches */
  drop?: number;
  hinge?: { pivot: [number, number, number]; axis: [number, number, number]; angle: number };
}

// ── Members ──────────────────────────────────────────────────────────────

const euler = new Euler();
const quat = new Quaternion();
const one = new Vector3(1, 1, 1);
const tmpPos = new Vector3();

function instanceMatrix(position: [number, number, number], rotation: [number, number, number], out: Matrix4): Matrix4 {
  euler.set(MathUtils.degToRad(rotation[0]), MathUtils.degToRad(rotation[1]), MathUtils.degToRad(rotation[2]), "XYZ");
  quat.setFromEuler(euler);
  return out.compose(tmpPos.set(...position), quat, one);
}

interface ShapeCache {
  geometry: BufferGeometry;
  /** Outline segments in the shape's own coordinates */
  edges: Float32Array;
}

function GroupMesh({
  group,
  geometry,
  selectedId,
  fresh,
  marked,
  pickable,
  onSelect,
}: {
  group: MemberGroup;
  geometry: BufferGeometry;
  selectedId: string | null;
  fresh?: ReadonlySet<string>;
  marked?: ReadonlySet<string>;
  pickable: boolean;
  onSelect: (id: string | null) => void;
}) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const material = lumberMaterials()[group.look];
  const count = group.instances.length;

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    group.instances.forEach((inst, i) => {
      mesh.setMatrixAt(i, instanceMatrix(inst.position, inst.rotation, m));
      mesh.setColorAt(i, inst.id === selectedId || marked?.has(inst.id) ? SELECT_COLOR : fresh?.has(inst.id) ? FRESH_COLOR : WHITE);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [group, selectedId, fresh, marked, invalidate]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!pickable || e.delta > TAP_PX || e.instanceId === undefined) return;
    e.stopPropagation();
    onSelect(group.instances[e.instanceId]?.id ?? null);
  };

  return (
    <instancedMesh
      // Count is fixed at creation: remount when it changes
      key={count}
      ref={ref}
      args={[geometry, material, count]}
      castShadow
      receiveShadow
      onClick={onClick}
      // The finished view's tap reads which piece it went through (pickFromHits)
      userData={{ tap: "member", ids: group.instances.map((i) => i.id) }}
    />
  );
}

function Frame({
  members,
  selectedId,
  fresh,
  marked,
  pickable,
  onSelect,
}: {
  members: Member[];
  selectedId: string | null;
  fresh?: ReadonlySet<string>;
  marked?: ReadonlySet<string>;
  pickable: boolean;
  onSelect: (id: string | null) => void;
}) {
  const groups = useMemo(() => groupMembers(members), [members]);
  // Shapes outlive a design change: a new size keeps most of them
  const cache = useRef(new Map<string, ShapeCache>());

  const shapes = useMemo(() => {
    const out = new Map<string, ShapeCache>();
    for (const g of groups) {
      let c = cache.current.get(g.key);
      if (!c) {
        const geometry = memberGeometry(g.shape);
        const edges = new EdgesGeometry(geometry, 15);
        c = { geometry, edges: edges.getAttribute("position").array as Float32Array };
        edges.dispose();
      }
      out.set(g.key, c);
    }
    return out;
  }, [groups]);

  // Free the shapes no member uses any more
  useEffect(() => {
    for (const [key, c] of cache.current) if (!shapes.has(key)) c.geometry.dispose();
    cache.current = shapes;
  }, [shapes]);

  // Every member's outline in one line set: one draw call
  const outline = useMemo(() => {
    let total = 0;
    for (const g of groups) total += shapes.get(g.key)!.edges.length * g.instances.length;
    const out = new Float32Array(total);
    const m = new Matrix4();
    const v = new Vector3();
    let k = 0;
    for (const g of groups) {
      const local = shapes.get(g.key)!.edges;
      for (const inst of g.instances) {
        instanceMatrix(inst.position, inst.rotation, m);
        for (let i = 0; i < local.length; i += 3) {
          v.set(local[i], local[i + 1], local[i + 2]).applyMatrix4(m);
          out[k++] = v.x;
          out[k++] = v.y;
          out[k++] = v.z;
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(out, 3));
    return geometry;
  }, [groups, shapes]);
  useEffect(() => () => outline.dispose(), [outline]);
  const lineMaterial = useMemo(() => new LineBasicMaterial({ color: PIECE_EDGE_COLOR, transparent: true, opacity: 0.7 }), []);

  return (
    <>
      {groups.map((g) => (
        <GroupMesh key={g.key} group={g} geometry={shapes.get(g.key)!.geometry} selectedId={selectedId} fresh={fresh} marked={marked} pickable={pickable} onSelect={onSelect} />
      ))}
      <lineSegments geometry={outline} material={lineMaterial} raycast={() => null} />
    </>
  );
}

/** Members that move together: a drop into place, a turn about a hinge (eased) */
function Moving({ motion, children }: { motion: GuideMotion; children: React.ReactNode }) {
  const ref = useRef<import("three").Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const state = useRef({ key: "", start: 0, angle: 0 });
  const tmp = useMemo(() => ({ m: new Matrix4(), r: new Matrix4(), t: new Matrix4(), axis: new Vector3() }), []);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const st = state.current;
    const target = motion.hinge?.angle ?? 0;
    if (st.key !== motion.key) {
      st.key = motion.key;
      st.start = performance.now();
      st.angle = target;
    }
    const t = Math.min(1, (performance.now() - st.start) / 600);
    const ease = 1 - Math.pow(1 - t, 3);
    const y = (motion.drop ?? 0) * (1 - ease);
    // Ease the hinge toward its angle
    const diff = target - st.angle;
    st.angle = Math.abs(diff) < 0.002 ? target : st.angle + diff * 0.14;
    const { m, r, t: tr, axis } = tmp;
    m.makeTranslation(0, y, 0);
    if (motion.hinge && st.angle !== 0) {
      const [px, py, pz] = motion.hinge.pivot;
      r.makeRotationAxis(axis.set(...motion.hinge.axis).normalize(), st.angle);
      m.multiply(tr.makeTranslation(px, py, pz)).multiply(r).multiply(tr.makeTranslation(-px, -py, -pz));
    }
    g.matrix.copy(m);
    g.matrixWorldNeedsUpdate = true;
    if (t < 1 || st.angle !== target) invalidate();
  });
  return (
    <group ref={ref} matrixAutoUpdate={false}>
      {children}
    </group>
  );
}

// ── Skin ─────────────────────────────────────────────────────────────────

const DRAW_ORDER: SurfaceMaterial[] = ["subfloor", "sheathing", "roof", "siding", "trim", "corner", "door", "window", "glass", "mesh"];
/** Draw order of a material key ("siding:front" draws with siding) */
const drawRank = (key: string) => DRAW_ORDER.indexOf(key.split(":")[0] as SurfaceMaterial);

function Skin({ spec, slabs, view }: { spec: StructureSpec; slabs: Slab[]; view: StructureView }) {
  const geometries = useMemo(() => slabGeometries(slabs), [slabs]);
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);

  const invalidate = useThree((s) => s.invalidate);
  const finish = useMemo(
    () => finishMaterials(spec),
    // Rebuild only when a finish changes, not on every edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec.walls.siding, spec.roof.covering, JSON.stringify(spec.finishes)],
  );
  useEffect(() => () => finish.dispose(), [finish]);

  // X-ray: everything faint and see-through; glass stays glass
  useEffect(() => {
    const xray = view === "xray";
    for (const [name, m] of Object.entries(finish.materials)) {
      if (name === "glass" || name === "mesh") continue;
      m.transparent = xray;
      m.opacity = xray ? 0.16 : 1;
      m.depthWrite = !xray;
      m.needsUpdate = true;
    }
    invalidate();
  }, [finish, view, invalidate]);

  if (view === "framing") return null;
  return (
    <>
      {[...geometries.keys()].sort((a, b) => drawRank(a) - drawRank(b)).map((m) => (
        <mesh
          key={m}
          geometry={geometries.get(m)}
          // Inside, a wall shows the back of its panels: bare plywood, not the paint
          material={view === "inside" && m.startsWith("siding") ? finish.materials.sheathing : (finish.materials[m] ?? finish.materials[m.split(":")[0]])}
          castShadow={view === "finished" || view === "inside"}
          receiveShadow
          // Outside, the finished skin takes the tap; otherwise members do
          raycast={view === "finished" ? undefined : () => null}
          renderOrder={view === "xray" ? 2 : 0}
          userData={{ tap: "skin", material: m.split(":")[0] }}
        />
      ))}
    </>
  );
}

// ── Camera, light ───────────────────────────────────────────────────────

const VIEW_DIRECTION = new Vector3(0.78, 0.5, 1).normalize();

// ── The run's cloth, apron and roof ─────────────────────────────────────

/** Hardware cloth: a square grid; chicken wire: hexagons. Drawn coarser than life so it reads at a distance */
function clothTexture(mesh: Mesh): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(55,62,72,0.9)";
  g.lineWidth = mesh === "chicken-wire" ? 2 : 3;
  if (mesh === "chicken-wire") {
    // One tile of a hexagon net: a hexagon and the half-hexagons around it
    const r = 16;
    const h = (r * Math.sqrt(3)) / 2;
    for (const [cx, cy] of [
      [32, 32],
      [32 - 1.5 * r, 32 - h],
      [32 + 1.5 * r, 32 - h],
      [32 - 1.5 * r, 32 + h],
      [32 + 1.5 * r, 32 + h],
    ]) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (Math.PI / 3) * i;
        const x = cx + r * Math.cos(a);
        const y = cy + r * Math.sin(a);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  } else g.strokeRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A flat convex polygon as a triangle fan, its UVs in inches over `cell` */
function panelGeometry(p: RunPanel, cell: number): BufferGeometry {
  const [a, b, c] = p.points.map((q) => new Vector3(...q));
  const u = b.clone().sub(a).normalize();
  const n = c.clone().sub(a).cross(u).normalize();
  const v = n.clone().cross(u).normalize();
  const pos: number[] = [];
  const uv: number[] = [];
  const put = (q: Vector3) => {
    pos.push(q.x, q.y, q.z);
    const d = q.clone().sub(a);
    uv.push(d.dot(u) / cell, d.dot(v) / cell);
  };
  const pts = p.points.map((q) => new Vector3(...q));
  for (let i = 1; i + 1 < pts.length; i++) [pts[0], pts[i], pts[i + 1]].forEach(put);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function RunSkin({ run, mesh, view }: { run: RunInfo; mesh: Mesh; view: StructureView }) {
  // Finished view: the run's cloth and roof take taps (pickFromHits)
  const pickable = view === "finished";
  const texture = useMemo(() => (typeof document === "undefined" ? null : clothTexture(mesh)), [mesh]);
  // The apron is always 1/2" cloth; the rest follows the mesh chosen (1/4" drawn finer, chicken wire coarser)
  const cell = mesh === "1/4-hardware-cloth" ? 1.2 : mesh === "chicken-wire" ? 3 : 2;
  const geos = useMemo(() => run.panels.map((p) => ({ kind: p.kind, geo: panelGeometry(p, p.kind === "cloth" ? cell : 4) })), [run, cell]);
  useEffect(() => () => geos.forEach((g) => g.geo.dispose()), [geos]);
  useEffect(() => () => texture?.dispose(), [texture]);
  // The frame view shows wood only (and a tractor's wheels); cloth is a light film in x-ray
  const wheels = run.tractor && <TractorWheels wheels={run.tractor.wheels} />;
  if (view === "framing") return wheels || null;
  return (
    <group>
      {wheels}
      {geos.map(({ kind, geo }, i) =>
        kind === "roof" ? (
          <mesh key={i} geometry={geo} castShadow receiveShadow raycast={pickable ? undefined : noRaycast} userData={{ tap: "run" }}>
            <meshStandardMaterial color="#8b9299" metalness={0.4} roughness={0.5} side={DoubleSide} transparent={view === "xray"} opacity={view === "xray" ? 0.2 : 1} />
          </mesh>
        ) : kind === "clear" ? (
          <mesh key={i} geometry={geo} raycast={pickable ? undefined : noRaycast} renderOrder={3} userData={{ tap: "run" }}>
            <meshStandardMaterial color="#dbeafe" roughness={0.15} metalness={0} side={DoubleSide} transparent opacity={view === "xray" ? 0.15 : 0.35} depthWrite={false} />
          </mesh>
        ) : (
          <mesh key={i} geometry={geo} raycast={pickable ? undefined : noRaycast} renderOrder={3} userData={{ tap: "run" }}>
            <meshStandardMaterial
              map={texture}
              color={kind === "apron" ? "#4b5563" : "#9aa3ad"}
              transparent
              opacity={view === "xray" ? 0.25 : kind === "apron" ? 0.55 : 0.9}
              alphaTest={0.05}
              depthWrite={false}
              side={DoubleSide}
            />
          </mesh>
        ),
      )}
    </group>
  );
}

/** A tractor's wheels: a dark tire with a light hub, turned to its axle */
function TractorWheels({ wheels }: { wheels: NonNullable<RunInfo["tractor"]>["wheels"] }) {
  return (
    <group>
      {wheels.map((w, i) => {
        const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...w.axis).normalize());
        return (
          <group key={i} position={w.center} quaternion={q}>
            <mesh castShadow raycast={noRaycast}>
              <cylinderGeometry args={[w.radius, w.radius, w.width, 28]} />
              <meshStandardMaterial color="#26262a" roughness={0.9} />
            </mesh>
            <mesh raycast={noRaycast}>
              <cylinderGeometry args={[w.radius * 0.45, w.radius * 0.45, w.width + 0.4, 20]} />
              <meshStandardMaterial color="#c9ccd1" metalness={0.5} roughness={0.4} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// ── The site: gravel pad, critter skirt, compass ────────────────────────

const noRaycast = () => null;

/** A compass letter in a disc, painted on the ground so the building hides it */
function letterTexture(letter: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = letter === "N" ? "#ffc42e" : "rgba(14,26,43,0.8)";
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = letter === "N" ? "#0e1a2b" : "#ffffff";
  g.font = "800 76px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(letter, 64, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const COMPASS = [
  ["N", 0],
  ["E", 90],
  ["S", 180],
  ["W", 270],
] as const;

function CompassLetters({ facing, radius }: { facing: NonNullable<StructureSpec["site"]["facing"]>; radius: number }) {
  const textures = useMemo(() => COMPASS.map(([l]) => letterTexture(l)), []);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  return (
    <>
      {COMPASS.map(([letter, bearing], i) => {
        const [x, z] = bearingDirection(facing, bearing);
        // Upright as seen from the front, where the camera starts
        return (
          <mesh key={letter} position={[x * radius, 0.1, z * radius]} rotation-x={-Math.PI / 2} raycast={noRaycast}>
            <planeGeometry args={[30, 30]} />
            <meshBasicMaterial map={textures[i]} transparent depthWrite={false} />
          </mesh>
        );
      })}
    </>
  );
}

function Site({ spec, view }: { spec: StructureSpec; view: StructureView }) {
  const pad = gravelPad(spec);
  const skirt = critterSkirt(spec);
  const facing = spec.site.facing;
  const W = spec.width;
  const D = spec.depth;
  const t = 3.5; // treated 4×4, laid flat
  const frameTop = 0.25;
  const skirtUp = skirt ? skirt.drop + 1 : 0;
  const a = skirt?.apron ?? 0;
  const R = Math.hypot(W / 2, D / 2) + Math.max(pad ? GRAVEL_PAD.value.past : 0, a) + 20;
  return (
    <group>
      {pad && (
        <group>
          <mesh position={[0, -pad.depth / 2, 0]} receiveShadow raycast={noRaycast}>
            <boxGeometry args={[pad.x, pad.depth, pad.z]} />
            <meshStandardMaterial color="#a8a29e" roughness={1} />
          </mesh>
          {[
            [0, -(pad.z - t) / 2, pad.x, t],
            [0, (pad.z - t) / 2, pad.x, t],
            [-(pad.x - t) / 2, 0, t, pad.z - 2 * t],
            [(pad.x - t) / 2, 0, t, pad.z - 2 * t],
          ].map(([x, z, sx, sz], i) => (
            <mesh key={i} position={[x, frameTop - t / 2, z]} castShadow receiveShadow raycast={noRaycast}>
              <boxGeometry args={[sx, t, sz]} />
              <meshStandardMaterial color="#8a6f4e" roughness={0.9} />
            </mesh>
          ))}
        </group>
      )}
      {skirt && (
        <group>
          {/* Down the frame to grade */}
          {[
            [0, D / 2 + 0.3, W + 0.6, 0],
            [0, -D / 2 - 0.3, W + 0.6, 0],
            [W / 2 + 0.3, 0, D + 0.6, Math.PI / 2],
            [-W / 2 - 0.3, 0, D + 0.6, Math.PI / 2],
          ].map(([x, z, len, rot], i) => (
            <mesh key={`v${i}`} position={[x, skirtUp / 2, z]} rotation-y={rot} raycast={noRaycast}>
              <planeGeometry args={[len, skirtUp]} />
              <meshStandardMaterial color="#5b6470" transparent opacity={0.65} side={DoubleSide} />
            </mesh>
          ))}
          {/* Out along the ground */}
          {[
            [0, D / 2 + a / 2, W + 2 * a, a],
            [0, -D / 2 - a / 2, W + 2 * a, a],
            [W / 2 + a / 2, 0, a, D],
            [-W / 2 - a / 2, 0, a, D],
          ].map(([x, z, sx, sz], i) => (
            <mesh key={`h${i}`} position={[x, frameTop + 0.2, z]} rotation-x={-Math.PI / 2} raycast={noRaycast}>
              <planeGeometry args={[sx, sz]} />
              <meshStandardMaterial color="#5b6470" transparent opacity={0.5} side={DoubleSide} />
            </mesh>
          ))}
        </group>
      )}
      {facing && view !== "inside" && (
        <group position={[0, frameTop + 0.4, 0]}>
          <mesh rotation-x={-Math.PI / 2} raycast={noRaycast}>
            <ringGeometry args={[R, R + 1.5, 128]} />
            <meshBasicMaterial color="#0e1a2b" transparent opacity={0.55} />
          </mesh>
          <CompassLetters facing={facing} radius={R + 14} />
        </group>
      )}
    </group>
  );
}

function bounds(members: Member[], slabs: Slab[], spec?: StructureSpec) {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const add = (x: number, y: number, z: number) => {
    min.min(tmpPos.set(x, y, z));
    max.max(tmpPos.set(x, y, z));
  };
  for (const m of members) {
    const r = Math.max(m.length, m.width, m.thickness) / 2;
    add(m.position[0] - r, m.position[1] - r, m.position[2] - r);
    add(m.position[0] + r, m.position[1] + r, m.position[2] + r);
  }
  for (const s of slabs) if (s.material === "roof" || s.material === "sheathing") add(...s.frame.origin);
  if (!Number.isFinite(min.x)) {
    // Nothing built yet (the site step): frame the footprint and the pad around it
    if (!spec) return { min: new Vector3(-48, 0, -48), max: new Vector3(48, 96, 48) };
    // Members' bounds are loose (a cube half each piece's length around it); match that
    // scale, so the pad sits in view the way the skids and floor do in the next steps
    const half = Math.max(spec.width, spec.depth) / 2 + (gravelPad(spec) ? GRAVEL_PAD.value.past : 12) + 24;
    return { min: new Vector3(-half, 0, -half), max: new Vector3(half, 0.8 * half, half) };
  }
  min.y = Math.max(0, min.y);
  // Flat work (a pad, skids, the floor frame) framed like a box, so it isn't filled edge to edge
  max.y = Math.max(max.y, 0.4 * Math.max(max.x - min.x, max.z - min.z));
  return { min, max };
}

function CameraRig({
  spec,
  members,
  slabs,
  view,
  floorTop,
  frameRequest,
  fitKey,
  direction,
}: Pick<StructureViewportProps, "spec" | "members" | "slabs" | "view" | "floorTop" | "frameRequest" | "fitKey" | "direction">) {
  const inside = view === "inside";
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useRef<OrbitControlsImpl | null>(null);
  const latest = useRef({ members, slabs, spec, floorTop });
  latest.current = { members, slabs, spec, floorTop };
  const invalidate = useThree((s) => s.invalidate);
  const first = useRef(true);
  /** Coming back out: frame from the usual corner, not from where the head was turned */
  const leftInside = useRef(false);
  useEffect(() => {
    if (inside) leftInside.current = true;
  }, [inside]);

  const setFov = (fov: number) => {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  /** Stand inside the front wall, looking across the room */
  const standInside = () => {
    const c = controls.current;
    if (!c) return;
    setFov(INSIDE_FOV);
    const { eye, look } = insideCamera(latest.current.spec, latest.current.floorTop);
    const e = new Vector3(...eye).multiplyScalar(S);
    const dir = new Vector3(...look).multiplyScalar(S).sub(e).normalize();
    // The camera orbits a point just ahead of it: dragging turns the head
    c.target.copy(e).addScaledVector(dir, LOOK_RADIUS);
    camera.position.copy(e);
    c.update();
    invalidate();
  };

  const frame = () => {
    const c = controls.current;
    if (!c) return;
    if (view === "inside") return standInside();
    setFov(FOV);
    const { min, max } = bounds(latest.current.members, latest.current.slabs, latest.current.spec);
    const center = min.clone().add(max).multiplyScalar(S / 2);
    center.y *= 0.8;
    const radius = (max.clone().sub(min).length() / 2) * S;
    const narrow = Math.min(1, camera.aspect);
    // The bounding sphere is loose around a shed's box: fill most of the view
    const distance = (radius / Math.sin(MathUtils.degToRad(FOV / 2))) * (0.72 / narrow);
    // Keep the direction the buyer is looking from, after the first time
    const dir = direction
      ? new Vector3(...direction).normalize()
      : first.current || leftInside.current
        ? VIEW_DIRECTION.clone()
        : camera.position.clone().sub(c.target).normalize();
    const glide = !!direction && !first.current;
    first.current = false;
    leftInside.current = false;
    const to = center.clone().addScaledVector(dir, distance);
    if (glide) {
      // The build guide: glide from where the camera is to the step's view
      glideRef.current = { from: camera.position.clone(), fromTarget: c.target.clone(), to, toTarget: center, start: performance.now() };
      invalidate();
      return;
    }
    glideRef.current = null;
    camera.position.copy(to);
    c.target.copy(center);
    c.update();
  };

  const glideRef = useRef<{ from: Vector3; fromTarget: Vector3; to: Vector3; toTarget: Vector3; start: number } | null>(null);
  useFrame(() => {
    const g = glideRef.current;
    const c = controls.current;
    if (!g || !c) return;
    const t = Math.min(1, (performance.now() - g.start) / GLIDE_MS);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    camera.position.lerpVectors(g.from, g.to, e);
    c.target.lerpVectors(g.fromTarget, g.toTarget, e);
    c.update();
    if (t < 1) invalidate();
    else glideRef.current = null;
  });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(frame, [frameRequest, fitKey, inside]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={!inside}
      enableZoom={!inside}
      panSpeed={0.6}
      // Inside, a drag turns the head the way the finger moves the room
      rotateSpeed={inside ? -0.35 : 0.6}
      zoomSpeed={0.8}
      minPolarAngle={inside ? 0.35 : 0.05}
      maxPolarAngle={inside ? Math.PI - 0.35 : Math.PI / 2 - 0.03}
      minDistance={inside ? LOOK_RADIUS : 0.5}
      maxDistance={inside ? LOOK_RADIUS : 80}
    />
  );
}

/** The sun's shadow covers the structure, whatever its size */
function Sun({ members }: { members: Member[] }) {
  const light = useRef<DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    const { min, max } = bounds(members, []);
    const ext = (Math.max(max.x - min.x, max.z - min.z, max.y) / 2 + 24) * S;
    const cam = l.shadow.camera;
    cam.left = cam.bottom = -ext * 1.4;
    cam.right = cam.top = ext * 1.4;
    cam.far = ext * 12;
    l.position.set(ext * 1.6, ext * 3, ext * 1.4);
    cam.updateProjectionMatrix();
  }, [members]);
  return <directionalLight ref={light} intensity={1.0} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} />;
}

function Stats({ onStats, groups, members }: { onStats?: StructureViewportProps["onStats"]; groups: number; members: number }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!onStats) return;
    const id = window.setInterval(() => {
      onStats({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, groups, members });
    }, 500);
    return () => window.clearInterval(id);
  }, [gl, onStats, groups, members]);
  return null;
}

/** Draws a fresh frame on demand and hands back the canvas, so it can be read without keeping every frame */
function Snapshot({ target }: { target: MutableRefObject<(() => HTMLCanvasElement) | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    target.current = () => {
      gl.render(scene, camera);
      return gl.domElement;
    };
    return () => {
      target.current = null;
    };
  }, [gl, scene, camera, target]);
  return null;
}

// ── View ─────────────────────────────────────────────────────────────────

/** Hands the canvas's state (camera, controls, canvas) to handlers outside it */
function Grab({ into }: { into: MutableRefObject<RootState["get"] | null> }) {
  into.current = useThree((s) => s.get);
  return null;
}

export default function StructureViewport3D(props: StructureViewportProps) {
  const { spec, members, slabs, view, floorTop, selectedId, onSelect, frameRequest, fitKey, onStats, capture } = props;
  const groupCount = useMemo(() => groupMembers(members).length, [members]);
  const motionIds = props.motion?.ids;
  const [staticMembers, movingMembers] = useMemo(() => {
    if (!motionIds || motionIds.size === 0) return [members, []];
    return [members.filter((m) => !motionIds.has(m.id)), members.filter((m) => motionIds.has(m.id))];
  }, [members, motionIds]);
  // Finished view: a tap (not a drag to turn the view) picks a wall, a door, window or vent, the nests or the run, from everything its ray went through
  const model = useRef<Group>(null);
  const onPick = view === "finished" ? props.onPick : null;
  // Drag the picked opening: its wall's outside plane under the pointer, in model inches
  const three = useRef<RootState["get"] | null>(null);
  const drag = useRef<{ id: string; pointer: number; offset0: number; s0: number; wall: string; plane: Plane; frame: number } | null>(null);
  const toLocalRay = (clientX: number, clientY: number): Ray | null => {
    const get = three.current;
    if (!get || !model.current) return null;
    const { camera, gl, raycaster } = get();
    const rect = gl.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), camera);
    const inv = model.current.matrixWorld.clone().invert();
    return raycaster.ray.clone().applyMatrix4(inv);
  };
  const alongWall = (wall: string, p: Vector3) => (wall === "front" ? p.x + spec.width / 2 : wall === "back" ? spec.width / 2 - p.x : wall === "left" ? p.z + spec.depth / 2 : spec.depth / 2 - p.z);
  const startDrag = (e: ThreeEvent<PointerEvent>) => {
    const id = props.dragOpening;
    const onDrag = props.onDragOpening;
    if (!id || !onDrag || !onPick || e.button !== 0 || !model.current || !three.current) return;
    const o = spec.openings.find((x) => x.id === id);
    if (!o) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const hit = pickFromHits(spec, floorTop, tapHits(e.intersections), coarse ? PICK_MARGIN_TOUCH : PICK_MARGIN);
    if (hit?.kind !== "opening" || hit.id !== id) return;
    const ray = toLocalRay(e.nativeEvent.clientX, e.nativeEvent.clientY);
    if (!ray) return;
    // The wall's outside face, through the point grabbed
    const normal = o.wall === "front" ? new Vector3(0, 0, 1) : o.wall === "back" ? new Vector3(0, 0, -1) : o.wall === "left" ? new Vector3(-1, 0, 0) : new Vector3(1, 0, 0);
    const at = ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(normal.x * spec.width / 2, 0, normal.z * spec.depth / 2)), new Vector3());
    if (!at) return;
    e.stopPropagation();
    const { controls, gl } = three.current();
    if (controls) (controls as unknown as { enabled: boolean }).enabled = false;
    const plane = new Plane().setFromNormalAndCoplanarPoint(normal, at);
    drag.current = { id, pointer: e.pointerId, offset0: o.offset, s0: alongWall(o.wall, at), wall: o.wall, plane, frame: 0 };
    gl.domElement.style.cursor = "grabbing";
    const move = (ev: PointerEvent) => {
      const g = drag.current;
      if (!g || ev.pointerId !== g.pointer) return;
      const x = ev.clientX;
      const y = ev.clientY;
      cancelAnimationFrame(g.frame);
      g.frame = requestAnimationFrame(() => {
        const r = toLocalRay(x, y);
        const p = r?.intersectPlane(g.plane, new Vector3());
        if (!p) return;
        onDrag(g.id, Math.round((g.offset0 + alongWall(g.wall, p) - g.s0) * 2) / 2);
      });
    };
    const end = (ev: PointerEvent) => {
      const g = drag.current;
      if (!g || ev.pointerId !== g.pointer) return;
      cancelAnimationFrame(g.frame);
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const st = three.current?.();
      if (st?.controls) (st.controls as unknown as { enabled: boolean }).enabled = true;
      if (st) st.gl.domElement.style.cursor = "";
      onDrag(g.id, null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const tapHits = (intersections: ThreeEvent<MouseEvent>["intersections"]): TapHit[] => {
    const local = (p: Vector3): [number, number, number] => {
      const q = model.current!.worldToLocal(p.clone());
      return [q.x, q.y, q.z];
    };
    const hits: TapHit[] = [];
    for (const h of intersections) {
      const tap = h.object.userData.tap;
      if (tap === "skin") hits.push({ kind: "skin", material: h.object.userData.material, point: local(h.point) });
      else if (tap === "run") hits.push({ kind: "run" });
      else if (tap === "member" && h.instanceId !== undefined) hits.push({ kind: "member", id: h.object.userData.ids[h.instanceId], point: local(h.point) });
    }
    return hits;
  };
  const tapModel = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!onPick || e.delta > TAP_PX || !model.current) return;
    const hits = tapHits(e.intersections);
    const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    const item = pickFromHits(spec, floorTop, hits, coarse ? PICK_MARGIN_TOUCH : PICK_MARGIN);
    if (item) onPick(item);
  };
  return (
    <Canvas
      shadows
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 0.05, far: 500 }}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: capture === true }}
      style={{ touchAction: "none", position: "absolute", inset: 0 }}
      onPointerMissed={(e) => {
        if (e.button === 0) onSelect(null);
      }}
    >
      <color attach="background" args={["#eef2f5"]} />
      <ambientLight intensity={0.85} />
      <Sun members={members} />
      <directionalLight position={[-10, 12, -8]} intensity={0.5} />
      <directionalLight position={[0, 6, -12]} intensity={0.3} />
      <hemisphereLight args={["#ffffff", "#e7dcc6", 0.5]} />

      {/* Ground: catches the shadow, under everything */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#d9d4c4" roughness={1} />
      </mesh>

      <TextureGuard />
      <CameraRig spec={spec} members={members} slabs={slabs} view={view} floorTop={floorTop} frameRequest={frameRequest} fitKey={fitKey} direction={props.direction} />
      <Grab into={three} />
      <group ref={model} scale={S} onClick={onPick ? tapModel : undefined} onPointerDown={onPick && props.dragOpening ? startDrag : undefined}>
        {props.motion && props.motion.ids.size > 0 ? (
          <>
            <Frame members={staticMembers} selectedId={selectedId} fresh={props.fresh} marked={props.marked} pickable={view !== "finished" || props.pickFrame === true} onSelect={onSelect} />
            <Moving motion={props.motion}>
              <Frame members={movingMembers} selectedId={selectedId} fresh={props.fresh} marked={props.marked} pickable={view !== "finished" || props.pickFrame === true} onSelect={onSelect} />
            </Moving>
          </>
        ) : (
          <Frame members={members} selectedId={selectedId} fresh={props.fresh} marked={props.marked} pickable={view !== "finished" || props.pickFrame === true} onSelect={onSelect} />
        )}
        <Skin spec={spec} slabs={slabs} view={view} />
        <Site spec={spec} view={view} />
        {props.run && <RunSkin run={props.run} mesh={meshOf(spec.coop)} view={view} />}
      </group>
      <Stats onStats={onStats} groups={groupCount} members={members.length} />
      {props.snapshot && <Snapshot target={props.snapshot} />}
    </Canvas>
  );
}
