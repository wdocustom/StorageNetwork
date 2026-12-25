// Racks under a peaked ceiling: one rack, levels stacked toward the peak,
// every upright on the upright below it.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateDIYPlan } from "@/app/actions/generate-plan";
import { CEILING_CLEARANCE_IN, ceilingAt, ceilingProfile, sectionsLabel, type SlopedWall } from "./sloped-ceiling";
import {
  decodeTotePlanDesign,
  designLayout,
  designModules,
  encodeTotePlanDesign,
  fitTotePlanToSlope,
  fitTotePlanToWall,
  replacePlanUnits,
  totePlanName,
  unitToteCount,
  unitTopSurfaces,
  type TotePlanUnit,
} from "./tote-plans";

const plain = { cols: 1, rows: 1, toteType: "HDX", hasWheels: false, hasTop: false } as const;
/** The wall a customer sent in: 121" at both ends, 169" at the peak, 68" from the left */
const gable: SlopedWall = { shape: "peak", widthIn: 125, leftIn: 121, rightIn: 121, peakIn: 169, peakFromLeftIn: 68 };

function fit(wall: SlopedWall, options: TotePlanUnit) {
  const res = fitTotePlanToSlope(wall, options, 8);
  if ("error" in res) throw new Error(res.error);
  expect(res.sections).toHaveLength(1);
  return { section: res.sections[0], unit: replacePlanUnits([options], 0, 1, res.sections)[0] };
}

const walls: SlopedWall[] = [
  gable,
  { shape: "peak", widthIn: 300, leftIn: 30, rightIn: 50, peakIn: 140 },
  { shape: "peak", widthIn: 240, leftIn: 0, rightIn: 0, peakIn: 120 },
  { shape: "peak", widthIn: 150, leftIn: 90, rightIn: 60, peakIn: 130, peakFromLeftIn: 30 },
];
const racks: TotePlanUnit[] = [
  plain,
  { ...plain, hasWheels: true, hasTop: true },
  { ...plain, toteType: "GM", sideways: true, hasTop: true },
  { ...plain, toteType: "MINI", hasTop: true },
];

describe("racks under a peak", () => {
  it("fills the space above the rack toward the peak", () => {
    const { section, unit } = fit(gable, plain);
    expect(sectionsLabel([section])).toBe("5×7 with 3×1 + 1×1 on top");
    expect(unitToteCount(unit)).toBe(39);
    expect(totePlanName({ units: [unit] })).toBe("5×9 Peaked Tote Organizer");
  });

  it("keeps every level under the ceiling and every upright on an upright", () => {
    for (const wall of walls) {
      const profile = ceilingProfile(wall);
      if ("error" in profile) throw new Error(profile.error);
      for (const options of racks) {
        const { section, unit } = fit(wall, options);
        const layout = designLayout({ units: [unit] });
        for (const m of layout.modules) {
          for (const x of [m.x, m.x + m.w]) {
            const under = section.x + x;
            expect(under).toBeGreaterThanOrEqual(-1e-6);
            expect(under).toBeLessThanOrEqual(wall.widthIn + 1e-6);
            expect(m.y + m.h + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(ceilingAt(profile.points, under) + 1e-6);
          }
          if (m.y > 3) {
            const pitch = (m.w - 1.5) / m.cols;
            const below = layout.modules.filter((b) => Math.abs(b.y + b.h - m.y) < 0.01);
            for (let c = 0; c <= m.cols; c++) {
              const post = m.x + c * pitch;
              const posts = below.flatMap((b) => Array.from({ length: b.cols + 1 }, (_, i) => b.x + (i * (b.w - 1.5)) / b.cols));
              expect(posts.some((p) => Math.abs(p - post) < 0.01)).toBe(true);
            }
          }
        }
        // The open surfaces add up to the rack's own footprint, and clear the ceiling with plywood on
        const tops = unitTopSurfaces(unit);
        expect(tops.reduce((s, t) => s + t.w, 0)).toBeCloseTo(layout.widthIn, 5);
        for (const t of options.hasTop ? tops : []) {
          for (const x of [t.x, t.x + t.w]) {
            expect(t.y + 0.75 + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(ceilingAt(profile.points, section.x + x) + 1e-6);
          }
        }
        expect(decodeTotePlanDesign(encodeTotePlanDesign({ units: [unit] }))).toEqual({ units: [unit] });
      }
    }
  });

  it("refits a rack that already has upper levels as if it were new", () => {
    for (const options of racks) {
      const { unit } = fit(gable, options);
      expect(fit(gable, unit).unit).toEqual(unit);
      expect(fitTotePlanToWall(125, 100, unit)).toEqual(fitTotePlanToWall(125, 100, options));
    }
  });

  it("splits an upper level at the seams of the rack below it", () => {
    const unit: TotePlanUnit = { ...plain, cols: 6, rows: 2, stack: [{ cols: 4, rows: 1, offset: 1 }] };
    const upper = designModules({ units: [unit] }).modules.filter((m) => m.tierIndex === 1);
    expect(upper.map((m) => [m.startCol, m.cols])).toEqual([[1, 3], [4, 1]]);
  });

  it("refuses a level that overhangs, floats or is too tall", () => {
    for (const code of ["H5x7_3x1a3", "H5x7_3x1a1_1x1a4", "H5x7_3x4a1", "H5x7_0x1a1"]) expect(decodeTotePlanDesign(code)).toBeNull();
    expect(decodeTotePlanDesign("H5x7_3x1a1_1x1a2")).not.toBeNull();
  });

  it("writes one plan for the whole rack, with every part counted", async () => {
    for (const code of ["H5x7t_3x1a1_1x1a2", "H6x2wt_4x1a1", "G4x2ts_2x1a1", "M10x5t_6x3a3_2x2a5"]) {
      const design = decodeTotePlanDesign(code)!;
      const plan = await generateDIYPlan(design);
      const unit = plan.units[0];
      expect(plan.toteCount).toBe(unitToteCount(design.units[0]));
      expect(unit.modules.reduce((s, m) => s + m.cols * m.rows, 0)).toBe(plan.toteCount);
      // Every upright and plate the modules call for is on the cut plan, under its module's name
      const cuts = plan.cutBoards.flatMap((b) => b.cuts);
      const wanted = plan.moduleTypes.reduce((s, t) => s + t.count * ((t.cols + 1) * 2 + 4), 0);
      expect(cuts).toHaveLength(wanted);
      expect(cuts.every((c) => /^[A-Z]\d/.test(c.label))).toBe(true);
      const stacked = unit.assemblySteps.filter((s) => s.id.startsWith("stack-tier"));
      expect(stacked.at(-1)!.instruction).toContain("narrower than the level below");
      const top = unit.assemblySteps.find((s) => s.id === "attach-unit-top")!;
      expect(top.instruction).toContain("the very top");
      expect(plan.shoppingList.some((i) => /Plywood/.test(i.name))).toBe(true);
    }
  });
});
