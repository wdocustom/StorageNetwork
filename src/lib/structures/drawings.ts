// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — construction drawings, as flat geometry
//
// Every drawing is the real frame seen square-on: each member's solids
// (members.ts) projected onto a drawing plane and outlined, so a birdsmouth,
// an angled gable stud or a gambrel chord draws as it's cut. Nothing here
// knows about pages or PDFs (plans-pdf.ts lays these out).
//
//   wallElevation      one wall's framing, seen from outside, with its
//                      stud layout and rough openings
//   floorFramingPlan   skids, rims and joists from above, front at the bottom
//   roofSection        a slice across the building at a rafter pair
//   cutList            every framing piece, grouped into marks
//
// Drawing coordinates: inches, x to the right, y up.
// Server-only: the plans get the drawings as data (lib/server/structure-guide.ts).
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { dot, sub, type Vec3 } from "@/lib/structures/geometry";
import type { FramingResult } from "@/lib/structures/framing";
import type { OpeningFrame, WallVertical } from "@/lib/structures/framing/types";
import { wallFrame } from "@/lib/structures/framing/wall-frame";
import { memberSolids, type Assembly, type Member, type MemberCut, type MemberRole } from "@/lib/structures/members";
import type { StructureSpec, WallId } from "@/lib/structures/spec";

export type P2 = [number, number];

export interface DrawnMember {
  id: string;
  role: MemberRole;
  label: string;
  stock: string;
  /** One outline per convex part */
  polys: P2[][];
  /** Distance toward the viewer: nearer members draw last */
  depth: number;
}

export interface Drawing {
  members: DrawnMember[];
  /** Bounds of everything drawn */
  min: P2;
  max: P2;
}

// ── Projection ───────────────────────────────────────────────────────────

