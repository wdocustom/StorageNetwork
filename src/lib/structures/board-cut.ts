// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — an angled board as it's marked: the outline on the face the
// angle crosses, each end's angle off square, the long and short edges, and
// the marking steps. Read from the member's own outline (members.ts), so it
// is the piece the 3D view and the cut list show. The guide draws it.
//
// Server-only: the guide gets the marked boards as data.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { formatFeetInches } from "@/lib/builder/units";
import { convexHull } from "@/lib/structures/drawings";
import type { Member } from "@/lib/structures/members";

type P = [number, number];

const ft = (n: number) => formatFeetInches(Math.round(n * 16) / 16);
const deg = (d: number) => `${Math.round(d * 10) / 10}°`;

export interface BoardEnd {
  side: "left" | "right";
  /** Off square, as a speed square reads it; 0 for a square end */
  degrees: number;
  /** The end's cut edge, top point then bottom point */
  edge: [P, P];
}

export interface BoardCut {
  /** The outline in board coordinates: x along the length from the left end, y across from the bottom edge */
  outline: P[];
  length: number;
  /** Across the face drawn */
  width: number;
  /** Which face the angles are drawn on: the wide face or the narrow edge, and its size */
  face: { name: "face" | "edge"; size: number };
  top: { from: number; to: number };
  bottom: { from: number; to: number };
  ends: [BoardEnd, BoardEnd];
  /** How to mark and cut it, in order */
  steps: string[];
}

/** The angled board's outline and marking, or null for a square or rafter-pattern piece */
export function boardCut(m: Member): BoardCut | null {
  if (m.cut.kind !== "angle") return null;
  const across = m.profilePlane === "xy" ? m.thickness : m.width;
  const pts: P[] = m.profile ? m.profile.flat().map(([a, b]) => [a, b]) : [];
  if (pts.length < 3) return null;
  const hull = convexHull(pts);
  const xs = hull.map((p) => p[0]);
  const ys = hull.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const outline: P[] = hull.map(([a, b]) => [a - x0, b - y0]);
  const length = Math.max(...xs) - x0;
  const width = Math.max(...ys) - y0;

  const extent = (y: number) => {
    const on = outline.filter((p) => Math.abs(p[1] - y) < 1e-3).map((p) => p[0]);
    return { from: Math.min(...on), to: Math.max(...on) };
  };
  const top = extent(width);
  const bottom = extent(0);

  const end = (side: "left" | "right"): BoardEnd => {
    const t = side === "left" ? top.from : top.to;
    const b = side === "left" ? bottom.from : bottom.to;
    const edge: [P, P] = [
      [t, width],
      [b, 0],
    ];
    return { side, degrees: (Math.atan2(Math.abs(t - b), width) * 180) / Math.PI, edge };
  };
  const ends: [BoardEnd, BoardEnd] = [end("left"), end("right")];

  const topLen = top.to - top.from;
  const botLen = bottom.to - bottom.from;
  const long = Math.max(topLen, botLen);
  const short = Math.min(topLen, botLen);
  const [l, r] = ends.map((e) => e.degrees > 0.05);
  const steps: string[] = [];
  if (l && r && long - short > 1 / 32) {
    steps.push(
      `Cut one end at ${deg(ends[0].degrees)}.`,
      `From the long point of that cut, measure ${ft(long)} along the long edge and mark it.`,
      `Set the square at ${deg(ends[1].degrees)} slanting the other way and cut through the mark. The short edge should measure ${ft(short)}.`,
    );
  } else if (l && r) {
    steps.push(`Cut one end at ${deg(ends[0].degrees)}.`, `Measure ${ft(long)} along either edge from that cut and cut again at ${deg(ends[1].degrees)}, parallel to the first cut.`);
  } else {
    const angled = l ? ends[0] : ends[1];
    steps.push(
      "Cut the square end first.",
      `From it, measure ${ft(long)} along the long edge and ${ft(short)} along the short edge, and join the two marks: that line is ${deg(angled.degrees)} off square. Cut on it.`,
    );
  }
  return { outline, length, width, face: { name: m.profilePlane === "xy" ? "edge" : "face", size: Math.round(across * 16) / 16 }, top, bottom, ends, steps };
}
