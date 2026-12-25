// ═══════════════════════════════════════════════════════════════════════════
// Sloped ceilings — fit racks under a ceiling that isn't flat.
//
// A rack is a rectangle, so under a slope one rack can only be as tall as the
// ceiling at its low end. Instead the wall is split into racks that stand side
// by side and step down with the ceiling. Each section is an ordinary rack:
// it is priced, cut and built like any other unit.
// ═══════════════════════════════════════════════════════════════════════════

export type CeilingShape =
  /** One end of the wall is lower (shed roof, stairs) */
  | "one-side"
  /** Both ends are lower than the middle (gable end) */
  | "peak"
  /** Slopes toward or away from the wall: one height, at the lowest point over the racks */
  | "front-back";

/** What the customer measures, in inches, facing the wall. */
export interface SlopedWall {
  shape: CeilingShape;
  widthIn: number;
  /** Ceiling height at the left end (front-back: the lowest point over the racks) */
  leftIn: number;
  /** Ceiling height at the right end (unused for front-back) */
  rightIn?: number;
  /** one-side: how much of the wall, from the taller end, is flat before it slopes */
  flatIn?: number;
  /** peak: ceiling height at the highest point */
  peakIn?: number;
  /** peak: distance from the left end to the peak (default: the middle) */
  peakFromLeftIn?: number;
}

export interface CeilingPoint {
  x: number;
  y: number;
}

/** One rack of a stepped fit; `x` is its left edge from the left end of the wall. */
export interface CeilingSection {
  cols: number;
  rows: number;
  x: number;
  widthIn: number;
  heightIn: number;
}

/**
 * Space kept between the top of every rack and the ceiling above it, flat
 * or sloped. Ceilings and floors are never quite true and a slope is hard to
 * measure, so a rack that only just clears on paper hits the real ceiling.
 */
export const CEILING_CLEARANCE_IN = 2;

export const SLOPED_WALL_MAX_WIDTH = 600;
const MAX_HEIGHT = 360;
/** Layout grid. Every rack width is a multiple of 1/4". */
const GRID = 0.25;

const isLength = (n: number | undefined, min: number, max: number): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;

/**
 * The ceiling as points from left to right, or what's wrong with the
 * measurements. Every profile is concave (it never dips in the middle), which
 * the fit below relies on.
 */
export function ceilingProfile(wall: SlopedWall): { points: CeilingPoint[] } | { error: string } {
  const { shape, widthIn: w, leftIn: l } = wall;
  if (!isLength(w, 1, SLOPED_WALL_MAX_WIDTH)) return { error: "Enter the wall's width in inches." };

  if (shape === "front-back") {
    if (!isLength(l, 1, MAX_HEIGHT)) return { error: "Enter the lowest ceiling height over the racks in inches." };
    return { points: [{ x: 0, y: l }, { x: w, y: l }] };
  }

  const r = wall.rightIn;
  // 0 is a real height: the ceiling can come all the way down to the floor
  if (!isLength(l, 0, MAX_HEIGHT) || !isLength(r, 0, MAX_HEIGHT)) {
    return { error: "Enter the ceiling height at both ends in inches." };
  }

  if (shape === "peak") {
    const p = wall.peakIn;
    if (!isLength(p, 1, MAX_HEIGHT)) return { error: "Enter the height at the peak in inches." };
    if (p < l || p < r) return { error: "The peak should be the highest point of the ceiling." };
    const px = wall.peakFromLeftIn ?? w / 2;
    if (!(px > 0 && px < w)) return { error: "The peak should be between the two ends of the wall." };
    return { points: [{ x: 0, y: l }, { x: px, y: p }, { x: w, y: r }] };
  }

  const flat = wall.flatIn ?? 0;
  if (!(flat >= 0 && flat < w)) return { error: "The flat part should be shorter than the wall." };
  const points: CeilingPoint[] = [{ x: 0, y: l }, { x: w, y: r }];
  if (flat > 0) points.splice(1, 0, l >= r ? { x: flat, y: l } : { x: w - flat, y: r });
  return { points };
}

/** Ceiling height at a distance from the left end of the wall. */
export function ceilingAt(points: CeilingPoint[], x: number): number {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return points[points.length - 1].y;
}

// Most totes wins, but every extra rack has to earn its place by holding at
// least two more totes than the wall would without it.
const SLOT_SCORE = 100;
const SECTION_COST = 150;

/**
 * The racks that hold the most totes under the ceiling, with
 * CEILING_CLEARANCE_IN to spare at their lowest corner, left to right, pushed
 * together around the tallest one. Empty when not even one tote fits.
 */
