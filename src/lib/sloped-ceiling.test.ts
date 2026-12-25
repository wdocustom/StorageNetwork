import { describe, expect, it } from "vitest";
import { calculateBuild, fitSlopedCeiling } from "@/app/actions/calculator";
import { CEILING_CLEARANCE_IN, ceilingAt, ceilingProfile, type SlopedWall } from "./sloped-ceiling";

const RACK = { toteModel: "HDX" as const, hasWheels: false, hasTop: false };

async function fit(wall: SlopedWall, over: Partial<Parameters<typeof fitSlopedCeiling>[0]> = {}) {
  const res = await fitSlopedCeiling({ ...RACK, wall, ...over });
  if (!res.success) throw new Error(res.error);
  return res.sections;
}

const slots = (s: { cols: number; rows: number }[]) => s.reduce((n, u) => n + u.cols * u.rows, 0);

describe("fitSlopedCeiling", () => {
  it("steps down with a ceiling that is lower on one side", async () => {
    const s = await fit({ shape: "one-side", widthIn: 192, leftIn: 96, rightIn: 40 });
    expect(s.length).toBeGreaterThan(1);
    for (let i = 1; i < s.length; i++) expect(s[i].rows).toBeLessThan(s[i - 1].rows);
  });

  it("mirrors when the low side is the other one", async () => {
    const a = await fit({ shape: "one-side", widthIn: 192, leftIn: 96, rightIn: 40 });
    const b = await fit({ shape: "one-side", widthIn: 192, leftIn: 40, rightIn: 96 });
    expect(slots(b)).toBe(slots(a));
    expect(b[0].rows).toBeLessThan(b[b.length - 1].rows);
  });

  it("is tallest in the middle under a peak", async () => {
    const s = await fit({ shape: "peak", widthIn: 240, leftIn: 40, rightIn: 40, peakIn: 110 });
    expect(s).toHaveLength(1);
    // Levels step in from both sides, over whole columns
    const [first, ...rest] = s[0].stack!;
    expect(first.offset).toBeGreaterThan(0);
    expect(first.offset + first.cols).toBeLessThan(s[0].cols);
    expect(rest.length).toBeGreaterThan(0);
  });

  it("is one rack when the slope runs front to back", async () => {
    expect(await fit({ shape: "front-back", widthIn: 100, leftIn: 72 })).toMatchObject([{ cols: 4, rows: 4 }]);
  });

  it("uses the flat part before the slope starts", async () => {
    const wall = { shape: "one-side", widthIn: 192, leftIn: 96, rightIn: 24 } as const;
    expect(slots(await fit({ ...wall, flatIn: 96 }))).toBeGreaterThan(slots(await fit(wall)));
  });

  it("handles a ceiling that comes down to the floor", async () => {
    const s = await fit({ shape: "one-side", widthIn: 150, leftIn: 96, rightIn: 0 });
    expect(slots(s)).toBeGreaterThan(0);
  });

  // Every rack, at the size it is actually priced and built, under the ceiling
  it("keeps every rack on the wall, under the ceiling and touching its neighbor", async () => {
    const walls: SlopedWall[] = [];
    for (const widthIn of [60, 143.5, 240, 402]) {
      for (const [leftIn, rightIn] of [[96, 30], [20, 108], [84, 70], [0, 120]]) {
        walls.push({ shape: "one-side", widthIn, leftIn, rightIn });
        walls.push({ shape: "one-side", widthIn, leftIn, rightIn, flatIn: widthIn / 3 });
        walls.push({ shape: "peak", widthIn, leftIn, rightIn, peakIn: 130 });
        walls.push({ shape: "peak", widthIn, leftIn, rightIn, peakIn: 130, peakFromLeftIn: widthIn / 5 });
      }
    }
    const racks = [
      {},
      { hasWheels: true },
      { hasTop: true },
      { toteModel: "GM" as const, orientation: "sideways" as const },
      { unitType: "mini" as const, hasTop: true },
      { use2x4Rails: true, hasWheels: true },
      { use2x4Rails: true, orientation: "sideways" as const, toteModel: "GM" as const },
    ];
    let checked = 0;
    for (const wall of walls) {
      const profile = ceilingProfile(wall);
      if ("error" in profile) throw new Error(profile.error);
      for (const over of racks) {
        const r = { ...RACK, ...over };
        const res = await fitSlopedCeiling({ ...r, wall });
        if (!res.success) continue;
        for (const [i, s] of res.sections.entries()) {
          const built = await calculateBuild({
            ...r,
            cols: s.cols,
            rows: s.rows,
            addOns: { totes: false, wheels: r.hasWheels, top: r.hasTop },
            mode: "manual",
            installerPricing: { use_2x4_rails: "use2x4Rails" in r } as never,
          });
          if (!built.success) throw new Error(built.error);
          expect([built.cols, built.rows]).toEqual([s.cols, s.rows]);
          // Under a peak the width counts the doubled uprights between modules
          if (wall.shape === "peak") expect(s.widthIn).toBeGreaterThanOrEqual(built.dimensions.totalW);
          else expect(built.dimensions.totalW).toBe(s.widthIn);
          expect(s.x).toBeGreaterThanOrEqual(0);
          expect(s.x + s.widthIn).toBeLessThanOrEqual(wall.widthIn);
          const headroom = Math.min(ceilingAt(profile.points, s.x), ceilingAt(profile.points, s.x + s.widthIn));
          expect(built.dimensions.totalH + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(headroom + 1e-6);
          expect(s.heightIn + CEILING_CLEARANCE_IN).toBeLessThanOrEqual(headroom + 1e-6);
          if (i > 0) expect(s.x).toBeCloseTo(res.sections[i - 1].x + res.sections[i - 1].widthIn, 6);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it("explains bad measurements", async () => {
    const bad: SlopedWall[] = [
      { shape: "one-side", widthIn: NaN, leftIn: 90, rightIn: 40 },
      { shape: "one-side", widthIn: 120, leftIn: 90 },
      { shape: "one-side", widthIn: 120, leftIn: 90, rightIn: 40, flatIn: 120 },
      { shape: "peak", widthIn: 120, leftIn: 90, rightIn: 40, peakIn: 80 },
      { shape: "peak", widthIn: 120, leftIn: 40, rightIn: 40, peakIn: 80, peakFromLeftIn: 130 },
      { shape: "front-back", widthIn: 120, leftIn: 12 },
      { shape: "one-side", widthIn: 1e9, leftIn: 90, rightIn: 40 },
    ];
    for (const wall of bad) expect(await fitSlopedCeiling({ ...RACK, wall })).toMatchObject({ success: false });
  });
});
