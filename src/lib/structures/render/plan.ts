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
 * The chain of dimensions along one wall, the way a builder lays it out:
 * corner to the first opening's edge, across it, to the next one's edge,
 * and on to the far corner. Edges are the rough openings. Each segment
 * names the opening it measures to or across.
 */
export function dimensionChain(length: number, openings: { id: string; s0: number; s1: number }[]): { s0: number; s1: number; to: string }[] {
  const sorted = [...openings].sort((a, b) => a.s0 - b.s0);
  const out: { s0: number; s1: number; to: string }[] = [];
  let at = 0;
  for (const o of sorted) {
    if (o.s0 > at + 1e-6) out.push({ s0: at, s1: o.s0, to: o.id });
    out.push({ s0: Math.max(at, o.s0), s1: o.s1, to: o.id });
    at = Math.max(at, o.s1);
  }
  const last = sorted[sorted.length - 1];
  if (last && length > at + 1e-6) out.push({ s0: at, s1: length, to: last.id });
  return out;
}

export type Corner = "left" | "right";

/** How far an opening's edge is from a corner, left and right as seen from outside its wall */
export function fromCorner(length: number, edges: { s0: number; s1: number }, corner: Corner): number {
  return corner === "left" ? edges.s0 : length - edges.s1;
}

/** The corner an opening is nearer to: the one it's measured from */
export function nearestCorner(length: number, edges: { s0: number; s1: number }): Corner {
  return edges.s0 <= length - edges.s1 ? "left" : "right";
}

/** The center offset that puts an opening's edge `distance` from `corner` */
export function offsetFromCorner(length: number, o: { offset: number; s0: number; s1: number }, corner: Corner, distance: number): number {
  return corner === "left" ? o.offset + (distance - o.s0) : o.offset - (distance - (length - o.s1));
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

/** What a tap in the finished 3D view picks: a wall, an opening in it, the run, the roof, a coop's nest boxes or a shed's ramp */
export type PickedItem = { kind: "wall"; wall: WallId } | { kind: "opening"; id: string } | { kind: "run" } | { kind: "roof" } | { kind: "nests" } | { kind: "ramp" };

/** How far around an opening a tap still picks it (its trim and casing), inches; a finger gets more */
export const PICK_MARGIN = 4;
export const PICK_MARGIN_TOUCH = 8;

/**
 * The item at a point on the finished skin, model coordinates (x, y, z;
 * y from grade). Outside the coop's walls is the run (its cloth), unless
 * `onWall` says the point is on the coop itself; on a wall, the opening
 * nearest the point when it's within one (and its trim), else the wall.
 */
export function itemAt(spec: StructureSpec, floorTop: number, x: number, y: number, z: number, opts: { margin?: number; onWall?: boolean } = {}): PickedItem {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  const margin = opts.margin ?? PICK_MARGIN;
  if (!opts.onWall && spec.coop?.run && (Math.abs(x) > W + 2 || Math.abs(z) > D + 2)) return { kind: "run" };
  const wall = wallAt(spec, x, z);
  // s along the wall from its left end seen from outside (wallFrame)
  const s = wall === "front" ? x + W : wall === "back" ? W - x : wall === "left" ? z + D : D - z;
  const up = y - floorTop;
  let hit: Opening | undefined;
  let best = Infinity;
  for (const o of spec.openings) {
    if (o.wall !== wall) continue;
    const ds = Math.abs(s - o.offset) - o.width / 2;
    const dy = up < o.sill ? o.sill - up : up > o.sill + o.height ? up - o.sill - o.height : 0;
    if (ds > margin || dy > margin) continue;
    const d = Math.max(ds, 0) + dy;
    if (d < best) {
      best = d;
      hit = o;
    }
  }
  return hit ? { kind: "opening", id: hit.id } : { kind: "wall", wall };
}

/** One thing a tap's ray went through, nearest first: a skin surface (by material), a framing member (by id), or the run's cloth or roof */
export type TapHit = { kind: "skin"; material: string; point: [number, number, number] } | { kind: "member"; id: string; point: [number, number, number] } | { kind: "run" };

/** Skin a tap picks with: the walls and what's in them, not the roof or floor */
const PICKABLE_SKIN = new Set(["siding", "trim", "corner", "door", "window", "glass", "mesh"]);

/**
 * What a tap in the finished view picks, from everything its ray went
 * through. A coop's doors, nest box and ramp are framing pieces, so they
 * count here. The run is see-through: an opening behind its cloth wins
 * over it, the wall behind it doesn't. Pieces a tap can see past (legs,
 * the floor frame, framing behind a hole) are skipped. The roof (its
 * covering, or the rafters at its edge) picks the roof.
 */
export function pickFromHits(spec: StructureSpec, floorTop: number, hits: TapHit[], margin = PICK_MARGIN): PickedItem | null {
  let run = false;
  const onWall = (p: [number, number, number]): PickedItem => {
    const item = itemAt(spec, floorTop, p[0], p[1], p[2], { margin, onWall: true });
    return run && item.kind !== "opening" ? { kind: "run" } : item;
  };
  for (const h of hits) {
    if (h.kind === "run") {
      run = true;
      continue;
    }
    if (h.kind === "skin") {
      if (PICKABLE_SKIN.has(h.material)) return onWall(h.point);
      if (h.material === "roof" || h.material === "sheathing") return run ? { kind: "run" } : { kind: "roof" };
      break;
    }
    const id = h.id;
    if (id.startsWith("run/")) run = true;
    else if (id.startsWith("coop/coop-door/")) return onWall(h.point);
    else if (id.startsWith("coop/nest-") && spec.coop) return { kind: "nests" };
    else if (id.startsWith("ramp/") && spec.ramp) return { kind: "ramp" };
    else if (id.startsWith("coop/pop-ramp")) {
      const pop = spec.openings.find((o) => o.type === "pop-door");
      if (pop) return { kind: "opening", id: pop.id };
    } else if (id.startsWith("roof/")) return run ? { kind: "run" } : { kind: "roof" };
  }
  return run ? { kind: "run" } : null;
}