export function fitUnderCeiling(
  points: CeilingPoint[],
  rack: {
    maxCols: number;
    maxRows: number;
    /** Outside width of a rack this many totes wide */
    widthOf: (cols: number) => number;
    /** Overall height of a rack this many totes tall */
    heightOf: (rows: number) => number;
    /** Most racks the row may have (no limit by default) */
    maxSections?: number;
  },
): CeilingSection[] {
  // Too many racks: make each one harder to justify until the row is short enough
  const limit = Math.max(1, rack.maxSections ?? Infinity);
  let sections = layOut(points, rack, SECTION_COST);
  for (let cost = SECTION_COST + SLOT_SCORE; sections.length > limit; cost += SLOT_SCORE) sections = layOut(points, rack, cost);
  return sections;
}

function layOut(points: CeilingPoint[], rack: Parameters<typeof fitUnderCeiling>[1], sectionCost: number): CeilingSection[] {
  const steps = Math.floor(points[points.length - 1].x / GRID + 1e-9);
  const heights = Array.from({ length: rack.maxRows }, (_, i) => rack.heightOf(i + 1));
  const rowsAt: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const h = ceilingAt(points, i * GRID);
    let rows = 0;
    while (rows < rack.maxRows && heights[rows] + CEILING_CLEARANCE_IN <= h + 1e-6) rows++;
    rowsAt.push(rows);
  }
  const widths = Array.from({ length: rack.maxCols }, (_, i) => Math.ceil(rack.widthOf(i + 1) / GRID - 1e-9));

  // best[i] = best score using the first i grid steps of the wall
  const best = new Array<number>(steps + 1).fill(0);
  const pick = new Array<{ cols: number; rows: number } | null>(steps + 1).fill(null);
  let single: { end: number; cols: number; rows: number } | null = null;
  for (let i = 1; i <= steps; i++) {
    best[i] = best[i - 1];
    for (let cols = 1; cols <= rack.maxCols; cols++) {
      const start = i - widths[cols - 1];
      if (start < 0) break;
      // The ceiling never dips in the middle, so a rack's ends decide
      const rows = Math.min(rowsAt[start], rowsAt[i]);
      if (rows < 1) continue;
      if (!single || cols * rows > single.cols * single.rows) single = { end: i, cols, rows };
      // +cols: between equal fits, the wider (lower) rack
      const score = best[start] + cols * rows * SLOT_SCORE + cols - sectionCost;
      if (score > best[i]) {
        best[i] = score;
        pick[i] = { cols, rows };
      }
    }
  }

  const section = (end: number, cols: number, rows: number): CeilingSection => ({
    cols,
    rows,
    x: (end - widths[cols - 1]) * GRID,
    widthIn: rack.widthOf(cols),
    heightIn: rack.heightOf(rows),
  });
  const sections: CeilingSection[] = [];
  for (let i = steps; i > 0; ) {
    const p = pick[i];
    if (!p) {
      i--;
      continue;
    }
    sections.unshift(section(i, p.cols, p.rows));
    i -= widths[p.cols - 1];
  }
  if (sections.length === 0) return single ? [section(single.end, single.cols, single.rows)] : [];

  // Close the gaps toward the tallest rack: under a concave ceiling, moving
  // toward a taller rack never costs headroom.
  const tallest = sections.reduce((t, s, i) => (s.rows > sections[t].rows ? i : t), 0);
  for (let i = tallest - 1; i >= 0; i--) sections[i].x = sections[i + 1].x - sections[i].widthIn;
  for (let i = tallest + 1; i < sections.length; i++) sections[i].x = sections[i - 1].x + sections[i - 1].widthIn;
  return sections;
}

/** "2×5 + 2×4 + 1×2" */
export function sectionsLabel(sections: Pick<CeilingSection, "cols" | "rows">[]): string {
  return sections.map((s) => `${s.cols}×${s.rows}`).join(" + ");
}

/** The measurement form as typed (text inputs). */
export interface SlopedWallForm {
  shape: CeilingShape;
  width: string;
  left: string;
  right: string;
  flat: string;
  peak: string;
  peakFromLeft: string;
}

export const EMPTY_SLOPED_WALL: SlopedWallForm = {
  shape: "one-side",
  width: "",
  left: "",
  right: "",
  flat: "",
  peak: "",
  peakFromLeft: "",
};

export function slopedWallFromForm(f: SlopedWallForm): SlopedWall {
  const need = (s: string) => parseFloat(s);
  const optional = (s: string) => (s.trim() ? parseFloat(s) : undefined);
  const wall: SlopedWall = { shape: f.shape, widthIn: need(f.width), leftIn: need(f.left) };
  if (f.shape === "one-side") return { ...wall, rightIn: need(f.right), flatIn: optional(f.flat) };
  if (f.shape === "peak") return { ...wall, rightIn: need(f.right), peakIn: need(f.peak), peakFromLeftIn: optional(f.peakFromLeft) };
  return wall;
}
