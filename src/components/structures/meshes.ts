// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — three.js geometry and materials for the 3D view
//
// memberGeometry()   one shape of member: a box, or its profile extruded
//                    (birdsmouth rafters, angle-cut gable studs), in the
//                    member's own inches, centered: the same solid the
//                    overlap test uses (members.ts memberSolids)
// slabGeometry()     surfaces of one material merged into one geometry
// finishMaterials()  siding, roofing, trim, door, glass, sheathing, subfloor,
//                    with grooves and courses drawn on small canvases
//
// Texture coordinates of the slabs are in inches (three's extrude caps use
// the outline's own coordinates), so a texture's repeat is 1 / its size in
// inches.
//
// Browser only (canvases).
// ═══════════════════════════════════════════════════════════════════════════

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  Path,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  Vector3,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createConstructionLumberMaterial, createPlywoodTopMaterial } from "@/components/visualizer/woodTextures";
import type { MemberGroup } from "@/lib/structures/render/instances";
import { DOOR_COLORS, ROOF_COLORS, SIDING_COLORS, TRIM_COLORS, WINDOW_COLORS, swatchHex, wallColor, wallSiding } from "@/lib/structures/render/finishes";
import type { Slab, SurfaceMaterial } from "@/lib/structures/render/surfaces";
import { WALL_IDS, type StructureSpec } from "@/lib/structures/spec";

// ── Members ──────────────────────────────────────────────────────────────

/**
 * A member's solid in its own axes. Plain members are boxes (length along
 * X, thickness along Y, width along Z). A profiled member's convex parts are
 * extruded through the remaining axis, flat-shaded.
 */
