// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the 3D build guide, worked out
//
// The build steps (build-steps.ts) say which framing members each step
// adds. This file turns a step number into what the guide's 3D shows:
//   built      members put in at earlier steps: solid
//   fresh      the members this step adds: yellow
//   slabs      the skin that's on by now (subfloor, siding, roofing, doors…)
//   run        whether the run's cloth is up
//   direction  where the camera looks from: the floor from above, a wall
//              from outside it, the roof from high up
// Everything still to come is hidden. Pure, so it's tested without a GPU.
// ═══════════════════════════════════════════════════════════════════════════

import type { BuildStep } from "@/lib/structures/build-steps";
import type { Member } from "@/lib/structures/members";
import type { Slab } from "@/lib/structures/render/surfaces";
import { wallFrame } from "@/lib/structures/framing/wall-frame";
import type { StructureSpec, WallId } from "@/lib/structures/spec";

export type Vec3 = [number, number, number];

/** The step that puts a piece of skin on, by the slab's id and material */
export function slabStepId(slab: Slab): string {
  if (slab.id.startsWith("loft:")) return "loft";
  if (slab.id.startsWith("doorskin:")) return "barn-doors";
  switch (slab.material) {
    case "subfloor":
      return "subfloor";
    case "sheathing":
    case "roof":
      return "roofing";
    case "siding":
    case "trim":
    case "corner":
      return "siding";
    case "door":
    case "window":
    case "glass":
      return "doors-windows";
    case "mesh":
      return "coop";
  }
}

/** Index of the step each slab goes on at; a step the build doesn't have puts it at the end */
export function slabSteps(steps: BuildStep[], slabs: Slab[]): Map<string, number> {
  const at = new Map(steps.map((s, i) => [s.id, i]));
  const out = new Map<string, number>();
  for (const s of slabs) out.set(s.id, at.get(slabStepId(s)) ?? steps.length - 1);
  return out;
}

