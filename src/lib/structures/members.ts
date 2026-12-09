// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — framing members
//
// A Member is one stick or block of a frame: what it's cut from, what it's
// for, where it goes, and its real shape. Shape follows the Custom Builder's
// ScenePiece (length along own X, thickness along own Y, width along own Z,
// centered, XYZ Euler degrees), plus an optional `profile`: the outline in
// the member's own X–Z plane, as convex parts, for anything that isn't a
// plain rectangle (rafters with a birdsmouth, gable studs cut to the roof).
// `length` is the board length the cut needs (the profile's extent along
// own X), which is what the cut list buys.
//
// Members are made from a flat outline in a world plane (planarMember) or a
// world-aligned box (boxMember), so framing code never writes Euler angles
// by hand. overlappingMembers() is the exact test the golden tests use:
// members may touch, never share space.
//
// toScene() emits builder-shaped pieces for the 3D view and step snapshots.
// They are NOT valid Custom Builder scenes (structure stocks, ids, piece
// counts and 20 ft boards are outside the builder's limits).
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { SCENE_VERSION, rotationMatrix, type ScenePiece } from "@/lib/builder/scene";
import { add, apply, cross, dot, norm, orient, scale, sub, unit, AXIS, type Vec2, type Vec3 } from "@/lib/structures/geometry";

export type Assembly =
  | "foundation"
  | "floor"
  | `wall:${"front" | "back" | "left" | "right"}`
  | "roof"
  | "loft"
  | "ramp"
  | "coop"
  | "run"
  | `door:${string}`;

export type MemberRole =
  | "skid"
  | "rim"
  | "band"
  | "floor-joist"
  | "blocking"
  | "bottom-plate"
  | "top-plate"
  | "cap-plate"
  | "stud"
  | "corner-stud"
  | "king-stud"
  | "jack-stud"
  | "header"
  | "header-spacer"
  | "top-cripple"
  | "bottom-cripple"
  | "sill"
  | "gable-stud"
  | "ridge-post"
  | "ridge"
  | "rafter"
  | "fly-rafter"
  | "ladder-block"
  | "rafter-tie"
  | "collar-tie"
  | "truss-chord"
  | "gusset"
  | "loft-joist"
  | "loft-ledger"
  | "ramp-wedge"
  | "ramp-ledger"
  | "ramp-top"
  | "door-rail"
  | "door-stile"
  | "door-brace"
  // Coops
  | "leg"
  | "leg-brace"
  | "nest-panel"
  | "nest-lid"
  | "nest-lip"
  | "nest-support"
  | "roost"
  | "roost-cleat"
  | "droppings-board"
  | "droppings-cleat"
  | "coop-door"
  | "pop-ramp"
  | "pop-ramp-cleat"
  // Runs
  | "run-post"
  | "run-rail"
  | "run-joist"
  | "run-door"
  | "tractor-runner";

/** How the ends are cut, beyond square */
export type MemberCut =
  | { kind: "square" }
  /** One or both ends cut at `degrees` off square; long and short point lengths */
  | { kind: "angle"; ends: 1 | 2; degrees: number; longPoint: number; shortPoint: number; /** The other end, when the two differ (a saltbox collar tie) */ degrees2?: number }
  /** See the roof result's rafter cut sheet */
  | { kind: "rafter"; pattern: "common" | "fly" };

export interface Member {
  /** Deterministic: "wall:front/stud/03" */
  id: string;
  stock: string;
  role: MemberRole;
  assembly: Assembly;
  /** "Stud", "King stud (door)" */
  label: string;
  length: number;
  width: number;
  thickness: number;
  position: Vec3;
  rotation: Vec3;
  /** Convex parts of the outline, relative to the center; absent for a plain rectangle */
  profile?: Vec2[][];
  /**
   * Which own plane the profile lies in: "xz" (length × width, extruded
   * through the thickness: a rafter's birdsmouth) or "xy" (length ×
   * thickness, extruded through the width: a gable stud's angled top).
   */
  profilePlane?: "xz" | "xy";
  cut: MemberCut;
}

export interface MemberInfo {
  id: string;
  stock: string;
  role: MemberRole;
  assembly: Assembly;
  label: string;
  cut?: MemberCut;
}

// ═══════════════════════════════════════════════════════════════════════════
// Making members
// ═══════════════════════════════════════════════════════════════════════════

const EPS = 1e-9;

/**
 * A member from a flat outline. `origin`, `u` and `v` set a world plane;
 * `parts` are convex polygons in (u, v) coordinates; the member is extruded
 * from `normal[0]` to `normal[1]` along u × v. `along` is the direction, in
 * (u, v), its length runs. `across` says whether the outline's other
 * direction is the member's width (default) or its thickness.
 */
