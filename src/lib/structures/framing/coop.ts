// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — coops: legs, nests, roosts, droppings board, pop-door ramp
//
// A coop's body is the shed's: floor, walls and roof framed the same way.
// This adds what makes it a coop (numbers in rules/coop.ts):
//
//   legs      raised coops: the floor frame sits on two or more 4×4 runners
//             (the skids) lifted on 4×4 legs, a knee brace at each end leg
//   nests     a bank of nests on `coop.nests.side`: centered on the wall,
//             or where the keeper put it on a coop large enough to place
//             its nests (nestCenter, NEST_PLACEMENT).
//             exterior-lid: the bank hangs outside the wall over a framed
//             opening (coopOpenings() adds it as an "egg-door" opening), its
//             floor flush with the rough sill and a lip inside; eggs come out
//             through a sloped, hinged lid. interior: a box inside on a 2×4
//             cleat and two legs, the lip at its open front.
//   roosts    flat 2×4 bars on the wall opposite the nests (keeping them
//             apart, as PSU asks), spanning wall to wall on 2×4 cleats,
//             rows out from the wall; enough bar for every bird
//   droppings plywood under the bars, clear of them by ROOST_CLEARANCE, on
//             cleats along three walls and a rail at its edge
//   doors     pop-door and clean-out leaves: plywood over the opening (the
//             pop door, a vertical slide, drawn open)
//   ramp      a treated plank from the pop door's sill to grade, cleated
//
// What it checks (as framing issues): floor space for the flock, nests and
// roost bar for the flock, vent area and height, roosts too close to the
// nests, a missing pop door.
//
// Wall coordinates as in walls.ts: s along the wall from its left end seen
// from outside, n into the building from the wall's outside framing face.
// ═══════════════════════════════════════════════════════════════════════════

import { openingName } from "@/lib/structures/opening-name";
import { NOMINAL_DEPTH, requireStock } from "@/lib/structures/catalog";
import { add, cross, dot, scale, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { boxMember, membersBounds, planarMember, type Member, type MemberInfo, type MemberRole } from "@/lib/structures/members";
import {
  COOP_LEGS,
  COOP_SPACE,
  DROPPINGS_BOARD,
  HENS_PER_NEST,
  NEST_BANK,
  NEST_HEIGHT,
  NEST_LIP,
  NEST_PLACEMENT,
  NEST_SIZE,
  POP_RAMP,
  RAMP_CLEATS,
  ROOST_BAR,
  ROOST_CLEARANCE,
  ROOST_FROM_WALL,
  ROOST_HEIGHT,
  ROOST_NEST_DISTANCE,
  ROOST_PER_BIRD,
  ROOST_SPACING,
  VENT_PER_BIRD,
  MESH,
  meshOf,
} from "@/lib/structures/rules/coop";
import type { Opening, StructureSpec, WallId } from "@/lib/structures/spec";
import type { FloorInfo, FramingIssue, WallFrame } from "@/lib/structures/framing/types";

const PLY = 1.5;
const EPS = 1e-6;
const SIDING = 19 / 32;
const pad = (n: number) => String(n).padStart(2, "0");
const r1 = (n: number) => Math.round(n * 10) / 10;

export const NEST_BANK_ID = "nest-bank";

const OPPOSITE: Record<WallId, WallId> = { front: "back", back: "front", left: "right", right: "left" };

type CoopSpec = NonNullable<StructureSpec["coop"]>;

export interface CoopInfo {
  birds: number;
  /** Inside floor area, square feet */
  area: number;
  /** Square feet the flock needs: under min is an error, under design a warning */
  needArea: { min: number; design: number };
  nests: { count: number; needed: number; wall: WallId; access: "exterior-lid" | "interior"; s0: number; s1: number; bottom: number; top: number } | null;
  roosts: { wall: WallId; rows: number; barLength: number; total: number; needed: number; top: number; reach: number };
  droppingsBoard: { top: number; reach: number } | null;
  /** Inches from the nests' entrance to the nearest roost bar, across the floor */
  nestToRoost: number | null;
  /** Screened vent area, square feet, and what the flock needs */
  ventArea: number;
  ventNeeded: number;
  popRamp: { length: number; angleDeg: number; cleats: number } | null;
  legs: { posts: number; height: number; braces: number } | null;
}

// ── Wall coordinates ────────────────────────────────────────────────────

interface WallBasis {
  id: WallId;
  length: number;
  /** Outside corner at the wall's left end, at grade */
  origin: Vec3;
  /** Along the wall (s) and into the building (n), unit */
  S: Vec3;
  N: Vec3;
  sAxis: "x" | "z";
  nAxis: "x" | "z";
}

function wallBasis(spec: StructureSpec, wall: WallId): WallBasis {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  switch (wall) {
    case "front":
      return { id: wall, length: spec.width, origin: [-W, 0, D], S: [1, 0, 0], N: [0, 0, -1], sAxis: "x", nAxis: "z" };
    case "back":
      return { id: wall, length: spec.width, origin: [W, 0, -D], S: [-1, 0, 0], N: [0, 0, 1], sAxis: "x", nAxis: "z" };
    case "left":
      return { id: wall, length: spec.depth, origin: [-W, 0, -D], S: [0, 0, 1], N: [1, 0, 0], sAxis: "z", nAxis: "x" };
    case "right":
      return { id: wall, length: spec.depth, origin: [W, 0, D], S: [0, 0, -1], N: [-1, 0, 0], sAxis: "z", nAxis: "x" };
  }
}

const at = (b: WallBasis, s: number, y: number, n: number): Vec3 => add(add(b.origin, scale(b.S, s)), add([0, y, 0], scale(b.N, n)));

/** A square-cut member filling a box given in wall coordinates */
function wallBox(b: WallBasis, info: MemberInfo, s: [number, number], y: [number, number], n: [number, number], length: "s" | "y" | "n", width: "s" | "y" | "n"): Member {
  const p = at(b, s[0], y[0], n[0]);
  const q = at(b, s[1], y[1], n[1]);
  const min: Vec3 = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])];
  const max: Vec3 = [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])];
  const axis = (w: "s" | "y" | "n") => (w === "s" ? b.sAxis : w === "n" ? b.nAxis : "y");
  return boxMember(info, min, max, axis(length), axis(width));
}