export interface GuideFrame {
  /** Members on show: built before, plus this step's */
  members: Member[];
  /** This step's members, drawn in yellow */
  fresh: Set<string>;
  slabs: Slab[];
  /** The run's cloth, roof and apron are up */
  run: boolean;
  direction: Vec3;
  /** The skin drawn see-through: this step adds framing inside walls already sided (nests, roosts, a loft) */
  seeThrough: boolean;
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Where the camera looks from for a step: the front is +z, the right +x.
 * A wall from outside it, a little to one side so its thickness reads;
 * the floor and roof from high up; anything else from the front corner.
 */
export function stepDirection(step: BuildStep): Vec3 {
  if (step.id.startsWith("wall-")) {
    const wall = step.id.slice(5);
    if (wall === "front") return unit([0.4, 0.5, 1]);
    if (wall === "back") return unit([-0.4, 0.5, -1]);
    if (wall === "left") return unit([-1, 0.5, 0.4]);
    if (wall === "right") return unit([1, 0.5, -0.4]);
  }
  if (step.phase === "site" || step.phase === "floor") return unit([0.6, 1.25, 0.9]);
  if (step.phase === "roof" || step.id === "roofing") return unit([0.8, 1.05, 1]);
  return unit([0.78, 0.5, 1]);
}

/** What the guide shows at step `n` (0-based) */
export function guideFrame(steps: BuildStep[], members: Member[], slabs: Slab[], n: number): GuideFrame {
  const k = Math.max(0, Math.min(steps.length - 1, n));
  const built = new Set<string>();
  for (let i = 0; i <= k; i++) for (const id of steps[i].adds) built.add(id);
  const on = slabSteps(steps, slabs);
  const runAt = steps.findIndex((s) => s.id === "run");
  const shown = slabs.filter((s) => (on.get(s.id) ?? Infinity) <= k);
  return {
    members: members.filter((m) => built.has(m.id)),
    fresh: new Set(steps[k]?.adds ?? []),
    slabs: shown,
    run: runAt >= 0 && runAt <= k,
    seeThrough: (steps[k]?.adds.length ?? 0) > 0 && shown.some((s) => s.material === "siding"),
    direction: steps[k] ? stepDirection(steps[k]) : unit([0.78, 0.5, 1]),
  };
}

/** The members of a step that carry a cut-list mark: a tap on a part shows them */
export function membersOfMark(step: BuildStep, mark: string, marks: Map<string, string>): string[] {
  return step.adds.filter((id) => marks.get(id) === mark);
}

// ── Progress ────────────────────────────────────────────────────────────

export interface GuideProgress {
  /** The step open last */
  step: number;
  /** Steps ticked off as done, by id */
  done: string[];
}

export const progressKey = (token: string) => `sn-structure-guide:${token}`;

/** Read saved progress, ignoring anything malformed or out of range */
export function readProgress(raw: string | null, steps: BuildStep[]): GuideProgress {
  const empty = { step: 0, done: [] };
  if (!raw) return empty;
  try {
    const p = JSON.parse(raw) as Partial<GuideProgress>;
    const ids = new Set(steps.map((s) => s.id));
    const step = typeof p.step === "number" && Number.isInteger(p.step) && p.step >= 0 && p.step < steps.length ? p.step : 0;
    const done = Array.isArray(p.done) ? p.done.filter((d): d is string => typeof d === "string" && ids.has(d)) : [];
    return { step, done };
  } catch {
    return empty;
  }
}

/** The step a deep link names (?step=wall-front or ?step=3, 1-based), or null */
export function stepFromParam(param: string | null, steps: BuildStep[]): number | null {
  if (!param) return null;
  const byId = steps.findIndex((s) => s.id === param);
  if (byId >= 0) return byId;
  const n = Number(param);
  return Number.isInteger(n) && n >= 1 && n <= steps.length ? n - 1 : null;
}

// ── Walls framed flat, then stood up ─────────────────────────────────────

const WALLS: WallId[] = ["front", "back", "left", "right"];

/** The wall a step frames and raises, or null */
export function stepWall(step: BuildStep): WallId | null {
  const w = step.id.startsWith("wall-") ? (step.id.slice(5) as WallId) : null;
  return w && WALLS.includes(w) ? w : null;
}

/**
 * The hinge a wall turns about to stand up: the inside edge of its bottom
 * plate on the deck. Turned by `FLAT` it lies on the deck, outside face up,
 * as it's framed; turned back to 0 it stands where the frame puts it.
 */
export function wallHinge(spec: StructureSpec, floorTop: number, wall: WallId): { pivot: Vec3; axis: Vec3 } {
  const f = wallFrame(spec, wall);
  const depth = spec.walls.stud === "2x6" ? 5.5 : 3.5;
  // Outward is u × up; the inside edge is a stud's depth in from the outside face
  const out: Vec3 = [-f.u[2], 0, f.u[0]];
  return {
    pivot: [f.origin[0] - out[0] * depth, floorTop, f.origin[2] - out[2] * depth],
    axis: [f.u[0], f.u[1], f.u[2]],
  };
}

/** The hinge angle that lays a wall flat on the deck (inward), radians */
export const FLAT = -Math.PI / 2;

// ── Exploded ─────────────────────────────────────────────────────────────

/**
 * Members pushed out from the middle of the building, so each layer shows
 * how it goes together: positions scaled about the frame's center, the
 * vertical spread a little less than the horizontal.
 */
export function explode(members: Member[], factor = 1.45): Member[] {
  if (members.length === 0) return members;
  let x = 0;
  let z = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const m of members) {
    x += m.position[0];
    z += m.position[2];
    lo = Math.min(lo, m.position[1]);
    hi = Math.max(hi, m.position[1]);
  }
  x /= members.length;
  z /= members.length;
  const vy = 1 + (factor - 1) * 0.6;
  return members.map((m) => ({
    ...m,
    position: [x + (m.position[0] - x) * factor, lo + (m.position[1] - lo) * vy, z + (m.position[2] - z) * factor] as Vec3,
  }));
}
