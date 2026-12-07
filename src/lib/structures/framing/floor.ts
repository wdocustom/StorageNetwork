// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — skids and floor frame
//
//   • Joists run across the short dimension, on layout from the back (or
//     left) edge so 4×8 subfloor seams land on joist centers.
//   • Doubled rim joists cap the joist ends (on the long sides); a single
//     band joist closes each end.
//   • Treated skids run under the joists, across them. The outer skids sit
//     flush with the floor's edges (no joist cantilever); interior skids
//     are evenly spaced. Joist clear span is skid face to skid face, the way
//     the span tables measure it.
//   • 'auto' joist size and skid count: the smallest joist from 2×6 up,
//     then the fewest skids, that the floor table allows.
//   • Mid-span blocking in any bay over BLOCKING_OVER.
//
// Treated stock throughout (near grade).
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, lumberStock, requireStock, longestLength, type Nominal } from "@/lib/structures/catalog";
import type { Vec3 } from "@/lib/structures/geometry";
import { boxMember, type Member } from "@/lib/structures/members";
import { BLOCKING_OVER } from "@/lib/structures/rules/framing";
import { DESIGN_BASIS, maxSpan } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";
import type { FloorInfo, Framed } from "@/lib/structures/framing/types";

const SUBFLOOR_THICKNESS: Record<StructureSpec["floor"]["subfloor"], number> = {
  "ply-3/4-tg": requireStock("ply-23/32-tg").thickness,
  "ply-5/8": requireStock("ply-19/32").thickness,
  none: 0,
};

const JOIST_SIZES: Nominal[] = ["2x6", "2x8", "2x10", "2x12"];
const MAX_AUTO_SKIDS = 6;
const PLY = 1.5;

/** Skid layout across a floor `across` inches wide: centers (from one edge) and the clear span between them. */
function skidLayout(across: number, count: number, skidWidth: number): { centers: number[]; clear: number } {
  const pitch = (across - skidWidth) / (count - 1);
  return {
    centers: Array.from({ length: count }, (_, i) => skidWidth / 2 + i * pitch),
    clear: pitch - skidWidth,
  };
}

