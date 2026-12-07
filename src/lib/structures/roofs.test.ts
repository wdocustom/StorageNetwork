// ═══════════════════════════════════════════════════════════════════════════
// Golden roofs: the 10×12 preset (120 × 144) as a lean-to, a saltbox and a
// gambrel. Every expected number is worked by hand from the layout rules.
//
// Shared: 2×4 walls (t = 3-1/2"), floor top 9.71875", 12" eave overhang,
// 6" rake, 16" layout from the back, 2×6 rafters (d = 5-1/2"). Rafter (or
// truss) marks: the two end ones at z = ±(72 − 3/4) and z = −72 + 16k for
// k = 1…8 (k = 9 would sit on the front end one): 10 in all.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from "vitest";
import { getStructureStock, longestLength, type Nominal } from "@/lib/structures/catalog";
import { frameStructure } from "@/lib/structures/framing";
import { overlappingMembers } from "@/lib/structures/members";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { PRESETS } from "@/lib/structures/presets";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

const base = PRESETS["shed-10x12"];
const FLOOR_TOP = 3.5 + 5.5 + 23 / 32;
const MARKS = [-71.25, -56, -40, -24, -8, 8, 24, 40, 56, 71.25];

function common(spec: StructureSpec) {
  const f = frameStructure(spec);
  it("has no two members in the same space", () => {
    expect(overlappingMembers(f.members)).toEqual([]);
  });
  it("has unique member ids", () => {
    expect(new Set(f.members.map((m) => m.id)).size).toBe(f.members.length);
  });
  it("cuts every member from a board or sheet that's sold", () => {
    for (const m of f.members) {
      const stock = getStructureStock(m.stock);
      expect(stock, m.id).toBeDefined();
      expect(m.length, m.id).toBeLessThanOrEqual(longestLength(stock!) + 1e-6);
      expect(m.thickness, m.id).toBeCloseTo(stock!.thickness, 9);
    }
  });
  it("lays the rafters or trusses out on the 16-inch marks", () => {
    expect(f.roof!.rafterZ).toEqual(MARKS);
  });
  return f;
}

describe("10×12 lean-to, 2/12", () => {
  const spec: StructureSpec = { ...base, roof: { ...base.roof, style: "lean-to", pitch: 2 } };
  const f = common(spec);
  const cos = 6 / Math.sqrt(37);
  const plateTop = FLOOR_TOP + 97.125;

  it("frames the right wall taller by the rafter line's rise across W − t", () => {
    // (120 − 3.5) × 2/12 = 19.41667
    expect(f.walls.find((w) => w.id === "right")!.height).toBeCloseTo(97.125 + 116.5 / 6, 9);
    expect(f.walls.find((w) => w.id === "left")!.height).toBe(97.125);
  });

  it("cuts one rafter pattern: full seats at both walls, no ridge, no ties", () => {
    const r = f.roof!;
    expect(r.style).toBe("lean-to");
    expect(r.ridge).toBeNull();
    expect(r.cuts).toHaveLength(1);
    const c = r.cuts[0];
    // 1-3/8 / sin θ = 8.36" of seat allowed, so the full 3-1/2" wall
    expect(c.seat).toBe(3.5);
    expect(c.lineLength).toBeCloseTo(120 / cos, 9);
    // Bottom corner at one tail to top corner at the other: 144 / cos θ + d · tan θ
    expect(c.boardLength).toBeCloseTo(144 / cos + 5.5 / 6, 9);
    expect(c.count).toBe(10);
    expect(f.stats.byRole["rafter-tie"]).toBeUndefined();
    expect(f.stats.byRole["collar-tie"]).toBeUndefined();
    // 2 fly rafters; ladder blocks: 120/cos − 1.5 = 120.16" in ≤ 24" gaps → 6 gaps, 7 blocks an end
    expect(f.stats.byRole["fly-rafter"]).toBe(2);
    expect(f.stats.byRole["ladder-block"]).toBe(14);
  });

  it("has one roof plane, eaves at both ends", () => {
    const [p] = f.roof!.planes;
    expect(f.roof!.planes).toHaveLength(1);
    expect([p.low.edge, p.high.edge]).toEqual(["eave", "eave"]);
    // Rafter top at the right tail, x = 72: plate + (72 + 60) × 2/12 + plumb
    expect(p.high.y).toBeCloseTo(plateTop + 22 + 5.5 / cos, 9);
  });

  it("buys no ridge cap and counts eaves and rakes from the one plane", () => {
    const t = takeoff(spec, f, buildSurfaces(spec, f));
    expect(t.lines.find((l) => l.key === "shingles-ridge-cap")).toBeUndefined();
    // Eaves 2 × 156 = 312"; rakes 2 × (144 / cos) = 292.0"; 604.0" → 6 drip edges of 120"
    expect(t.lines.find((l) => l.key === "drip-edge-10")!.qty).toBe(6);
  });

  it("passes validation; at 3/12 the high wall would be too tall", () => {
    const v = validateStructure(spec, f);
    // Below 4/12: double underlayment, a warning
    expect(v.errors).toEqual([]);
    expect(v.warnings.map((w) => w.code)).toContain("roof-slope-underlayment");
    const tall = { ...spec, roof: { ...spec.roof, pitch: 3 } };
    // 97.125 + 116.5 × 3/12 = 126.25" > 120" for 2×4 bearing walls
    expect(validateStructure(tall).errors.map((e) => e.code)).toContain("wall-height");
  });
});

