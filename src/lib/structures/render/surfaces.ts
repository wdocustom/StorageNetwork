// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the finished look: siding, roof, trim, doors, windows
//
// What the "Finished" and "X-ray" views draw over the frame. These are
// pictures of the finishes, not their takeoff: panel seams, courses and
// cut sheets are Phase 3's surface layout. Positions come from the frame,
// so the skin always fits the members under it:
//
//   siding     on the outside face of each wall, from the bottom of the
//              floor frame to the plates (eave walls) or to the top of the
//              rafters (gable ends), with the rough openings cut out
//   subfloor   over the joists
//   roof       sheathing on the rafters' top edges from the ridge line to
//              the tails and out to the fly rafters, covering on top
//   trim       corner boards, fascia on the rafter tails, rake boards on
//              the fly rafters, casing around doors and windows
//   doors      slabs in the rough openings (two leaves for French doors)
//   glass      window units in their rough openings
//
// Every surface is a flat outline (with holes) in a world plane, extruded
// along the plane's normal: slab.frame.u × slab.frame.v.
//
// Client-safe: no three.js.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingResult } from "@/lib/structures/framing";
import { pitchAngle, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import { isDoor } from "@/lib/structures/framing/openings";

export type SurfaceMaterial = "siding" | "roof" | "sheathing" | "trim" | "door" | "glass" | "subfloor";

export interface Slab {
  id: string;
  material: SurfaceMaterial;
  /** Outline in (u, v), inches; any simple polygon */
  outline: Vec2[];
  holes?: Vec2[][];
  frame: { origin: Vec3; u: Vec3; v: Vec3 };
  /** Extruded from n0 to n1 along u × v */
  n0: number;
  n1: number;
}

/** 19/32" T1-11 or LP panel siding */
export const SIDING_THICKNESS = 19 / 32;
/** 1× trim (3/4" × 3-1/2") */
export const TRIM = { thickness: 0.75, width: 3.5 } as const;
const SHEATHING_THICKNESS: Record<StructureSpec["roof"]["sheathing"], number> = { "osb-7/16": 7 / 16, "ply-1/2": 0.5 };
const COVERING_THICKNESS: Record<StructureSpec["roof"]["covering"], number> = { asphalt: 0.25, metal: 0.125, none: 0 };
/** Door slab thickness, set back in the opening */
const DOOR_SLAB = 1.75;

/** A wall's outside plane: s along the wall from its left end seen from outside, y up, n outward */
export function wallFrame(spec: StructureSpec, wall: WallId): { origin: Vec3; u: Vec3; v: Vec3 } {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  switch (wall) {
    case "front":
      return { origin: [-W, 0, D], u: [1, 0, 0], v: [0, 1, 0] };
    case "back":
      return { origin: [W, 0, -D], u: [-1, 0, 0], v: [0, 1, 0] };
    case "left":
      return { origin: [-W, 0, -D], u: [0, 0, 1], v: [0, 1, 0] };
    case "right":
      return { origin: [W, 0, D], u: [0, 0, -1], v: [0, 1, 0] };
  }
}

const rect = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];

