// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the 2D plan: walls, openings and positions seen from above
//
// Plan coordinates are the world's x and z (inches, centered on the
// building, front toward +Z), so the plan and the 3D view always agree. A
// wall is its outside face from s = 0 (its left end seen from outside, the
// same s an opening's `offset` uses) to s = its length.
//
// Client-safe: no DOM, no three.js.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingResult } from "@/lib/structures/framing";
import { wallFrame } from "@/lib/structures/framing/wall-frame";
import { WALL_IDS, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

export type P2 = [number, number];

export interface PlanWall {
  id: WallId;
  /** Outside face, s = 0 */
  start: P2;
  /** Unit vector along the wall (increasing s) */
  along: P2;
  /** Unit vector into the building */
  inward: P2;
  length: number;
}

export function planWalls(spec: StructureSpec): PlanWall[] {
  return WALL_IDS.map((id) => {
    const f = wallFrame(spec, id);
    const along: P2 = [f.u[0] + 0, f.u[2] + 0];
    return {
      id,
      start: [f.origin[0], f.origin[2]],
      along,
      // Seen from above, the inside is to the right of the direction of travel
      inward: [along[1] + 0, -along[0] + 0],
      length: id === "front" || id === "back" ? spec.width : spec.depth,
    };
  });
}

/** The plan point s along a wall's outside face, `out` inches outward from it */
export function wallPoint(w: PlanWall, s: number, out = 0): P2 {
  return [w.start[0] + w.along[0] * s - w.inward[0] * out, w.start[1] + w.along[1] * s - w.inward[1] * out];
}

/** The wall whose outside face is nearest a plan point, and where along it */
export function nearestWall(spec: StructureSpec, p: P2): { wall: WallId; s: number; distance: number } {
  let best = { wall: "front" as WallId, s: 0, distance: Infinity };
  for (const w of planWalls(spec)) {
    const dx = p[0] - w.start[0];
    const dz = p[1] - w.start[1];
    const s = Math.min(w.length, Math.max(0, dx * w.along[0] + dz * w.along[1]));
    const q = wallPoint(w, s);
    const distance = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (distance < best.distance) best = { wall: w.id, s, distance };
  }
  return best;
}

export interface PlanOpening {
  id: string;
  type: Opening["type"];
  wall: WallId;
  /** Center, as the spec stores it */
  offset: number;
  /** Rough opening along the wall (the gap in the framing) */
  s0: number;
  s1: number;
  swing: Opening["swing"];
  /** The framing turned it down (it clashes or doesn't fit): drawn at the unit's size, so it can be moved */
  unframed?: boolean;
}

/** Every opening, with its rough opening from the framing where it was framed */
export function planOpenings(spec: StructureSpec, framing: FramingResult): PlanOpening[] {
  return spec.openings.map((o) => {
    const f = framing.walls.find((w) => w.id === o.wall)?.openings.find((x) => x.id === o.id);
    const base = { id: o.id, type: o.type, wall: o.wall, offset: o.offset, swing: o.swing };
    return f ? { ...base, s0: f.ro.s0, s1: f.ro.s1 } : { ...base, s0: o.offset - o.width / 2, s1: o.offset + o.width / 2, unframed: true };
  });
}

/**
 * The chain of dimensions along one wall: corner, each opening's center in
 * order, corner. Each segment names the opening at its right end (none for
 * the last).
 */
export function dimensionChain(length: number, openings: PlanOpening[]): { s0: number; s1: number; to: string | null }[] {
  const centers = [...openings].sort((a, b) => a.offset - b.offset);
  const marks = [0, ...centers.map((o) => o.offset), length];
  return marks.slice(1).map((s1, i) => ({ s0: marks[i], s1, to: centers[i]?.id ?? null }));
}

/** Snap a dragged position to the nearest half inch */
export const snapHalf = (v: number) => Math.round(v * 2) / 2;

/** The wall whose outside face is nearest a point on the skin (3D, local inches, centered on the footprint; +z is the front) */
export function wallAt(spec: StructureSpec, x: number, z: number): WallId {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  const d: [WallId, number][] = [
    ["front", Math.abs(z - D)],
    ["back", Math.abs(z + D)],
    ["left", Math.abs(x + W)],
    ["right", Math.abs(x - W)],
  ];
  return d.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

/** What a tap in the finished 3D view picks: an opening, the run, or else a wall */
export type PickedItem = { kind: "wall"; wall: WallId } | { kind: "opening"; id: string } | { kind: "run" };

/** How far around an opening a tap still picks it (its trim and casing), inches */
const PICK_MARGIN = 4;

/**
 * The item at a point on the finished skin, model coordinates (x, y, z;
 * y from grade). Outside the coop's walls is the run (its cloth); on a
 * wall, an opening when the point is within it (and its trim), else the
 * wall.
 */
export function itemAt(spec: StructureSpec, floorTop: number, x: number, y: number, z: number): PickedItem {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  if (spec.coop?.run && (Math.abs(x) > W + 2 || Math.abs(z) > D + 2)) return { kind: "run" };
  const wall = wallAt(spec, x, z);
  // s along the wall from its left end seen from outside (wallFrame)
  const s = wall === "front" ? x + W : wall === "back" ? W - x : wall === "left" ? z + D : D - z;
  const up = y - floorTop;
  const hit = spec.openings.find(
    (o) => o.wall === wall && Math.abs(s - o.offset) <= o.width / 2 + PICK_MARGIN && up >= o.sill - PICK_MARGIN && up <= o.sill + o.height + PICK_MARGIN,
  );
  return hit ? { kind: "opening", id: hit.id } : { kind: "wall", wall };
}