export function memberGeometry(shape: MemberGroup["shape"]): BufferGeometry {
  if (!shape.profile) return new BoxGeometry(shape.length, shape.thickness, shape.width);
  const xy = shape.profilePlane === "xy";
  const h = (xy ? shape.width : shape.thickness) / 2;
  const at = (p: number, q: number, e: number): [number, number, number] => (xy ? [p, q, e] : [p, e, q]);
  const pos: number[] = [];
  const uv: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], ua: number[], ub: number[], uc: number[]) => {
    pos.push(...a, ...b, ...c);
    uv.push(...ua, ...ub, ...uc);
  };
  const L = shape.length;
  const span = xy ? shape.thickness : shape.width;
  for (const part of shape.profile) {
    // Winding: make the outline counter-clockwise in (p, q)
    let area = 0;
    part.forEach(([p0, q0], i) => {
      const [p1, q1] = part[(i + 1) % part.length];
      area += p0 * q1 - p1 * q0;
    });
    const pts = area >= 0 ? part : [...part].reverse();
    const uvOf = (p: number, q: number) => [p / L + 0.5, q / span + 0.5];
    // Caps (fans; parts are convex)
    for (let i = 1; i + 1 < pts.length; i++) {
      const [a, b, c] = [pts[0], pts[i], pts[i + 1]];
      // A counter-clockwise (p, q) outline faces −Y in the xz plane, +Z in xy
      const front = xy ? h : -h;
      const back = -front;
      tri(at(a[0], a[1], front), at(b[0], b[1], front), at(c[0], c[1], front), uvOf(...a), uvOf(...b), uvOf(...c));
      tri(at(a[0], a[1], back), at(c[0], c[1], back), at(b[0], b[1], back), uvOf(...a), uvOf(...c), uvOf(...b));
    }
    // Sides
    pts.forEach(([p0, q0], i) => {
      const [p1, q1] = pts[(i + 1) % pts.length];
      const len = Math.hypot(p1 - p0, q1 - q0) / L;
      // Outward winding: (p, q) × extrusion axis turns opposite ways in the two planes
      const s = xy ? 1 : -1;
      const a = at(p0, q0, -h * s);
      const b = at(p1, q1, -h * s);
      const c = at(p1, q1, h * s);
      const d = at(p0, q0, h * s);
      tri(a, b, c, [0, 0], [len, 0], [len, 1]);
      tri(a, c, d, [0, 0], [len, 1], [0, 1]);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// ── Surfaces ─────────────────────────────────────────────────────────────

const toPath = <T extends Path>(target: T, pts: [number, number][]): T => {
  pts.forEach(([x, y], i) => (i === 0 ? target.moveTo(x, y) : target.lineTo(x, y)));
  target.closePath();
  return target;
};

function slabToGeometry(slab: Slab): BufferGeometry {
  const shape = toPath(new Shape(), slab.outline);
  for (const hole of slab.holes ?? []) shape.holes.push(toPath(new Path(), hole));
  const g = new ExtrudeGeometry(shape, { depth: slab.n1 - slab.n0, bevelEnabled: false, curveSegments: 1 });
  const u = new Vector3(...slab.frame.u);
  const v = new Vector3(...slab.frame.v);
  const n = new Vector3().crossVectors(u, v);
  const o = new Vector3(...slab.frame.origin).addScaledVector(n, slab.n0);
  g.applyMatrix4(new Matrix4().makeBasis(u, v, n).setPosition(o));
  return g;
}

/** A slab's material key: the material, or "material:finish" for a variant (an accent wall's siding) */
export const slabKey = (s: Pick<Slab, "material" | "finish">): string => (s.finish ? `${s.material}:${s.finish}` : s.material);

/** Slabs merged by material key: a handful of draw calls for the whole skin */
export function slabGeometries(slabs: Slab[]): Map<string, BufferGeometry> {
  const by = new Map<string, BufferGeometry[]>();
  for (const s of slabs) {
    const key = slabKey(s);
    const list = by.get(key) ?? [];
    list.push(slabToGeometry(s));
    by.set(key, list);
  }
  const out = new Map<string, BufferGeometry>();
  for (const [m, list] of by) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (merged) out.set(m, merged);
    if (list.length > 1) list.forEach((g) => g.dispose());
  }
  return out;
}

// ── Materials ────────────────────────────────────────────────────────────

/** A tiling texture `inches` across, drawn white-on-grey so the material colour tints it */
function patternTexture(inchesU: number, inchesV: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void): Texture | null {
  if (typeof document === "undefined") return null;
  const w = 128;
  const h = Math.max(8, Math.round((128 * inchesV) / inchesU));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  draw(ctx, w, h);
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1 / inchesU, 1 / inchesV);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const SIDING_PATTERN: Record<StructureSpec["walls"]["siding"], () => Texture | null> = {
  // T1-11: a groove every 8"
  "t1-11": () =>
    patternTexture(8, 8, (x, w, h) => {
      x.fillStyle = "rgba(0,0,0,.38)";
      x.fillRect(0, 0, Math.max(2, w / 24), h);
    }),
  // Lap: a shadow line every 7" of exposure
  "lp-lap": () =>
    patternTexture(16, 7, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(0,0,0,.30)");
      g.addColorStop(0.12, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,.06)");
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }),
  // Board and batten: a 2-1/2" batten every 12"
  "board-batten": () =>
    patternTexture(12, 12, (x, w, h) => {
      x.fillStyle = "rgba(255,255,255,1)";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "rgba(0,0,0,.10)";
      x.fillRect(w * (2.5 / 12), 0, w * 0.04, h);
      x.fillStyle = "rgba(0,0,0,.28)";
      x.fillRect(0, 0, w * 0.03, h);
    }),
};

const ROOF_PATTERN: Record<StructureSpec["roof"]["covering"], () => Texture | null> = {
  // Shingle courses (5" exposure) across the slope, 12" tabs
  asphalt: () =>
    patternTexture(10, 12, (x, w, h) => {
      x.fillStyle = "rgba(0,0,0,.35)";
      x.fillRect(0, 0, Math.max(2, w * 0.05), h);
      x.fillRect(w / 2, 0, Math.max(2, w * 0.05), h);
      x.fillStyle = "rgba(0,0,0,.25)";
      x.fillRect(0, h * 0.0, w / 2, Math.max(1, h * 0.03));
      x.fillRect(w / 2, h * 0.5, w / 2, Math.max(1, h * 0.03));
    }),
  // Ribs every 9" down the slope
  metal: () =>
    patternTexture(24, 9, (x, w, h) => {
      x.fillStyle = "rgba(0,0,0,.22)";
      x.fillRect(0, 0, w, Math.max(2, h * 0.1));
      x.fillStyle = "rgba(255,255,255,.6)";
      x.fillRect(0, h * 0.1, w, Math.max(1, h * 0.04));
    }),
  none: () => null,
};

export interface FinishMaterials {
  /** By material, plus "siding:<wall>" for each accent wall */
  materials: Record<SurfaceMaterial, MeshStandardMaterial> & Record<string, MeshStandardMaterial>;
  dispose: () => void;
}

/** One set of surface materials for a spec's finishes */
export function finishMaterials(spec: StructureSpec): FinishMaterials {
  const sidingMaterial = (type: StructureSpec["walls"]["siding"], colorId: string) => {
    const map = SIDING_PATTERN[type]();
    return new MeshStandardMaterial({ color: swatchHex(SIDING_COLORS, colorId), roughness: 0.85, ...(map ? { map } : {}) });
  };
  const roof = ROOF_PATTERN[spec.roof.covering]();
  const trim = swatchHex(TRIM_COLORS, spec.finishes.trimColor);
  const sheathing = createPlywoodTopMaterial(91);
  sheathing.map?.repeat.set(1 / 48, 1 / 48);
  const subfloor = createPlywoodTopMaterial(250);
  subfloor.map?.repeat.set(1 / 48, 1 / 48);
  const materials: FinishMaterials["materials"] = {
    siding: sidingMaterial(spec.walls.siding, spec.finishes.sidingColor),
    roof: new MeshStandardMaterial({
      color: swatchHex(ROOF_COLORS, spec.finishes.roofColor),
      roughness: spec.roof.covering === "metal" ? 0.45 : 0.95,
      metalness: spec.roof.covering === "metal" ? 0.35 : 0,
      ...(roof ? { map: roof } : {}),
    }),
    sheathing,
    trim: new MeshStandardMaterial({ color: trim, roughness: 0.7 }),
    corner: new MeshStandardMaterial({ color: spec.finishes.cornerColor ? swatchHex(DOOR_COLORS, spec.finishes.cornerColor) : trim, roughness: 0.7 }),
    // Unset, a door is the trim colour a shade darker, so it reads against its casing
    door: new MeshStandardMaterial({ color: spec.finishes.doorColor ? swatchHex(DOOR_COLORS, spec.finishes.doorColor) : new Color(trim).multiplyScalar(0.93), roughness: 0.6 }),
    window: new MeshStandardMaterial({ color: spec.finishes.windowColor ? swatchHex(WINDOW_COLORS, spec.finishes.windowColor) : trim, roughness: 0.5 }),
    glass: new MeshStandardMaterial({ color: "#9cc3d8", roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.55 }),
    // 1/2" hardware cloth over a coop's vents: dark, see-through
    mesh: new MeshStandardMaterial({ color: "#3b3f42", roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.45 }),
    subfloor,
  };
  for (const w of WALL_IDS) {
    if (spec.finishes.perWall?.[w]) materials[`siding:${w}`] = sidingMaterial(wallSiding(spec, w), wallColor(spec, w));
  }
  return {
    materials,
    dispose: () => {
      for (const m of Object.values(materials)) {
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}

// ── Lumber ───────────────────────────────────────────────────────────────

export interface LumberMaterials {
  lumber: MeshStandardMaterial;
  treated: MeshStandardMaterial;
  plywood: MeshStandardMaterial;
}

let lumber: LumberMaterials | null = null;

/** The site's lumber look (made once); treated lumber takes a green cast */
export function lumberMaterials(): LumberMaterials {
  if (!lumber) {
    const treated = createConstructionLumberMaterial(77);
    treated.color = new Color("#c4cfa0");
    lumber = { lumber: createConstructionLumberMaterial(42), treated, plywood: createPlywoodTopMaterial(250) };
  }
  return lumber;
}