describe("10×12 saltbox, 5/12 long side, 10/12 short side", () => {
  const spec: StructureSpec = { ...base, roof: { ...base.roof, style: "saltbox", pitch: 5, saltbox: { steepPitch: 10 } } };
  const f = common(spec);
  const plateTop = FLOOR_TOP + 97.125;
  // Top lines: plate + (x + 60)(5/12) + 5.5(13/12) and plate + (60 − x)(10/12) + 5.5·√244/12
  const ridgeX = (60 * (5 / 12) + (5.5 * Math.sqrt(244)) / 12 - (5.5 * 13) / 12) / (15 / 12);

  it("moves the ridge toward the steep side where the two top lines meet", () => {
    expect(ridgeX).toBeCloseTo(20.9608, 4);
    const [left, right] = f.roof!.planes;
    expect(left.high.x).toBeCloseTo(ridgeX, 9);
    expect(right.high.x).toBeCloseTo(ridgeX, 9);
    expect(left.high.y).toBeCloseTo(plateTop + (ridgeX + 60) * (5 / 12) + (5.5 * 13) / 12, 9);
  });

  it("cuts two rafter patterns; the steep side's seat is held to D/4", () => {
    const [l, r] = f.roof!.cuts;
    expect([l.pitch, r.pitch]).toEqual([5, 10]);
    // 1.375 / (5/13) = 3.575 → the full 3.5
    expect(l.seat).toBe(3.5);
    // 1.375 / (10/√244) = 2.148 → 2-1/8 to the sixteenth below
    expect(r.seat).toBe(2.125);
    expect(l.count + r.count).toBe(20);
    expect(f.roof!.ridge).toBe("2x8");
    // The ridge post stands at the ridge, in both end walls
    expect(f.stats.byRole["ridge-post"]).toBe(2);
  });

  it("passes validation", () => {
    expect(validateStructure(spec, f).errors).toEqual([]);
  });

  it("sides the end walls up to the ridge, off center", () => {
    const front = buildSurfaces(spec, f).find((s) => s.id === "siding:front")!;
    // Front s = x + 60; the peak point of the outline
    const peak = front.outline.reduce((a, b) => (b[1] > a[1] ? b : a));
    expect(peak[0]).toBeCloseTo(60 + ridgeX, 9);
  });
});

describe("10×12 gambrel, 29/12 and 5/12, knee 0.29 of the half-width in", () => {
  const spec: StructureSpec = { ...base, roof: { ...base.roof, style: "gambrel", pitch: 5, eaveOverhang: 0, gambrel: { lowerPitch: 29, upperPitch: 5, kneeRatio: 0.29 } } };
  const f = common(spec);
  const plateTop = FLOOR_TOP + 97.125;
  const chord: Nominal = "2x4";
  const baseY = plateTop + 3.5;

  it("puts the knee and peak where the two slopes say", () => {
    const [lower, upper] = f.roof!.planes;
    // Knee 0.29 × 60 = 17.4 in from the wall, 17.4 × 29/12 = 42.05 up from the bottom chord's top
    expect(lower.low).toMatchObject({ x: -60, edge: "eave" });
    expect(lower.low.y).toBeCloseTo(baseY, 9);
    expect(lower.high.x).toBeCloseTo(-42.6, 9);
    expect(lower.high.y).toBeCloseTo(baseY + 42.05, 9);
    // Peak 42.6 × 5/12 = 17.75 above the knee
    expect(upper.high.y).toBeCloseTo(baseY + 42.05 + 17.75, 9);
    expect(f.roof!.planes.map((p) => p.id)).toEqual(["lower-L", "upper-L", "upper-R", "lower-R"]);
  });

  it("builds 10 trusses of five chords, gussets on both faces inside and one face at the ends", () => {
    expect(f.roof!.rafter).toBe(chord);
    expect(f.stats.byRole["truss-chord"]).toBe(50);
    // 5 joints (2 heels, 2 knees, peak): 8 trusses × 2 faces + 2 end trusses × 1 face
    expect(f.stats.byRole.gusset).toBe(5 * (8 * 2 + 2));
    // Lower chord sits on the bottom chord with a level cut 3.5 / sin θ long
    expect(f.roof!.cuts[0].seat).toBeCloseTo(3.5 / (29 / Math.sqrt(985)), 9);
    // 4 fly chords an end
    expect(f.stats.byRole["fly-rafter"]).toBe(8);
    expect(f.roof!.ridge).toBeNull();
  });

  it("reports the unsourced truss design as an error", () => {
    const v = validateStructure(spec, f);
    expect(v.errors.map((e) => e.ref)).toEqual(["gambrel-truss"]);
  });

  it("runs the eave walls' siding up to the roof (no overhang) and hangs no fascia", () => {
    const slabs = buildSurfaces(spec, f);
    const left = slabs.find((s) => s.id === "siding:left")!;
    expect(Math.max(...left.outline.map((p) => p[1]))).toBeCloseTo(baseY, 9);
    expect(slabs.filter((s) => s.id.startsWith("fascia:"))).toEqual([]);
    expect(slabs.filter((s) => s.id.startsWith("sheathing:"))).toHaveLength(4);
    expect(slabs.filter((s) => s.id.startsWith("rake:"))).toHaveLength(8);
  });

  it("warns that an eave overhang isn't framed", () => {
    const v = validateStructure({ ...spec, roof: { ...spec.roof, eaveOverhang: 12 } });
    expect(v.warnings.map((w) => w.code)).toContain("gambrel-eave");
  });
});
