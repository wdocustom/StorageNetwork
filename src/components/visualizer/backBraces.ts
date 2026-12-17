/**
 * Back-brace layout for 2×4-rail and Mini racks.
 *
 * A brace is an uncut rail piece (square ends) laid flat on the back face at a
 * shallow angle — never a 45° knee brace. Where it fits, each corner brace
 * starts on the plate in the bay next to the end bay, crosses the first inside
 * upright just above the plate and finishes flush with the outside edge of the
 * end upright: three members, four screws (1 plate, 2 crossed upright, 1 end
 * upright). Every screw is placed on wood, clear of the member's edges.
 *
 * Coordinates are back-face inches: x from the first upright's center, y from
 * the bottom plate's center.
 */

export interface BracePoint {
  x: number;
  y: number;
}

/** A brace's centerline (end 1 → end 2) and the screws through it. */
export interface BraceSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  screws: BracePoint[];
}

/**
 * "crossing": plate in the next bay → across the first inside upright → end upright.
 * "diagonal": short frames — bottom plate → across an inside upright → top plate.
 * "bay": no inside upright to cross — plate → end upright inside the end bay.
 */
export type BraceStyle = "crossing" | "diagonal" | "bay";

export interface BraceLayoutSpec {
  /** Upright center to upright center */
  pitch: number;
  cols: number;
  /** Bottom plate center to top plate center */
  span: number;
  /** One rail piece — the longest a brace can be */
  maxLength: number;
  /** Brace face width (the strip's height as a rail) */
  face: number;
  /** Upright and plate width on the back face */
  member: number;
}

export interface BraceLayout {
  style: BraceStyle;
  /** Square-cut length, end to end */
  length: number;
  /** Brace angle off the plates, degrees */
  angle: number;
  segments: BraceSegment[];
  /** Builder's marks: where the brace sits, in inches (1/4" rounded by callers) */
  marks: {
    /** crossing/bay: height of the brace's low outside corner above the plate's inside edge, on the end upright */
    uprightRise?: number;
    /** crossing: how far the brace's plate end runs past the crossed upright's far face */
    pastUpright?: number;
  };
  /** Screws per brace on each member, in the order the text names them */
  screwPlan: { member: "plate" | "crossed" | "end" | "top"; count: number }[];
}

interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const DEG = Math.PI / 180;

/** Distance from p to the nearest edge of r (negative = outside). */
function clearance(r: Rect, x: number, y: number): number {
  return Math.min(x - r.x0, r.x1 - x, y - r.y0, r.y1 - y);
}

interface Brace {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** The four corners of a square-cut brace of width 2·hw. */
function corners(b: Brace, hw: number): BracePoint[] {
  const L = Math.hypot(b.bx - b.ax, b.by - b.ay);
  const nx = -(b.by - b.ay) / L;
  const ny = (b.bx - b.ax) / L;
  return [
    { x: b.ax + nx * hw, y: b.ay + ny * hw },
    { x: b.ax - nx * hw, y: b.ay - ny * hw },
    { x: b.bx + nx * hw, y: b.by + ny * hw },
    { x: b.bx - nx * hw, y: b.by - ny * hw },
  ];
}

/**
 * Best screw spots on `target` through brace `b`: `count` points on the brace
 * (clear of its edges and ends) and on the member, as far from the member's
 * edges as they can be, and at least `spacing` apart. Returns the points and
 * their worst clearance.
 */
function placeOn(
  b: Brace,
  hw: number,
  target: Rect,
  count: number,
  margins: { edge: number; end: number; spacing: number },
): { pts: BracePoint[]; clear: number } | null {
  const L = Math.hypot(b.bx - b.ax, b.by - b.ay);
  const ux = (b.bx - b.ax) / L;
  const uy = (b.by - b.ay) / L;
  const tMax = hw - margins.edge;
  const cands: { x: number; y: number; c: number }[] = [];
  const ds = 0.1;
  for (let s = margins.end; s <= L - margins.end + 1e-9; s += ds) {
    const cx = b.ax + ux * s;
    const cy = b.ay + uy * s;
    // Skip stretches nowhere near the member
    if (cx < target.x0 - 2 || cx > target.x1 + 2 || cy < target.y0 - 2 || cy > target.y1 + 2) continue;
    for (let t = -tMax; t <= tMax + 1e-9; t += tMax / 3) {
      const x = cx - uy * t;
      const y = cy + ux * t;
      const c = clearance(target, x, y);
      if (c > 0) cands.push({ x, y, c });
    }
  }
  if (cands.length < count) return null;
  cands.sort((p, q) => q.c - p.c);
  if (count === 1) return { pts: [{ x: cands[0].x, y: cands[0].y }], clear: cands[0].c };
  const top = cands.slice(0, 60);
  let best: { pts: BracePoint[]; clear: number; gap: number } | null = null;
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const gap = Math.hypot(top[i].x - top[j].x, top[i].y - top[j].y);
      if (gap < margins.spacing) continue;
      const c = Math.min(top[i].c, top[j].c);
      if (!best || c > best.clear + 1e-6 || (c > best.clear - 1e-6 && gap > best.gap)) {
        best = { pts: [{ x: top[i].x, y: top[i].y }, { x: top[j].x, y: top[j].y }], clear: c, gap };
      }
    }
  }
  return best ? { pts: best.pts, clear: best.clear } : null;
}