/**
 * A flat part in a vertical plane square to the wall (n, y), `thick` along
 * the wall from s0: an end panel, a divider.
 */
function sidePlate(b: WallBasis, info: MemberInfo, outline: Vec2[], s0: number, thick: number): Member {
  const Y: Vec3 = [0, 1, 0];
  const normal = cross(b.N, Y);
  const sign = dot(normal, b.S) > 0 ? 1 : -1;
  // The plane through s = 0; extrude across [s0, s0 + thick] along S
  return planarMember(info, { origin: b.origin, u: b.N, v: Y }, [outline], sign > 0 ? [s0, s0 + thick] : [-(s0 + thick), -s0]);
}

/**
 * A board or panel on a slope: `top` is a point on its upper face at the
 * wall end, `down` the unit direction down the slope (square to the wall),
 * `s0..s1` its extent along the wall, `length` down the slope. Its thickness
 * sits under the face (`under`) or on it.
 */
function slopePart(b: WallBasis, info: MemberInfo, top: Vec3, down: Vec3, s: [number, number], length: number, thick: number, under: boolean, lengthAlongSlope: boolean): Member {
  const Y: Vec3 = [0, 1, 0];
  const normal = cross(b.S, down);
  const up = dot(normal, Y) > 0;
  const range: [number, number] = under === up ? [-thick, 0] : [0, thick];
  const outline: Vec2[] = [
    [s[0], 0],
    [s[1], 0],
    [s[1], length],
    [s[0], length],
  ];
  const origin = add(top, scale(b.S, -dot(top, b.S) + dot(b.origin, b.S)));
  return planarMember(info, { origin, u: b.S, v: down }, [outline], range, lengthAlongSlope ? [0, 1] : [1, 0]);
}

// ── Nests ───────────────────────────────────────────────────────────────

/** Number of nests a flock needs (HENS_PER_NEST, rounded up) */
export const nestsFor = (birds: number): number => Math.ceil(birds / HENS_PER_NEST.value);