export function planarMember(
  info: MemberInfo,
  plane: { origin: Vec3; u: Vec3; v: Vec3 },
  parts: Vec2[][],
  normal: [number, number],
  along: Vec2 = [1, 0],
  across: "width" | "thickness" = "width",
): Member {
  const a2 = Math.hypot(along[0], along[1]);
  const ax: Vec2 = [along[0] / a2, along[1] / a2];
  const px: Vec2 = [-ax[1], ax[0]];
  // Outline in the member's own (along, across) coordinates
  const local = parts.map((part) => part.map(([p, q]) => [p * ax[0] + q * ax[1], p * px[0] + q * px[1]] as Vec2));
  let aMin = Infinity;
  let aMax = -Infinity;
  let bMin = Infinity;
  let bMax = -Infinity;
  for (const part of local) {
    for (const [a, b] of part) {
      aMin = Math.min(aMin, a);
      aMax = Math.max(aMax, a);
      bMin = Math.min(bMin, b);
      bMax = Math.max(bMax, b);
    }
  }
  const ca = (aMin + aMax) / 2;
  const cb = (bMin + bMax) / 2;
  const alongW = unit(add(scale(plane.u, ax[0]), scale(plane.v, ax[1])));
  const acrossW = unit(add(scale(plane.u, px[0]), scale(plane.v, px[1])));
  const n = unit(cross(plane.u, plane.v));
  const center = add(
    add(plane.origin, add(scale(alongW, ca), scale(acrossW, cb))),
    scale(n, (normal[0] + normal[1]) / 2),
  );
  const profile = local.map((part) => part.map(([a, b]) => [a - ca, b - cb] as Vec2));
  const isRect =
    profile.length === 1 &&
    profile[0].length === 4 &&
    profile[0].every(([x, z]) => Math.abs(Math.abs(x) - (aMax - aMin) / 2) < 1e-6 && Math.abs(Math.abs(z) - (bMax - bMin) / 2) < 1e-6);
  const depth = Math.abs(normal[1] - normal[0]);
  const flat = across === "thickness";
  return {
    id: info.id,
    stock: info.stock,
    role: info.role,
    assembly: info.assembly,
    label: info.label,
    length: aMax - aMin,
    width: flat ? depth : bMax - bMin,
    thickness: flat ? bMax - bMin : depth,
    position: center,
    // xz: own Z is `across`. xy: own Y is `across`, so own Z = X × Y.
    rotation: flat ? orient(alongW, cross(alongW, acrossW)) : orient(alongW, acrossW),
    ...(isRect ? {} : { profile, ...(flat ? { profilePlane: "xy" as const } : {}) }),
    cut: info.cut ?? { kind: "square" },
  };
}

type Axis = "x" | "y" | "z";