export function frameFloor(spec: StructureSpec): Framed & { info: FloorInfo } {
  const issues: Framed["issues"] = [];
  const members: Member[] = [];
  const W = spec.width;
  const D = spec.depth;
  const joistsAlong: "x" | "z" = W <= D ? "x" : "z";
  const A = joistsAlong === "x" ? W : D; // along the joists
  const B = joistsAlong === "x" ? D : W; // along the layout
  const spacing = spec.floor.spacing;

  const skidStock = requireStock(lumberStock(spec.foundation.skid, true));
  const skidWidth = skidStock.width; // laid flat
  const skidHeight = skidStock.thickness;

  // ── Size the joists and skids ─────────────────────────────────────────
  const sizes = spec.floor.joist === "auto" ? JOIST_SIZES : [spec.floor.joist];
  const counts =
    spec.foundation.skidCount === "auto"
      ? Array.from({ length: MAX_AUTO_SKIDS - 1 }, (_, i) => i + 2)
      : [spec.foundation.skidCount];
  let chosen: { joist: Nominal; count: number; limit: number | null } | null = null;
  for (const joist of sizes) {
    for (const count of counts) {
      const limit = maxSpan([DESIGN_BASIS.floorTable], joist, spacing);
      if (limit !== null && skidLayout(A, count, skidWidth).clear <= limit + 1e-6) {
        chosen = { joist, count, limit };
        break;
      }
    }
    if (chosen) break;
  }
  if (!chosen) {
    const joist = sizes[sizes.length - 1];
    const count = counts[counts.length - 1];
    chosen = { joist, count, limit: maxSpan([DESIGN_BASIS.floorTable], joist, spacing) };
    const clear = skidLayout(A, count, skidWidth).clear;
    issues.push({
      level: "error",
      code: "floor-span",
      ref: "floor",
      message:
        chosen.limit === null
          ? `No floor span table covers ${joist} joists at ${spacing}" on center.`
          : `${joist} floor joists at ${spacing}" on center span ${Math.floor(chosen.limit / 12)}' ${chosen.limit % 12}" at most; the span between skids is ${clear.toFixed(1)}". Add skids or use deeper joists.`,
    });
  }
  const { joist, count } = chosen;
  const jd = NOMINAL_DEPTH[joist];
  const joistStock = lumberStock(joist, true);
  const layout = skidLayout(A, count, skidWidth);

  // (a along the joists, b along the layout, y) → world, with a and b from the floor's −edge
  const world = (a: number, b: number, y: number): Vec3 =>
    joistsAlong === "x" ? [a - A / 2, y, b - B / 2] : [b - W / 2, y, a - A / 2];
  const box = (a0: number, a1: number, b0: number, b1: number, y0: number, y1: number): [Vec3, Vec3] => {
    const p = world(a0, b0, y0);
    const q = world(a1, b1, y1);
    return [
      [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])],
      [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])],
    ];
  };
  const aAxis = joistsAlong;
  const bAxis = joistsAlong === "x" ? "z" : "x";

  // ── Skids ─────────────────────────────────────────────────────────────
  layout.centers.forEach((c, i) => {
    const [min, max] = box(c - skidWidth / 2, c + skidWidth / 2, 0, B, 0, skidHeight);
    members.push(
      boxMember({ id: `foundation/skid/${i + 1}`, stock: skidStock.id, role: "skid", assembly: "foundation", label: "Skid" }, min, max, bAxis, aAxis),
    );
  });
  if (B > longestLength(skidStock)) {
    issues.push({ level: "warning", code: "skid-splice", ref: "foundation", message: `Skids are ${B}" long, longer than the longest ${skidStock.label} sold; they need splicing over a support.` });
  }

  // ── Floor frame ───────────────────────────────────────────────────────
  const y0 = skidHeight;
  const y1 = skidHeight + jd;
  const onEdge = (id: string, role: Member["role"], label: string, a0: number, a1: number, b0: number, b1: number, lengthAlong: "a" | "b") => {
    const [min, max] = box(a0, a1, b0, b1, y0, y1);
    members.push(boxMember({ id, stock: joistStock, role, assembly: "floor", label }, min, max, lengthAlong === "a" ? aAxis : bAxis, "y"));
  };

  // Doubled rims across the joist ends
  for (const [side, a0] of [["1", 0], ["2", A - 2 * PLY]] as const) {
    onEdge(`floor/rim/${side}a`, "rim", "Rim joist", a0, a0 + PLY, 0, B, "b");
    onEdge(`floor/rim/${side}b`, "rim", "Rim joist", a0 + PLY, a0 + 2 * PLY, 0, B, "b");
  }
  const rimLength = B;
  if (rimLength > longestLength(requireStock(joistStock))) {
    issues.push({ level: "warning", code: "rim-splice", ref: "floor", message: `Rim joists are ${rimLength}" long and need splicing over a skid.` });
  }

  // Band joists at each end, and joists on layout between them
  const aIn0 = 2 * PLY;
  const aIn1 = A - 2 * PLY;
  const joistLength = aIn1 - aIn0;
  if (joistLength > longestLength(requireStock(joistStock))) {
    issues.push({ level: "error", code: "joist-length", ref: "floor", message: `Floor joists would be ${joistLength}" long, longer than any ${joist} sold.` });
  }
  const lines: number[] = [PLY / 2]; // centers of band, joists, band (in b)
  onEdge("floor/band/1", "band", "Band joist", aIn0, aIn1, 0, PLY, "a");
  let n = 0;
  for (let k = 1; k * spacing + PLY / 2 <= B - PLY + 1e-6; k++) {
    const c = k * spacing;
    n += 1;
    onEdge(`floor/joist/${String(n).padStart(2, "0")}`, "floor-joist", "Floor joist", aIn0, aIn1, c - PLY / 2, c + PLY / 2, "a");
    lines.push(c);
  }
  onEdge("floor/band/2", "band", "Band joist", aIn0, aIn1, B - PLY, B, "a");
  lines.push(B - PLY / 2);

  // Blocking at mid-span of any long bay
  const bays: [number, number][] = [];
  for (let i = 0; i + 1 < layout.centers.length; i++) bays.push([layout.centers[i] + skidWidth / 2, layout.centers[i + 1] - skidWidth / 2]);
  let rowNo = 0;
  for (const [s0, s1] of bays) {
    if (s1 - s0 <= BLOCKING_OVER.value) continue;
    rowNo += 1;
    const mid = (s0 + s1) / 2;
    for (let i = 0; i + 1 < lines.length; i++) {
      onEdge(
        `floor/blocking/${rowNo}-${String(i + 1).padStart(2, "0")}`,
        "blocking",
        "Blocking",
        mid - PLY / 2,
        mid + PLY / 2,
        lines[i] + PLY / 2,
        lines[i + 1] - PLY / 2,
        "b",
      );
    }
  }

  return {
    members,
    issues,
    info: {
      joist,
      spacing,
      joistsAlong,
      joistLength,
      skidCount: count,
      skidCenters: layout.centers.map((c) => c - A / 2),
      clearSpan: layout.clear,
      maxSpan: chosen.limit,
      floorTop: y1 + SUBFLOOR_THICKNESS[spec.floor.subfloor],
    },
  };
}