/** Inside width of a bank of `count` nests: nests and the dividers between them */
export function nestBankWidth(coop: CoopSpec): number {
  const nest = NEST_SIZE[coop.birdSize].value;
  const p = requireStock(NEST_BANK.value.panel).thickness;
  return coop.nests.count * nest.width + Math.max(0, coop.nests.count - 1) * p;
}

/** Whether this coop's nests can be placed along a wall, or stay centered */
export function nestsMovable(spec: StructureSpec): boolean {
  const min = NEST_PLACEMENT.value.minFootprint;
  return spec.kind === "coop" && !!spec.coop && spec.width >= min && spec.depth >= min;
}

/** Center of the nest bank along its wall, as an opening's offset */
export function nestCenter(spec: StructureSpec): number {
  const coop = spec.coop!;
  const length = coop.nests.side === "front" || coop.nests.side === "back" ? spec.width : spec.depth;
  return nestsMovable(spec) && coop.nests.offset !== undefined ? coop.nests.offset : length / 2;
}

/**
 * Openings the coop adds to its walls: the exterior nest bank's opening,
 * at the bank's center, its bottom the nest floor.
 */
export function coopOpenings(spec: StructureSpec): Opening[] {
  const coop = spec.kind === "coop" ? spec.coop : undefined;
  if (!coop || coop.nests.count === 0 || coop.nests.access !== "exterior-lid") return [];
  const nest = NEST_SIZE[coop.birdSize].value;
  return [
    {
      id: NEST_BANK_ID,
      type: "egg-door",
      wall: coop.nests.side,
      offset: nestCenter(spec),
      width: nestBankWidth(coop),
      height: nest.height,
      sill: NEST_HEIGHT.value,
      header: "auto",
      swing: "out",
    },
  ];
}

// ── Legs ────────────────────────────────────────────────────────────────

/**
 * Lift a floor frame onto legs: every floor member moves up `height`, the
 * skids become runners, and 4×4 legs stand under each runner (COOP_LEGS:
 * at both ends and between, no further apart than its spacing), a knee
 * brace from each end leg to its runner on the runner's inner face.
 */
export function raiseOnLegs(floor: { members: Member[]; info: FloorInfo }, height: number): { members: Member[]; info: FloorInfo; legs: Member[]; issues: FramingIssue[] } {
  const rule = COOP_LEGS.value;
  const issues: FramingIssue[] = [];
  const members = floor.members.map((m) => ({ ...m, position: [m.position[0], m.position[1] + height, m.position[2]] as Vec3, ...(m.role === "skid" ? { label: "Runner" } : {}) }));
  const legs: Member[] = [];
  const post = requireStock(`pt-${rule.post}`);
  const brace = `pt-${rule.brace}`;
  const braceW = NOMINAL_DEPTH[rule.brace];
  const L = rule.braceLeg;
  const yTop = height + requireStock(`pt-${rule.runner}`).thickness;
  const canBrace = yTop - L > EPS && L - braceW * Math.SQRT2 > EPS;
  if (!canBrace) issues.push({ level: "warning", code: "leg-brace", ref: "foundation", message: `The legs are too short for ${L}" knee braces; none are framed.` });

  const runners = members.filter((m) => m.role === "skid");
  let p = 0;
  let k = 0;
  runners.forEach((runner) => {
    const { min, max } = membersBounds([runner])!;
    // Runners run along whichever horizontal axis is longer
    const alongZ = max[2] - min[2] > max[0] - min[0];
    const a0 = alongZ ? min[2] : min[0];
    const a1 = alongZ ? max[2] : max[0];
    const c0 = alongZ ? min[0] : min[2];
    const c1 = alongZ ? max[0] : max[2];
    const n = Math.max(2, Math.ceil((a1 - a0 - post.width) / rule.maxPostSpacing - EPS) + 1);
    const pitch = (a1 - a0 - post.width) / (n - 1);
    for (let i = 0; i < n; i++) {
      const lo = a0 + i * pitch;
      p += 1;
      const box: [Vec3, Vec3] = alongZ
        ? [
            [c0, 0, lo],
            [c1, height, lo + post.width],
          ]
        : [
            [lo, 0, c0],
            [lo + post.width, height, c1],
          ];
      legs.push(boxMember({ id: `foundation/leg/${pad(p)}`, stock: post.id, role: "leg", assembly: "foundation", label: "Leg" }, box[0], box[1], "y", alongZ ? "z" : "x"));
    }
    if (!canBrace) return;
    // Knee braces on the runner's inner face (toward the building's center)
    const inner = (c0 + c1) / 2 < 0;
    const cRange: [number, number] = inner ? [c1, c1 + PLY] : [c0 - PLY, c0];
    const A: Vec3 = alongZ ? [0, 0, 1] : [1, 0, 0];
    const C: Vec3 = alongZ ? [1, 0, 0] : [0, 0, 1];
    const Y: Vec3 = [0, 1, 0];
    const sign = dot(cross(A, Y), C) > 0 ? 1 : -1;
    const range: [number, number] = sign > 0 ? cRange : [-cRange[1], -cRange[0]];
    const w = braceW * Math.SQRT2;
    // From each end leg's inner face, toward the other end
    for (const [face, dir] of [
      [a0 + post.width, 1],
      [a1 - post.width, -1],
    ] as const) {
      const outline: Vec2[] = [
        [face, yTop - L],
        [face, yTop - L + w],
        [face + dir * (L - w), yTop],
        [face + dir * L, yTop],
      ];
      // planarMember wants a consistent winding; mirror order for the far end
      const part = dir > 0 ? outline : [outline[0], outline[3], outline[2], outline[1]];
      k += 1;
      legs.push(
        planarMember(
          { id: `foundation/leg-brace/${pad(k)}`, stock: brace, role: "leg-brace", assembly: "foundation", label: "Knee brace", cut: { kind: "angle", ends: 2, degrees: 45, longPoint: L * Math.SQRT2, shortPoint: L * Math.SQRT2 - 2 * braceW } },
          { origin: [0, 0, 0], u: A, v: Y },
          [part],
          range,
          [dir, 1],
        ),
      );
    }
  });
  return { members, info: { ...floor.info, floorTop: floor.info.floorTop + height }, legs, issues };
}