interface Candidate {
  brace: Brace;
  screws: BracePoint[];
  clear: number;
  angle: number;
  length: number;
  marks: BraceLayout["marks"];
}

/** Worst screw clearance worth building — a #9 needs wood around it. */
const MIN_CLEAR = 0.3;
/** Angle the search leans toward when several work equally well. */
const PREFERRED_ANGLE = 30;
const GOOD_CLEAR = 0.45;
/** Shallower than this a crossing brace does little — short frames go plate to plate instead. */
const MIN_CROSSING_ANGLE = 20;

function pick(cands: Candidate[]): Candidate | null {
  if (!cands.length) return null;
  // Longest piece first (uncut beats cut), then screws well on the wood, then
  // a comfortable angle.
  const longest = Math.max(...cands.map((c) => c.length));
  const pool = cands.filter((c) => c.length >= longest - 1e-9);
  // Past GOOD_CLEAR every spot is solidly on the wood — let the angle decide
  const bestClear = Math.max(...pool.map((c) => c.clear));
  const good = pool.filter((c) => c.clear >= Math.min(bestClear - 0.05, GOOD_CLEAR));
  good.sort((p, q) => Math.abs(p.angle - PREFERRED_ANGLE) - Math.abs(q.angle - PREFERRED_ANGLE));
  return good[0];
}

function lengthsDown(max: number, min: number): number[] {
  const out: number[] = [];
  const first = Math.floor(max * 4 + 1e-9) / 4;
  for (let l = first; l >= min - 1e-9; l -= 0.25) out.push(l);
  return out;
}

/**
 * Canonical corner brace at the bottom-left corner: the high end flush with
 * the outside edge of the first upright, the low end on the bottom plate.
 * `cross` = it must cross the second upright and land in the next bay.
 */
