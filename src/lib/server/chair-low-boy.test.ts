import { describe, expect, it } from "vitest";
import type { ChairPart, V2, V3 } from "@/lib/chair/types";
import { inch, lowBoyChair, LOW_BOY_GEOMETRY } from "./chair-low-boy";

const chair = lowBoyChair();

// ── Helpers: local (u, v, w) ↔ world through a part's column-major matrix ──
function toWorld(m: number[], [u, v, w]: V3): V3 {
  return [
    m[0] * u + m[4] * v + m[8] * w + m[12],
    m[1] * u + m[5] * v + m[9] * w + m[13],
    m[2] * u + m[6] * v + m[10] * w + m[14],
  ];
}
/** The parts' bases are orthonormal, so the inverse is the transpose */
function toLocal(m: number[], p: V3): V3 {
  const d: V3 = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
  return [
    m[0] * d[0] + m[1] * d[1] + m[2] * d[2],
    m[4] * d[0] + m[5] * d[1] + m[6] * d[2],
    m[8] * d[0] + m[9] * d[1] + m[10] * d[2],
  ];
}
function inPoly(poly: V2[], [x, y]: V2): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Is a world point inside a part, more than `inset` from its faces? */
function inside(part: ChairPart, p: V3, inset = 0): boolean {
  const [u, v, w] = toLocal(part.matrix, p);
  if (w < inset || w > part.thick - inset) return false;
  if (!inPoly(part.outline, [u, v])) return false;
  if (inset === 0) return true;
  // inset from the outline's edges
  for (let i = 0; i < part.outline.length; i++) {
    const a = part.outline[i];
    const b = part.outline[(i + 1) % part.outline.length];
    const ab: V2 = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((u - a[0]) * ab[0] + (v - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2)));
    if (Math.hypot(u - (a[0] + ab[0] * t), v - (a[1] + ab[1] * t)) < inset) return false;
  }
  return true;
}
function area(poly: V2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}
const part = (id: string) => chair.parts.find((p) => p.id === id)!;