const cross2 = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Convex hull, counterclockwise (Andrew's monotone chain) */
export function convexHull(points: P2[]): P2[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const lower: P2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross2(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross2(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Members seen square-on: x along `u`, y along `v`, the viewer toward `toward` */
export function project(members: Member[], origin: Vec3, u: Vec3, v: Vec3, toward: Vec3): Drawing {
  const min: P2 = [Infinity, Infinity];
  const max: P2 = [-Infinity, -Infinity];
  const drawn = members.map((m) => {
    let depth = -Infinity;
    const polys = memberSolids(m).map((solid) => {
      const pts = solid.vertices.map((p): P2 => {
        const d = sub(p, origin);
        depth = Math.max(depth, dot(d, toward));
        const q: P2 = [dot(d, u), dot(d, v)];
        min[0] = Math.min(min[0], q[0]);
        min[1] = Math.min(min[1], q[1]);
        max[0] = Math.max(max[0], q[0]);
        max[1] = Math.max(max[1], q[1]);
        return q;
      });
      return convexHull(pts);
    });
    return { id: m.id, role: m.role, label: m.label, stock: m.stock, polys, depth };
  });
  drawn.sort((a, b) => a.depth - b.depth);
  return { members: drawn, min, max };
}

// ── Walls ────────────────────────────────────────────────────────────────

export interface WallElevation extends Drawing {
  wall: WallId;
  length: number;
  /** Top of the subfloor, where rough-opening heights are measured from */
  floorTop: number;
  studStock: string;
  studLength: number;
  spacing: number;
  verticals: WallVertical[];
  openings: OpeningFrame[];
}

/** One wall's framing from outside: s (its left end seen from outside) to the right, height up */
export function wallElevation(spec: StructureSpec, framing: FramingResult, wall: WallId): WallElevation | null {
  const frame = framing.walls.find((w) => w.id === wall);
  if (!frame) return null;
  const f = wallFrame(spec, wall);
  const outward: Vec3 = [-f.u[2], 0, f.u[0]];
  const own = framing.members.filter((m) => m.assembly === (`wall:${wall}` as Assembly));
  // Depth range of the wall's own framing, measured outward from its plane
  const depth = (m: Member) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of memberSolids(m)) for (const p of s.vertices) {
      const t = dot(sub(p, f.origin), outward);
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    return [lo, hi] as const;
  };
  let wLo = Infinity;
  let wHi = -Infinity;
  for (const m of own) {
    const [lo, hi] = depth(m);
    wLo = Math.min(wLo, lo);
    wHi = Math.max(wHi, hi);
  }
  // The end rafters that sit on this wall (a gable or the high side of a
  // lean-to), so its gable studs read against the roof line. Fly rafters
  // hang outside the wall and stay off.
  const onTop = framing.members.filter((m) => {
    if (m.assembly !== "roof" || m.role === "fly-rafter") return false;
    const [lo, hi] = depth(m);
    return lo >= wLo - 0.5 && hi <= wHi + 0.5;
  });
  const d = project([...own, ...onTop], f.origin, f.u, f.v, outward);
  return {
    ...d,
    wall,
    length: frame.length,
    floorTop: framing.floor.floorTop,
    studStock: frame.studStock,
    studLength: frame.studLength,
    spacing: spec.walls.spacing,
    verticals: frame.verticals,
    openings: frame.openings,
  };
}

// ── Floor ────────────────────────────────────────────────────────────────

/** Foundation and floor framing from above: x to the right, the front wall at the bottom */
export function floorFramingPlan(framing: FramingResult): Drawing {
  const members = framing.members.filter((m) => m.assembly === "foundation" || m.assembly === "floor");
  // y up the page is -z (toward the back); looking down from above
  return project(members, [0, 0, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]);
}

// ── Roof ─────────────────────────────────────────────────────────────────

/**
 * A slice across the building at one rafter pair, seen from the front:
 * everything that crosses that line (rafters, ties, the ridge's end, the
 * wall plates, floor and skids), so the roof's geometry reads with its
 * supports.
 */
export function roofSection(framing: FramingResult): (Drawing & { z: number }) | null {
  const zs = framing.roof?.rafterZ ?? [];
  if (zs.length === 0) return null;
  // An inside pair, clear of the gable end's fly rafters and ladder blocks
  const z = zs[Math.min(zs.length - 1, Math.max(1, Math.floor(zs.length / 2)))];
  const within = (m: Member) => {
    const solids = memberSolids(m);
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of solids) for (const p of s.vertices) {
      lo = Math.min(lo, p[2]);
      hi = Math.max(hi, p[2]);
    }
    return lo <= z + 0.5 && hi >= z - 0.5;
  };
  const keep = new Set<Assembly>(["foundation", "floor", "roof", "loft", "wall:left", "wall:right", "wall:front", "wall:back"]);
  const members = framing.members.filter((m) => keep.has(m.assembly) && within(m));
  return { ...project(members, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]), z };
}

// ── Cut list ─────────────────────────────────────────────────────────────

/** How the cut list groups pieces: the order the build goes */
export const CUT_GROUPS: { id: string; label: string; assemblies: (a: Assembly) => boolean }[] = [
  { id: "foundation", label: "Foundation", assemblies: (a) => a === "foundation" },
  { id: "floor", label: "Floor", assemblies: (a) => a === "floor" },
  { id: "walls", label: "Walls", assemblies: (a) => a.startsWith("wall:") },
  { id: "roof", label: "Roof", assemblies: (a) => a === "roof" },
  { id: "loft", label: "Loft and ramp", assemblies: (a) => a === "loft" || a === "ramp" },
  { id: "doors", label: "Site-built doors", assemblies: (a) => a.startsWith("door:") },
  { id: "coop", label: "Coop fittings", assemblies: (a) => a === "coop" },
  { id: "run", label: "Run", assemblies: (a) => a === "run" },
];

export interface CutRow {
  /** A, B, … Z, AA, AB… */
  mark: string;
  group: string;
  label: string;
  stock: string;
  /** To the nearest 1/16" */
  length: number;
  qty: number;
  cut: MemberCut;
  /** Member ids, for the 3D guide to light up */
  ids: string[];
}

export const markFor = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : markFor(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

const cutKey = (c: MemberCut) => (c.kind === "angle" ? `a${c.ends}:${c.degrees.toFixed(1)}:${(c.degrees2 ?? c.degrees).toFixed(1)}` : c.kind === "rafter" ? `r:${c.pattern}` : "sq");

/** Every framing piece, alike ones together (same group, stock, name, length and cut), longest first in each group */
export function cutList(members: Member[]): CutRow[] {
  const rows: CutRow[] = [];
  for (const g of CUT_GROUPS) {
    const byKey = new Map<string, Omit<CutRow, "mark">>();
    for (const m of members) {
      if (!g.assemblies(m.assembly)) continue;
      const length = Math.round(m.length * 16) / 16;
      const key = `${m.stock}|${m.label}|${length}|${cutKey(m.cut)}`;
      const row = byKey.get(key);
      if (row) {
        row.qty += 1;
        row.ids.push(m.id);
      } else byKey.set(key, { group: g.id, label: m.label, stock: m.stock, length, qty: 1, cut: m.cut, ids: [m.id] });
    }
    rows.push(...[...byKey.values()].sort((a, b) => a.stock.localeCompare(b.stock) || b.length - a.length).map((r) => ({ ...r, mark: "" })));
  }
  return rows.map((r, i) => ({ ...r, mark: markFor(i) }));
}

/** How a cut reads in the list */
export function cutText(c: MemberCut): string {
  if (c.kind === "square") return "Square";
  if (c.kind === "rafter") return c.pattern === "fly" ? "Fly rafter pattern" : "Rafter pattern";
  const a = `${Math.round(c.degrees * 10) / 10}°`;
  if (c.degrees2 !== undefined && c.degrees2 !== c.degrees) return `${a} and ${Math.round(c.degrees2 * 10) / 10}°`;
  return c.ends === 2 ? `${a} both ends` : `${a} one end`;
}

// ── Three-quarter view ───────────────────────────────────────────────────

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const crossV = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The whole frame from the front-left corner and above, the way the 3D view
 * opens: for the build steps, where each step's pieces stand out against
 * what's already built. Nearer members draw over farther ones.
 */
export function threeQuarter(members: Member[]): Drawing {
  const toward = unit([-0.9, 0.75, 1]);
  const u = unit(crossV([0, 1, 0], toward));
  const v = unit(crossV(toward, u));
  return project(members, [0, 0, 0], u, v, toward);
}

// ── Sheet numbers ────────────────────────────────────────────────────────

/** The order the plans draw the walls in, one a sheet from S2 */
export const WALL_SHEET_ORDER: WallId[] = ["front", "back", "left", "right"];

/**
 * The plans' sheet code for each wall and for the roof, as the plans PDF
 * numbers them: S1 the floor framing, then a sheet per wall the frame has,
 * then the roof. The build guide names the same sheets.
 */
export function sheetCodes(framing: FramingResult): { walls: Map<WallId, string>; roof?: string } {
  let n = 2;
  const walls = new Map<WallId, string>();
  for (const w of WALL_SHEET_ORDER) if (framing.walls.some((f) => f.id === w)) walls.set(w, `S${n++}`);
  return { walls, roof: framing.roof && (framing.roof.rafterZ?.length ?? 0) > 0 ? `S${n}` : undefined };
}

/** The sheet a build step points to ("S1", a wall's or the roof's), resolved */
export function stepSheet(sheet: string | undefined, codes: ReturnType<typeof sheetCodes>): string | undefined {
  if (!sheet) return undefined;
  if (sheet.startsWith("wall:")) return codes.walls.get(sheet.slice(5) as WallId);
  if (sheet === "roof") return codes.roof;
  return sheet;
}