function cornerBrace(spec: BraceLayoutSpec, cross: boolean): Candidate | null {
  const { pitch: P, span: d, face, member: m } = spec;
  const hw = face / 2;
  const half = m / 2;
  const margins = marginsFor(face);
  const endUp: Rect = { x0: -half, x1: half, y0: half, y1: d - half };
  const nextUp: Rect = { x0: P - half, x1: P + half, y0: half, y1: d - half };
  const plate: Rect = { x0: -half, x1: spec.cols * P + half, y0: -half, y1: half };
  const lengths = cross ? [Math.floor(spec.maxLength * 4 + 1e-9) / 4] : lengthsDown(spec.maxLength, Math.min(spec.maxLength, 8));
  for (const length of lengths) {
    const found: Candidate[] = [];
    for (let deg = cross ? MIN_CROSSING_ANGLE : 8; deg <= 60; deg += 0.5) {
      const th = deg * DEG;
      const s = Math.sin(th);
      const c = Math.cos(th);
      // Low end on the plate centerline (lifted only if its corner would hang below the plate)
      const ay = Math.max(0, hw * c - half);
      const by = ay + length * s;
      const bx = -half + hw * s; // outside corner flush with the upright's outside edge
      const ax = bx + length * c;
      const brace: Brace = { ax, ay, bx, by };
      const cs = corners(brace, hw);
      // Top and bottom braces share the end upright: keep 1" between them
      if (Math.max(...cs.map((p) => p.y)) > (d - 1) / 2) continue;
      if (Math.min(...cs.map((p) => p.y)) < -half - 1e-6) continue;
      const farX = Math.max(...cs.map((p) => p.x));
      if (cross) {
        // Lands in the next bay, clear of the upright after it
        if (Math.min(ax - hw * s, ax + hw * s) < P + half + 0.75) continue;
        if (farX > 2 * P - half - 0.25) continue;
      } else if (farX > P - half - 0.25) continue; // stays inside the end bay
      const parts: { pts: BracePoint[]; clear: number }[] = [];
      const plateSpot = placeOn(brace, hw, cross ? { ...plate, x0: P + half } : plate, cross ? 1 : 2, margins);
      if (!plateSpot) continue;
      parts.push(plateSpot);
      if (cross) {
        const mid = placeOn(brace, hw, nextUp, 2, margins);
        if (!mid) continue;
        parts.push(mid);
      }
      const endSpot = placeOn(brace, hw, endUp, cross ? 1 : 2, margins);
      if (!endSpot) continue;
      parts.push(endSpot);
      const clear = Math.min(...parts.map((p) => p.clear));
      if (clear < MIN_CLEAR) continue;
      const lowOutside = cs.filter((p) => Math.abs(p.x + half) < 0.02).map((p) => p.y);
      found.push({
        brace,
        screws: parts.flatMap((p) => p.pts),
        clear,
        angle: deg,
        length,
        marks: {
          uprightRise: (lowOutside.length ? Math.min(...lowOutside) : by) - half,
          pastUpright: cross ? farX - (P + half) : undefined,
        },
      });
    }
    const best = pick(found);
    if (best) return best;
  }
  return null;
}

/**
 * Canonical plate-to-plate brace for short frames: low end on the bottom plate
 * in the end bay, crossing the second upright at mid-height, high end on the
 * top plate in the next bay.
 */
function diagonalBrace(spec: BraceLayoutSpec): Candidate | null {
  const { pitch: P, span: d, face, member: m } = spec;
  const hw = face / 2;
  const half = m / 2;
  const margins = marginsFor(face);
  const nextUp: Rect = { x0: P - half, x1: P + half, y0: half, y1: d - half };
  const bottom: Rect = { x0: -half, x1: spec.cols * P + half, y0: -half, y1: half };
  const top: Rect = { x0: -half, x1: spec.cols * P + half, y0: d - half, y1: d + half };
  const length = Math.floor(spec.maxLength * 4 + 1e-9) / 4;
  for (let lift = 0; lift <= 0.5; lift += 0.05) {
    const rise = d - 2 * lift;
    if (rise >= length) return null;
    const run = Math.sqrt(length * length - rise * rise);
    const brace: Brace = { ax: P - run / 2, ay: lift, bx: P + run / 2, by: d - lift };
    const cs = corners(brace, hw);
    if (Math.min(...cs.map((p) => p.y)) < -half - 1e-6 || Math.max(...cs.map((p) => p.y)) > d + half + 1e-6) continue;
    // Both ends stay off the uprights on either side
    if (Math.min(...cs.map((p) => p.x)) < half + 0.25 || Math.max(...cs.map((p) => p.x)) > 2 * P - half - 0.25) return null;
    const lo = placeOn(brace, hw, bottom, 1, margins);
    const mid = placeOn(brace, hw, nextUp, 2, margins);
    const hi = placeOn(brace, hw, top, 1, margins);
    if (!lo || !mid || !hi) continue;
    const clear = Math.min(lo.clear, mid.clear, hi.clear);
    if (clear < MIN_CLEAR) continue;
    return {
      brace,
      screws: [...lo.pts, ...mid.pts, ...hi.pts],
      clear,
      angle: Math.atan2(rise, run) / DEG,
      length,
      marks: {},
    };
  }
  return null;
}