describe("Low Boy chair model", () => {
  it("has the plan's 14 pieces", () => {
    expect(chair.parts).toHaveLength(14);
    const byMark = (m: string) => chair.parts.filter((p) => p.mark === m).length;
    expect([byMark("A"), byMark("B"), byMark("C"), byMark("D"), byMark("E"), byMark("F")]).toEqual([2, 2, 2, 2, 3, 3]);
  });

  it("stands on the floor: bases' rear chamfer and the leg feet at y = 0, nothing below", () => {
    let minY = Infinity;
    for (const p of chair.parts) {
      for (const [u, v] of p.outline) {
        for (const w of [0, p.thick]) minY = Math.min(minY, toWorld(p.matrix, [u, v, w])[1]);
      }
    }
    expect(minY).toBeCloseTo(0, 3);
    // the chamfer's two corners touch the floor
    const base = part("base-r");
    expect(toWorld(base.matrix, [6.5, 0, 0])[1]).toBeCloseTo(0, 3);
    expect(toWorld(base.matrix, [0, 2.5, 0])[1]).toBeCloseTo(0, 3);
    // leg feet
    for (const id of ["leg-r", "leg-l"]) {
      const leg = part(id);
      expect(toWorld(leg.matrix, [leg.outline[0][0], leg.outline[0][1], 0])[1]).toBeCloseTo(0, 3);
      expect(toWorld(leg.matrix, [leg.outline[1][0], leg.outline[1][1], 0])[1]).toBeCloseTo(0, 3);
    }
  });

  it("matches the plan's angles: seat ≈10°, back ≈31° off plumb, legs ≈14°", () => {
    const g = LOW_BOY_GEOMETRY;
    expect((Math.atan2(g.SEAT_FWD[1], g.SEAT_FWD[0]) * 180) / Math.PI).toBeCloseTo(10.3, 0);
    expect((Math.atan2(-g.SUP_UP[0], g.SUP_UP[1]) * 180) / Math.PI).toBeCloseTo(31.2, 0);
    expect((g.LEG_LEAN * 180) / Math.PI).toBeCloseTo(14, 0);
  });

  it("is 23-1/4\" between the bases, so the slats fit exactly", () => {
    const r = toWorld(part("base-r").matrix, [19.5, 7.5, part("base-r").thick]);
    const l = toWorld(part("base-l").matrix, [19.5, 7.5, 0]);
    expect(r[0] - l[0]).toBeCloseTo(23.25, 3);
  });

  it("has no two pieces overlapping", () => {
    const parts = chair.parts;
    for (const a of parts) {
      // sample a's interior
      const us = a.outline.map((p) => p[0]);
      const vs = a.outline.map((p) => p[1]);
      const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
      for (let i = 1; i < 24; i++) {
        for (let j = 1; j < 8; j++) {
          const u = u0 + ((u1 - u0) * i) / 24;
          const v = v0 + ((v1 - v0) * j) / 8;
          if (!inPoly(a.outline, [u, v])) continue;
          for (const w of [0.2, 0.75, 1.3]) {
            const p = toWorld(a.matrix, [u, v, w]);
            for (const b of parts) {
              if (b === a) continue;
              expect(inside(b, p, 0.05), `${a.id} runs into ${b.id}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it("drives every screw into wood: the tip lands inside another piece", () => {
    for (const s of chair.screws) {
      const tip: V3 = [s.pos[0] + s.dir[0] * s.len, s.pos[1] + s.dir[1] * s.len, s.pos[2] + s.dir[2] * s.len];
      const hit = chair.parts.some((p) => inside(p, tip));
      expect(hit, `${s.label} at ${s.pos.map((n) => n.toFixed(2))} misses`).toBe(true);
    }
  });

  it("fastens each joint: every assembly step's screws exist and every screw belongs to a step", () => {
    const used = chair.steps.flatMap((s) => s.screws);
    expect(new Set(used).size).toBe(chair.screws.length);
    expect(Math.max(...used)).toBe(chair.screws.length - 1);
  });

  it("adds every part exactly once, in an assembly step (bases come with the supports)", () => {
    const added = chair.steps.flatMap((s) => s.adds);
    expect(new Set(added).size).toBe(added.length);
    const missing = chair.parts.filter((p) => !added.includes(p.id)).map((p) => p.id);
    expect(missing.sort()).toEqual(["base-l", "base-r"]);
  });

  it("cuts every piece from its blank: piece + offcuts = blank", () => {
    for (const c of chair.cuts) {
      const blank = c.blank.len * c.blank.width;
      const got = area(c.outline) + c.waste.reduce((s, w) => s + area(w), 0);
      expect(got, c.name).toBeCloseTo(blank, 1);
      for (const [u, v] of c.outline) {
        expect(u).toBeGreaterThanOrEqual(-1e-6);
        expect(u).toBeLessThanOrEqual(c.blank.len + 1e-6);
        expect(v).toBeGreaterThanOrEqual(-1e-6);
        expect(v).toBeLessThanOrEqual(c.blank.width + 1e-6);
      }
    }
  });

  it("cuts the 3D pieces the same size as the cut plans", () => {
    const span = (poly: V2[], k: 0 | 1) => Math.max(...poly.map((p) => p[k])) - Math.min(...poly.map((p) => p[k]));
    const cut = (m: string) => chair.cuts.find((c) => c.mark === m)!;
    expect(area(part("base-r").outline)).toBeCloseTo(area(cut("A").outline), 3);
    expect(area(part("leg-r").outline)).toBeCloseTo(area(cut("B").outline), 1);
    expect(area(part("support-r").outline)).toBeCloseTo(area(cut("C").outline), 3);
    expect(area(part("arm-r").outline)).toBeCloseTo(area(cut("D").outline), 3);
    expect(span(part("seat-slat-1").outline, 0)).toBeCloseTo(23.25, 5);
  });

  it("fits the shopping list: the board layouts use 5 2×6s and 1 2×8, each under 8'", () => {
    const n = (s: string) => chair.boards.filter((b) => b.stock.startsWith(s)).length;
    expect(n("2×6")).toBeLessThanOrEqual(5);
    expect(n("2×8")).toBe(1);
    for (const b of chair.boards) {
      const kerf = 0.125 * b.pieces.length;
      expect(b.pieces.reduce((s, p) => s + p.len, 0) + kerf).toBeLessThanOrEqual(b.len);
    }
    // every cut-list piece is on a board
    const onBoards = chair.boards.flatMap((b) => b.pieces.map((p) => p.mark)).sort().join("");
    const needed = chair.cutList.flatMap((r) => Array(r.qty).fill(r.mark)).sort().join("");
    expect(onBoards).toBe(needed);
  });

  it("runs the armrests along the outside face of the back supports, past their front edge", () => {
    const g = LOW_BOY_GEOMETRY;
    for (const [arm, sup, sgn] of [["arm-r", "support-r", 1], ["arm-l", "support-l", -1]] as const) {
      // where they cross: just inside the support's outside face is support, just outside is armrest
      const at = (x: number): V3 => [x, g.ARM_Y + 0.75, g.LAG_Z];
      expect(inside(part(sup), at(sgn * (g.HALF_OUT - 0.1)))).toBe(true);
      expect(inside(part(arm), at(sgn * (g.HALF_OUT + 0.1)))).toBe(true);
      // the armrest's rear end reaches the support's back edge
      const rear = toWorld(part(arm).matrix, [24.25, 0, 0.75])[2];
      expect(rear).toBeLessThan(g.LAG_Z - 1);
    }
  });

  it("runs the bases' front ends past the legs", () => {
    const base = part("base-r");
    const leg = part("leg-r");
    const baseFront = toWorld(base.matrix, [38, 4, 0]);
    // the leg's front edge at the height of the base's front top corner
    const legFrontAt = (y: number) => {
      const m = leg.matrix;
      const [a, b] = [leg.outline[1], leg.outline[2]]; // front edge, foot to top
      const t = y / (b[1] - a[1]);
      return m[14] + a[0] + t * (b[0] - a[0]);
    };
    expect(baseFront[2]).toBeGreaterThan(legFrontAt(baseFront[1]) + 1);
  });

  it("writes inches like a builder", () => {
    expect(inch(17.5)).toBe('17-1/2"');
    expect(inch(1.375)).toBe('1-3/8"');
    expect(inch(23.25)).toBe('23-1/4"');
    expect(inch(0.25)).toBe('1/4"');
    expect(inch(38)).toBe('38"');
  });
});