// ── The fittings ────────────────────────────────────────────────────────

export function frameCoop(spec: StructureSpec, floorTop: number, grade: number, walls: WallFrame[], legs: Member[]): { members: Member[]; issues: FramingIssue[]; info: CoopInfo } | null {
  const coop = spec.kind === "coop" ? spec.coop : undefined;
  if (!coop) return null;
  const members: Member[] = [];
  const issues: FramingIssue[] = [];
  const t = NOMINAL_DEPTH[spec.walls.stud];
  const P = requireStock(NEST_BANK.value.panel).thickness;
  const panel = NEST_BANK.value.panel;
  const counters = new Map<MemberRole, number>();
  const info = (role: MemberRole, label: string, stock: string, cut?: MemberInfo["cut"]): MemberInfo => {
    const n = (counters.get(role) ?? 0) + 1;
    counters.set(role, n);
    return { id: `coop/${role}/${pad(n)}`, stock, role, assembly: "coop", label, ...(cut ? { cut } : {}) };
  };

  // ── Space ─────────────────────────────────────────────────────────────
  const area = ((spec.width - 2 * t) * (spec.depth - 2 * t)) / 144;
  const space = COOP_SPACE[coop.birdSize].value;
  const needArea = { min: coop.birds * space.min, design: coop.birds * space.design };
  const sizeName = coop.birdSize === "standard" ? "standard birds" : coop.birdSize === "bantam" ? "bantams" : "large birds";
  if (area < needArea.min - EPS) {
    issues.push({ level: "error", code: "coop-space", ref: "coop", message: `${coop.birds} ${sizeName} need at least ${r1(needArea.min)} sq ft inside (${space.min} each); this coop has ${r1(area)} sq ft. Make it bigger or keep fewer birds.` });
  } else if (area < needArea.design - EPS) {
    issues.push({ level: "warning", code: "coop-space", ref: "coop", message: `${r1(area)} sq ft inside is tight for ${coop.birds} ${sizeName}: ${space.design} sq ft each (${r1(needArea.design)} sq ft) is the recommended room.` });
  }

  // ── Nests ─────────────────────────────────────────────────────────────
  const nest = NEST_SIZE[coop.birdSize].value;
  const needed = nestsFor(coop.birds);
  let nests: CoopInfo["nests"] = null;
  if (coop.nests.count < needed) {
    issues.push({ level: "warning", code: "coop-nests", ref: "coop", message: `${coop.birds} hens need ${needed} nests (one for every ${HENS_PER_NEST.value}); there ${coop.nests.count === 1 ? "is" : "are"} ${coop.nests.count}.` });
  }
  if (coop.nests.count > 0) {
    const b = wallBasis(spec, coop.nests.side);
    const width = nestBankWidth(coop);
    const center = nestCenter(spec);
    const s0 = center - width / 2;
    const s1 = center + width / 2;
    const yb = floorTop + NEST_HEIGHT.value;
    const yt = yb + nest.height;
    if (coop.nests.access === "interior") {
      // A box inside stands on the floor: clear of the corners, and of any
      // opening on its wall that comes down below the top of the box
      if (s0 - P < t - EPS || s1 + P > b.length - t + EPS) {
        issues.push({ level: "error", code: "coop-fit", ref: "coop", message: `The nest boxes run into the corner of the ${b.id} wall. Move them along the wall.` });
      }
      const top = NEST_HEIGHT.value + nest.height + NEST_BANK.value.lidRise;
      for (const o of spec.openings) {
        if (o.wall !== b.id || o.sill >= top) continue;
        if (o.offset + o.width / 2 > s0 - P && o.offset - o.width / 2 < s1 + P) {
          issues.push({ level: "error", code: "coop-fit", ref: "coop", message: `The nest boxes stand in front of ${openingName(spec.openings, o.id)}. Move one or the other.` });
        }
      }
    }
    const rise = NEST_BANK.value.lidRise;
    const ovh = NEST_BANK.value.lidOverhang;
    const lip = NEST_LIP.value;
    nests = { count: coop.nests.count, needed, wall: b.id, access: coop.nests.access, s0, s1, bottom: yb, top: yt };
    const dividers = Array.from({ length: coop.nests.count - 1 }, (_, i) => s0 + (i + 1) * nest.width + i * P);

    if (coop.nests.access === "exterior-lid") {
      const framed = walls.find((w) => w.id === b.id)?.openings.some((o) => o.id === NEST_BANK_ID);
      if (framed) {
        // The bank outside the wall: nest depth counts from the wall's inside face
        const nIn = -SIDING; // against the siding
        const nBack = t - nest.depth; // inside face of the back panel
        const nOut = nBack - P;
        const lidLine = (n: number) => yt + (rise * (n - nOut)) / (nIn - nOut);
        members.push(wallBox(b, info("nest-panel", "Nest bank bottom", panel), [s0, s1], [yb - P, yb], [nOut, nIn], "s", "n"));
        members.push(wallBox(b, info("nest-panel", "Nest bank back", panel), [s0, s1], [yb, yt], [nOut, nBack], "s", "y"));
        for (const [e0, label] of [
          [s0 - P, "Nest bank end"],
          [s1, "Nest bank end"],
        ] as const) {
          members.push(
            sidePlate(
              b,
              info("nest-panel", label, panel),
              [
                [nOut, yb - P],
                [nIn, yb - P],
                [nIn, lidLine(nIn)],
                [nOut, lidLine(nOut)],
              ],
              e0,
              P,
            ),
          );
        }
        // Dividers run through the wall to its inside face
        for (const d of dividers) members.push(sidePlate(b, info("nest-panel", "Nest divider", panel), [[nBack, yb], [t, yb], [t, yt], [nBack, yt]], d, P));
        members.push(wallBox(b, info("nest-lip", "Nest lip", panel), [s0, s1], [yb, yb + lip], [t, t + P], "s", "y"));
        // Lid: on the ends' sloped tops, from the siding out past the back
        const run = nIn - nOut;
        const slope = Math.hypot(run, rise);
        const down = scale(add(scale(b.N, -run), [0, -rise, 0]), 1 / slope);
        const top = at(b, 0, lidLine(nIn), nIn);
        members.push(slopePart(b, info("nest-lid", "Nest bank lid", panel), top, down, [s0 - P - ovh, s1 + P + ovh], slope + ovh * (slope / run), P, false, false));
      }
    } else {
      // Inside the coop, against the wall: open at the front, lip across it
      const nWall = t;
      const nFront = t + nest.depth;
      const lidLine = (n: number) => yt + (rise * (nFront + P - n)) / (nFront + P - nWall);
      members.push(wallBox(b, info("nest-panel", "Nest box bottom", panel), [s0, s1], [yb - P, yb], [nWall, nFront], "s", "n"));
      members.push(wallBox(b, info("nest-lip", "Nest lip", panel), [s0, s1], [yb - P, yb + lip], [nFront, nFront + P], "s", "y"));
      for (const e0 of [s0 - P, s1]) {
        members.push(
          sidePlate(
            b,
            info("nest-panel", "Nest box end", panel),
            [
              [nWall, yb - P],
              [nFront + P, yb - P],
              [nFront + P, lidLine(nFront + P)],
              [nWall, lidLine(nWall)],
            ],
            e0,
            P,
          ),
        );
      }
      for (const d of dividers) members.push(sidePlate(b, info("nest-panel", "Nest divider", panel), [[nWall, yb], [nFront, yb], [nFront, yt], [nWall, yt]], d, P));
      const run = nFront + P - nWall;
      const slope = Math.hypot(run, rise);
      const down = scale(add(scale(b.N, run), [0, -rise, 0]), 1 / slope);
      members.push(slopePart(b, info("nest-lid", "Nest box top", panel), at(b, 0, lidLine(nWall), nWall), down, [s0 - P - ovh, s1 + P + ovh], slope + ovh * (slope / run), P, false, false));
      // Carried on a 2×4 cleat on the studs and two 2×4 legs at the front
      members.push(wallBox(b, info("nest-support", "Nest cleat", "2x4"), [s0, s1], [yb - P - 3.5, yb - P], [nWall, nWall + PLY], "s", "y"));
      for (const l0 of [s0, s1 - PLY]) members.push(wallBox(b, info("nest-support", "Nest leg", "2x4"), [l0, l0 + PLY], [floorTop, yb - P], [nFront + P - 3.5, nFront + P], "y", "n"));
    }
  }

  // ── Roosts ────────────────────────────────────────────────────────────
  const R = wallBasis(spec, coop.nests.count > 0 ? OPPOSITE[coop.nests.side] : "back");
  const perp = R.sAxis === "x" ? spec.depth : spec.width;
  const barLength = R.length - 2 * t;
  const bar = NOMINAL_DEPTH[ROOST_BAR.value.nominal];
  const neededBar = coop.birds * ROOST_PER_BIRD.value;
  const rows = coop.roosts === "auto" ? Math.max(1, Math.ceil(neededBar / barLength - EPS)) : coop.roosts.rows;
  const barTop = floorTop + ROOST_HEIGHT.value;
  const centers = Array.from({ length: rows }, (_, i) => t + ROOST_FROM_WALL.value + i * ROOST_SPACING.value);
  const reach = centers[centers.length - 1] + bar / 2;
  if (reach > perp - t - EPS) {
    issues.push({ level: "error", code: "roost-fit", ref: "coop", message: `${rows} rows of roost bars ${ROOST_SPACING.value}" apart reach ${r1(reach - t)}" from the ${R.id} wall: past the far wall.` });
  }
  if (rows * barLength < neededBar - EPS) {
    issues.push({ level: "warning", code: "roost-length", ref: "coop", message: `${coop.birds} birds need ${neededBar}" of roost bar (${ROOST_PER_BIRD.value}" each); ${rows} ${rows === 1 ? "row gives" : "rows give"} ${r1(rows * barLength)}".` });
  }
  for (const c of centers) members.push(wallBox(R, info("roost", "Roost bar", "2x4"), [t, R.length - t], [barTop - PLY, barTop], [c - bar / 2, c + bar / 2], "s", "n"));
  const cleatY: [number, number] = [barTop - PLY - 3.5, barTop - PLY];
  for (const c0 of [t, R.length - t - PLY]) members.push(wallBox(R, info("roost-cleat", "Roost cleat", "2x4"), [c0, c0 + PLY], cleatY, [t, reach], "n", "y"));

  // ── Droppings board ───────────────────────────────────────────────────
  let droppingsBoard: CoopInfo["droppingsBoard"] = null;
  if (coop.droppingsBoard) {
    const board = DROPPINGS_BOARD.value;
    const bp = requireStock(board.panel).thickness;
    const top = barTop - PLY - ROOST_CLEARANCE.value;
    const far = Math.min(reach + board.pastOuterBar, perp - t);
    droppingsBoard = { top, reach: far - t };
    // In sheet-length pieces, each joint on a cleat between the ledger and the rail
    const span = R.length - 2 * t;
    const pieces = Math.ceil(span / requireStock(board.panel).stockLengths[0] - EPS);
    const joints = Array.from({ length: pieces - 1 }, (_, i) => t + (span * (i + 1)) / pieces);
    [t, ...joints, R.length - t].forEach((a, i, all) => {
      if (i + 1 < all.length) members.push(wallBox(R, info("droppings-board", "Droppings board", board.panel), [a, all[i + 1]], [top - bp, top], [t, far], "s", "n"));
    });
    const y: [number, number] = [top - bp - 3.5, top - bp];
    for (const j of joints) members.push(wallBox(R, info("droppings-cleat", "Droppings board joint cleat", "2x4"), [j - PLY / 2, j + PLY / 2], y, [t + PLY, far - PLY], "n", "y"));
    for (const c0 of [t, R.length - t - PLY]) members.push(wallBox(R, info("droppings-cleat", "Droppings board cleat", "2x4"), [c0, c0 + PLY], y, [t, far - PLY], "n", "y"));
    members.push(wallBox(R, info("droppings-cleat", "Droppings board ledger", "2x4"), [t + PLY, R.length - t - PLY], y, [t, t + PLY], "s", "y"));
    members.push(wallBox(R, info("droppings-cleat", "Droppings board rail", "2x4"), [t, R.length - t], y, [far - PLY, far], "s", "y"));
  }

  // Nests to roosts, across the floor: from the nests' entrance to the outer bar
  let nestToRoost: number | null = null;
  if (nests) {
    const entrance = coop.nests.access === "exterior-lid" ? perp - t : perp - t - nest.depth - P;
    // An inside nest box stands on legs from the floor up, so anything the
    // roost wall carries that reaches its front runs into it
    const outer = Math.max(reach, droppingsBoard ? droppingsBoard.reach + t : 0);
    if (coop.nests.access === "interior" && outer > entrance + EPS) {
      const what = droppingsBoard && droppingsBoard.reach + t >= reach ? "droppings board" : "roost bars";
      issues.push({
        level: "error",
        code: "coop-fit",
        ref: "coop",
        message: `The ${what} reach ${r1(outer - t)}" out from the ${R.id} wall and the nest boxes stand ${r1(nest.depth + P)}" out from the ${coop.nests.side} wall: in ${r1(perp - 2 * t)}" inside they run into each other. Make the coop ${r1(outer - entrance)}" deeper that way, put the nests outside${what === "droppings board" ? ", or leave out the droppings board" : ", or use fewer roost rows"}.`,
      });
    }
    nestToRoost = entrance - reach;
    if (nestToRoost < ROOST_NEST_DISTANCE.value - EPS) {
      issues.push({ level: "warning", code: "roost-nest-distance", ref: "coop", message: `The roosts are ${r1(Math.max(0, nestToRoost))}" from the nests; keep them ${ROOST_NEST_DISTANCE.value / 12} ft apart so birds don't sleep in the nests (Penn State Extension).` });
    }
  }

  // ── Vents ─────────────────────────────────────────────────────────────
  const vents = spec.openings.filter((o) => o.type === "vent");
  const ventArea = vents.reduce((a, o) => a + (o.width * o.height) / 144, 0);
  const ventNeeded = coop.birds * VENT_PER_BIRD.value;
  if (ventArea < ventNeeded - EPS) {
    issues.push({ level: "warning", code: "coop-vents", ref: "coop", message: `${coop.birds} birds need about ${ventNeeded} sq ft of screened vents (${VENT_PER_BIRD.value} each); ${vents.length ? `the vents give ${r1(ventArea)}` : "there are none"}.` });
  }
  // Chicken wire keeps the birds in, not predators out (MESH)
  const mesh = meshOf(coop);
  if (!MESH.value[mesh].keepsPredatorsOut && (vents.length > 0 || coop.run)) {
    issues.push({ level: "warning", code: "mesh-predators", ref: "coop", message: `${MESH.value[mesh].label} keeps the hens in but not predators out. Use 1/4" to 1/2" hardware cloth on the vents and run (Utah State University Extension).` });
  }
  for (const v of vents) {
    if (v.sill < ROOST_HEIGHT.value - EPS) issues.push({ level: "warning", code: "vent-low", ref: v.id, message: `${openingName(spec.openings, v.id, true)} starts ${v.sill}" up, below the roosts (${ROOST_HEIGHT.value}"): set vents above roost height so the birds aren't in a draft.` });
  }

  // ── Doors: plywood leaves over the opening ────────────────────────────
  for (const o of spec.openings) {
    if (o.type !== "pop-door" && o.type !== "cleanout") continue;
    const frame = walls.find((w) => w.id === o.wall)?.openings.find((f) => f.id === o.id);
    if (!frame) continue;
    const b = wallBasis(spec, o.wall);
    const lap = 1;
    // The pop door slides up: drawn open, so the doorway shows
    const lift = o.type === "pop-door" ? frame.ro.top - frame.ro.bottom : 0;
    members.push(
      wallBox(
        b,
        info("coop-door", o.type === "pop-door" ? "Pop door" : "Clean-out door", panel),
        [frame.ro.s0 - lap, frame.ro.s1 + lap],
        [floorTop + frame.ro.bottom - lap + lift, floorTop + frame.ro.top + lap + lift],
        [-SIDING - P, -SIDING],
        "s",
        "y",
      ),
    );
  }

  // ── Pop-door ramp ─────────────────────────────────────────────────────
  let popRamp: CoopInfo["popRamp"] = null;
  const pop = spec.openings.find((o) => o.type === "pop-door");
  const popFrame = pop ? walls.find((w) => w.id === pop.wall)?.openings.find((f) => f.id === pop.id) : undefined;
  if (!pop) {
    issues.push({ level: "warning", code: "pop-door", ref: "coop", message: "There's no pop door for the birds: add one." });
  } else if (popFrame) {
    const b = wallBasis(spec, pop.wall);
    const rule = POP_RAMP.value;
    const plank = requireStock(rule.plank);
    const theta = (rule.maxAngleDeg * Math.PI) / 180;
    const sill = floorTop + popFrame.ro.bottom;
    const rise = sill - grade;
    // The plank's upper face meets the sill height just off the siding; its lower edge reaches grade
    const length = (rise - plank.thickness * Math.cos(theta)) / Math.sin(theta);
    if (length > EPS) {
      const down: Vec3 = add(scale(b.N, -Math.cos(theta)), [0, -Math.sin(theta), 0]);
      const top = at(b, 0, sill, -SIDING - plank.thickness * Math.sin(theta));
      const s: [number, number] = [pop.offset - plank.width / 2, pop.offset + plank.width / 2];
      members.push(slopePart(b, info("pop-ramp", "Pop-door ramp", plank.id, { kind: "angle", ends: 2, degrees: rule.maxAngleDeg, longPoint: length, shortPoint: length - plank.thickness * Math.tan(theta) }), top, down, s, length, plank.thickness, true, true));
      const cl = RAMP_CLEATS.value;
      const batten = { width: 2.5, thickness: 0.75 };
      let cleats = 0;
      for (let v = cl.spacing; v + batten.width <= length - cl.spacing + EPS; v += batten.width + cl.spacing) {
        cleats += 1;
        members.push(slopePart(b, info("pop-ramp-cleat", "Ramp cleat", cl.stock), add(top, scale(down, v)), down, s, batten.width, batten.thickness, false, false));
      }
      popRamp = { length, angleDeg: rule.maxAngleDeg, cleats };
    }
  }

  const legInfo = legs.length ? { posts: legs.filter((m) => m.role === "leg").length, height: legs.find((m) => m.role === "leg")?.length ?? 0, braces: legs.filter((m) => m.role === "leg-brace").length } : null;

  return {
    members,
    issues,
    info: {
      birds: coop.birds,
      area,
      needArea,
      nests,
      roosts: { wall: R.id, rows, barLength, total: rows * barLength, needed: neededBar, top: barTop, reach: reach - t },
      droppingsBoard,
      nestToRoost,
      ventArea,
      ventNeeded,
      popRamp,
      legs: legInfo,
    },
  };
}