function marginsFor(face: number) {
  // 2×4 strip: stay 3/4" in from the ends; 1-1/4" plywood: 1/2"
  const big = face >= 1.5;
  return { edge: big ? 0.3 : 0.25, end: big ? 0.75 : 0.5, spacing: big ? 0.75 : 0.6 };
}

type Xf = (p: BracePoint) => BracePoint;

function place(c: Candidate, xf: Xf): BraceSegment {
  const a = xf({ x: c.brace.ax, y: c.brace.ay });
  const b = xf({ x: c.brace.bx, y: c.brace.by });
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, screws: c.screws.map(xf) };
}

const cache = new Map<string, BraceLayout>();

export function layoutBackBraces(spec: BraceLayoutSpec): BraceLayout {
  const key = JSON.stringify(spec);
  const hit = cache.get(key);
  if (hit) return hit;
  const out = solve(spec);
  cache.set(key, out);
  return out;
}

function solve(spec: BraceLayoutSpec): BraceLayout {
  const { pitch: P, cols, span: d } = spec;
  const w = cols * P;
  const id: Xf = (p) => p;
  const flipX: Xf = (p) => ({ x: w - p.x, y: p.y });
  const flipY: Xf = (p) => ({ x: p.x, y: d - p.y });
  const flipXY: Xf = (p) => ({ x: w - p.x, y: d - p.y });
  const shift = (dx: number, f: Xf = id): Xf => (p) => {
    const q = f(p);
    return { x: q.x + dx, y: q.y };
  };
  const mid = Math.floor(cols / 2) * P;
  const wide = cols > 4;
  const out = (style: BraceStyle, c: Candidate, xfs: Xf[], screwPlan: BraceLayout["screwPlan"]): BraceLayout => ({
    style,
    length: c.length,
    angle: Math.round(c.angle),
    segments: xfs.map((f) => place(c, f)),
    marks: c.marks,
    screwPlan,
  });

  if (cols >= 2) {
    const cross = cornerBrace(spec, true);
    if (cross) {
      const plan: BraceLayout["screwPlan"] = [
        { member: "plate", count: 1 },
        { member: "crossed", count: 2 },
        { member: "end", count: 1 },
      ];
      // Two uprights: both ends would cross the middle one — brace opposite corners
      if (cols === 2) return out("crossing", cross, [id, flipXY], plan);
      const xfs = [id, flipX, flipY, flipXY];
      if (wide) xfs.push(shift(mid), shift(mid, flipY));
      return out("crossing", cross, xfs, plan);
    }
    const diag = diagonalBrace(spec);
    if (diag) {
      const plan: BraceLayout["screwPlan"] = [
        { member: "plate", count: 1 },
        { member: "crossed", count: 2 },
        { member: "top", count: 1 },
      ];
      // Turned end for end at the far end (a mirror would meet it in a 3-bay frame)
      const xfs = cols === 2 ? [id] : [id, flipXY];
      if (wide) xfs.push(shift(mid));
      return out("diagonal", diag, xfs, plan);
    }
  }
  const plan: BraceLayout["screwPlan"] = [
    { member: "plate", count: 2 },
    { member: "end", count: 2 },
  ];
  const bay = cornerBrace(spec, false);
  if (bay) {
    // One bay: the two ends would meet on the plate — brace opposite corners
    if (cols === 1) return out("bay", bay, [id, flipXY], plan);
    const xfs = [id, flipX, flipY, flipXY];
    if (wide) xfs.push(shift(mid), shift(mid, flipY));
    return out("bay", bay, xfs, plan);
  }
  // Nothing fits cleanly (shouldn't happen for real sizes): a short brace at two corners
  const length = Math.max(4, Math.floor(Math.min(spec.maxLength, d / 2) * 4) / 4);
  const l = length / Math.SQRT2;
  const seg: Candidate = {
    brace: { ax: l, ay: 0, bx: 0, by: l },
    screws: [
      { x: l - 0.5, y: 0 },
      { x: l - 1.5, y: 0 },
      { x: 0, y: l - 0.5 },
      { x: 0, y: l - 1.5 },
    ],
    clear: 0,
    angle: 45,
    length,
    marks: {},
  };
  return out("bay", seg, [id, flipXY], plan);
}