export function buildSurfaces(spec: StructureSpec, framing: FramingResult): Slab[] {
  const slabs: Slab[] = [];
  const W = spec.width;
  const D = spec.depth;
  const floorTop = framing.floor.floorTop;
  const plateTop = floorTop + spec.wallHeight;
  const floorFrame = framing.members.filter((m) => m.assembly === "floor");
  // Bottom of the floor frame (top of the skids) and top of the joists
  const frameBottom = floorFrame.length ? Math.min(...floorFrame.map((m) => m.position[1] - m.thickness / 2)) : floorTop;
  const joistTop = floorFrame.length ? Math.max(...floorFrame.map((m) => m.position[1] + m.thickness / 2)) : floorTop;

  // ── Subfloor ────────────────────────────────────────────────────────
  if (floorTop - joistTop > 1e-6) {
    slabs.push({
      id: "subfloor",
      material: "subfloor",
      outline: rect(0, 0, W, D),
      frame: { origin: [-W / 2, joistTop, D / 2], u: [1, 0, 0], v: [0, 0, -1] },
      n0: 0,
      n1: floorTop - joistTop,
    });
  }

  // ── Roof lines ──────────────────────────────────────────────────────
  const roof = framing.roof;
  const theta = roof ? pitchAngle(roof.pitch) : 0;
  const tan = Math.tan(theta);
  const plumb = roof ? roof.commonRafter.plumbDepth : 0;
  /** Top edge of the common rafters at |x| */
  const rafterTop = (x: number) => plateTop + plumb + (W / 2 - Math.abs(x)) * tan;

  // ── Siding, openings, casing ─────────────────────────────────────────
  for (const wall of framing.walls) {
    const frame = wallFrame(spec, wall.id);
    const gableEnd = roof !== null && (wall.id === "front" || wall.id === "back");
    const outline: Vec2[] = gableEnd
      ? [
          [0, frameBottom],
          [W, frameBottom],
          [W, rafterTop(W / 2)],
          [W / 2, rafterTop(0)],
          [0, rafterTop(W / 2)],
        ]
      : rect(0, frameBottom, wall.length, plateTop);
    const holes = wall.openings.map((o) => rect(o.ro.s0, floorTop + o.ro.bottom, o.ro.s1, floorTop + o.ro.top));
    slabs.push({ id: `siding:${wall.id}`, material: "siding", outline, holes, frame, n0: 0, n1: SIDING_THICKNESS });

    const t0 = SIDING_THICKNESS;
    const t1 = SIDING_THICKNESS + TRIM.thickness;
    const casing = (id: string, u0: number, v0: number, u1: number, v1: number) =>
      slabs.push({ id, material: "trim", outline: rect(u0, v0, u1, v1), frame, n0: t0, n1: t1 });

    // Corner boards. A gable end's boards reach past the corner over the
    // ends of the eave wall's siding and corner board; an eave wall's reach
    // over the gable end's siding.
    const reach = wall.id === "front" || wall.id === "back" ? t1 : t0;
    const cornerTop = plateTop;
    casing(`corner:${wall.id}:start`, -reach, frameBottom, TRIM.width, cornerTop);
    casing(`corner:${wall.id}:end`, wall.length - TRIM.width, frameBottom, wall.length + reach, cornerTop);

    for (const o of wall.openings) {
      const s0 = o.ro.s0;
      const s1 = o.ro.s1;
      const y0 = floorTop + o.ro.bottom;
      const y1 = floorTop + o.ro.top;
      const w = TRIM.width;
      casing(`casing:${o.id}:left`, s0 - w, y0, s0, y1);
      casing(`casing:${o.id}:right`, s1, y0, s1 + w, y1);
      casing(`casing:${o.id}:head`, s0 - w, y1, s1 + w, y1 + w);
      if (!isDoor(o.type)) casing(`casing:${o.id}:sill`, s0 - w, y0 - w, s1 + w, y0);

      if (isDoor(o.type)) {
        // Set back in the opening, outside face 1/4" behind the wall line
        const leaves = o.type === "door-double" ? 2 : 1;
        const gap = 0.125;
        const leaf = (s1 - s0 - gap * (leaves - 1)) / leaves;
        for (let i = 0; i < leaves; i++) {
          const a = s0 + i * (leaf + gap);
          slabs.push({ id: `door:${o.id}:${i}`, material: "door", outline: rect(a, y0, a + leaf, y1), frame, n0: -0.25 - DOOR_SLAB, n1: -0.25 });
        }
      } else {
        slabs.push({ id: `glass:${o.id}`, material: "glass", outline: rect(s0, y0, s1, y1), frame, n0: -1.25, n1: -0.75 });
        // Muntin: the slider's meeting rail down the middle
        const mid = (s0 + s1) / 2;
        slabs.push({ id: `rail:${o.id}`, material: "trim", outline: rect(mid - 0.75, y0, mid + 0.75, y1), frame, n0: -0.75, n1: -0.25 });
      }
    }
  }

  // ── Roof ────────────────────────────────────────────────────────────
  if (roof) {
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const o = spec.roof.eaveOverhang;
    const rake = spec.roof.rakeOverhang;
    const zEdge = D / 2 + rake;
    const slope = (W / 2 + o) / cos;
    const sheath = SHEATHING_THICKNESS[spec.roof.sheathing];
    const cover = COVERING_THICKNESS[spec.roof.covering];
    const ridgeY = rafterTop(0);
    for (const side of [1, -1] as const) {
      const frame = {
        origin: [0, ridgeY, side * zEdge] as Vec3,
        u: [side * cos, -sin, 0] as Vec3,
        v: [0, 0, -side] as Vec3,
      };
      const name = side > 0 ? "right" : "left";
      slabs.push({ id: `sheathing:${name}`, material: "sheathing", outline: rect(0, 0, slope, 2 * zEdge), frame, n0: 0, n1: sheath });
      if (cover > 0) slabs.push({ id: `roofing:${name}`, material: "roof", outline: rect(0, 0, slope, 2 * zEdge), frame, n0: sheath, n1: sheath + cover });
    }

    // Fascia over the tail plumb cuts
    const xTail = W / 2 + o;
    const tailTop = rafterTop(xTail);
    for (const side of [1, -1] as const) {
      slabs.push({
        id: `fascia:${side > 0 ? "right" : "left"}`,
        material: "trim",
        outline: rect(-zEdge, tailTop - plumb, zEdge, tailTop + sheath),
        // In the plane x = ±xTail: u along z, v up, normal (u × v) outward
        frame: { origin: [side * xTail, 0, 0], u: [0, 0, -side], v: [0, 1, 0] },
        n0: 0,
        n1: TRIM.thickness,
      });
    }

    // Rake boards on the outside of the fly rafters (or the end rafters)
    const chevron: Vec2[] = [
      [-xTail - TRIM.thickness, rafterTop(xTail) - plumb],
      [0, rafterTop(0) - plumb],
      [xTail + TRIM.thickness, rafterTop(xTail) - plumb],
      [xTail + TRIM.thickness, rafterTop(xTail) + sheath],
      [0, ridgeY + sheath],
      [-xTail - TRIM.thickness, rafterTop(xTail) + sheath],
    ];
    for (const side of [1, -1] as const) {
      slabs.push({
        id: `rake:${side > 0 ? "front" : "back"}`,
        material: "trim",
        outline: chevron,
        frame: { origin: [0, 0, side > 0 ? zEdge : -zEdge - TRIM.thickness], u: [1, 0, 0], v: [0, 1, 0] },
        n0: 0,
        n1: TRIM.thickness,
      });
    }
  }

  return slabs;
}