/** A square-cut member filling a world-aligned box, its length along `lengthAxis` and width along `widthAxis`. */
export function boxMember(info: MemberInfo, min: Vec3, max: Vec3, lengthAxis: Axis, widthAxis: Axis): Member {
  const idx = { x: 0, y: 1, z: 2 } as const;
  const third = (["x", "y", "z"] as Axis[]).find((a) => a !== lengthAxis && a !== widthAxis) as Axis;
  const u = AXIS[lengthAxis];
  const v = AXIS[widthAxis];
  const lu = max[idx[lengthAxis]] - min[idx[lengthAxis]];
  const lv = max[idx[widthAxis]] - min[idx[widthAxis]];
  const lt = max[idx[third]] - min[idx[third]];
  const sign = dot(cross(u, v), AXIS[third]);
  return planarMember(
    info,
    { origin: min, u, v },
    [
      [
        [0, 0],
        [lu, 0],
        [lu, lv],
        [0, lv],
      ],
    ],
    sign > 0 ? [0, lt] : [-lt, 0],
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Solid shape and overlaps
// ═══════════════════════════════════════════════════════════════════════════

interface ConvexSolid {
  vertices: Vec3[];
  faceNormals: Vec3[];
  edgeDirs: Vec3[];
  min: Vec3;
  max: Vec3;
}

function memberParts(m: Member): Vec2[][] {
  if (m.profile) return m.profile;
  const hx = m.length / 2;
  const hz = (m.profilePlane === "xy" ? m.thickness : m.width) / 2;
  return [
    [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ],
  ];
}

/** The member as convex solids in world space. */
export function memberSolids(m: Member): ConvexSolid[] {
  const r = rotationMatrix(m.rotation);
  const toWorld = (x: number, y: number, z: number): Vec3 => add(m.position, apply(r, [x, y, z]));
  const dir = (x: number, y: number, z: number): Vec3 => apply(r, [x, y, z]);
  // Profile in own x–z, extruded along own y (or in own x–y, extruded along own z)
  const xy = m.profilePlane === "xy";
  const h = (xy ? m.width : m.thickness) / 2;
  const at = (p: number, q: number, e: number): [number, number, number] => (xy ? [p, q, e] : [p, e, q]);
  return memberParts(m).map((part) => {
    const vertices: Vec3[] = [];
    for (const [p, q] of part) vertices.push(toWorld(...at(p, q, -h)), toWorld(...at(p, q, h)));
    const faceNormals: Vec3[] = [dir(...at(0, 0, 1))];
    const edgeDirs: Vec3[] = [dir(...at(0, 0, 1))];
    part.forEach(([p0, q0], i) => {
      const [p1, q1] = part[(i + 1) % part.length];
      const len = Math.hypot(p1 - p0, q1 - q0);
      if (len < EPS) return;
      edgeDirs.push(dir(...at((p1 - p0) / len, (q1 - q0) / len, 0)));
      faceNormals.push(dir(...at((q1 - q0) / len, -(p1 - p0) / len, 0)));
    });
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const p of vertices) {
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
    }
    return { vertices, faceNormals, edgeDirs, min, max };
  });
}

/** Members may sit this far into each other before it counts (inches), as in the builder. */
export const MEMBER_OVERLAP_TOLERANCE = 1 / 16;

function solidsOverlap(a: ConvexSolid, b: ConvexSolid, tolerance: number): boolean {
  for (let i = 0; i < 3; i++) if (a.max[i] - b.min[i] <= tolerance || b.max[i] - a.min[i] <= tolerance) return false;
  const axes: Vec3[] = [...a.faceNormals, ...b.faceNormals];
  for (const ea of a.edgeDirs) {
    for (const eb of b.edgeDirs) {
      const c = cross(ea, eb);
      const len = norm(c);
      if (len > 1e-6) axes.push(scale(c, 1 / len));
    }
  }
  for (const axis of axes) {
    let aMin = Infinity;
    let aMax = -Infinity;
    let bMin = Infinity;
    let bMax = -Infinity;
    for (const p of a.vertices) {
      const d = dot(p, axis);
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const p of b.vertices) {
      const d = dot(p, axis);
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= tolerance) return false;
  }
  return true;
}

/** Every pair of members that occupy the same space (touching is fine). */
export function overlappingMembers(members: Member[], tolerance = MEMBER_OVERLAP_TOLERANCE): [string, string][] {
  const solids = members.map(memberSolids);
  const boxes = solids.map((parts) => {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const s of parts) {
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], s.min[i]);
        max[i] = Math.max(max[i], s.max[i]);
      }
    }
    return { min, max };
  });
  // Sweep along X so a 1,500-member frame isn't 1.1M exact tests
  const order = members.map((_, i) => i).sort((i, j) => boxes[i].min[0] - boxes[j].min[0]);
  const pairs: [string, string][] = [];
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi];
    for (let oj = oi + 1; oj < order.length; oj++) {
      const j = order[oj];
      if (boxes[j].min[0] >= boxes[i].max[0] - tolerance) break;
      let apart = false;
      for (let k = 1; k < 3; k++) {
        if (boxes[i].max[k] - boxes[j].min[k] <= tolerance || boxes[j].max[k] - boxes[i].min[k] <= tolerance) apart = true;
      }
      if (apart) continue;
      if (solids[i].some((sa) => solids[j].some((sb) => solidsOverlap(sa, sb, tolerance)))) {
        pairs.push([members[i].id, members[j].id]);
      }
    }
  }
  return pairs;
}

/** World-space corners of a member (for tests and bounds). */
export function memberVertices(m: Member): Vec3[] {
  return memberSolids(m).flatMap((s) => s.vertices);
}

/** World-aligned bounds of a set of members. */
export function membersBounds(members: Member[]): { min: Vec3; max: Vec3 } | null {
  if (members.length === 0) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const m of members) {
    for (const p of memberVertices(m)) {
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
    }
  }
  return { min, max };
}

export const distance = (a: Vec3, b: Vec3): number => norm(sub(a, b));

// ═══════════════════════════════════════════════════════════════════════════
// To the builder's scene shape
// ═══════════════════════════════════════════════════════════════════════════

export type StructurePiece = ScenePiece & { profile?: Vec2[][]; profilePlane?: "xz" | "xy"; role: MemberRole };

export interface StructureScene {
  version: typeof SCENE_VERSION;
  name: string;
  pieces: StructurePiece[];
  groups: { id: string; name: string }[];
}

const ASSEMBLY_NAMES: Record<string, string> = {
  foundation: "Foundation",
  floor: "Floor",
  "wall:front": "Front wall",
  "wall:back": "Back wall",
  "wall:left": "Left wall",
  "wall:right": "Right wall",
  roof: "Roof",
  loft: "Loft",
  ramp: "Ramp",
};

/** Builder-shaped pieces (one group per assembly) for the 3D view and snapshots. */
export function toScene(members: Member[], name: string): StructureScene {
  const groups = [...new Set(members.map((m) => m.assembly))].map((a) => ({ id: a, name: ASSEMBLY_NAMES[a] ?? a }));
  return {
    version: SCENE_VERSION,
    name,
    pieces: members.map((m) => ({
      id: m.id,
      stock: m.stock,
      name: m.label,
      length: m.length,
      width: m.width,
      thickness: m.thickness,
      position: m.position,
      rotation: m.rotation,
      groupId: m.assembly,
      role: m.role,
      ...(m.profile ? { profile: m.profile } : {}),
      ...(m.profilePlane ? { profilePlane: m.profilePlane } : {}),
    })),
    groups,
  };
}
