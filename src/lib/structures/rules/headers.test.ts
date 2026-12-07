// Spot checks against the 2021 IRC pages in the owner's recording
// (Table R602.7(1) "Roof and ceiling", Table R602.7.5), feet-inches as printed.

import { describe, expect, it } from "vitest";
import { fullHeightStuds, groundSnowColumn, headerCapacity, headerCell, windColumn } from "@/lib/structures/rules/headers";

const ftIn = (ft: number, inch: number) => ft * 12 + inch;

describe("Table R602.7(1), roof and ceiling", () => {
  it("reads cells as printed", () => {
    expect(headerCell(2, "2x8", 30, 0)).toEqual({ span: ftIn(7, 7), nj: 1 });
    expect(headerCell(2, "2x12", 50, 2)).toEqual({ span: ftIn(5, 10), nj: 2 });
    expect(headerCell(1, "2x12", 30, 2)).toEqual({ span: ftIn(4, 7), nj: 3 });
    expect(headerCell(4, "2x12", 30, 0)).toEqual({ span: ftIn(15, 3), nj: 1 });
    expect(headerCell(3, "2x6", 30, 0)).toBeNull();
    // 70 psf, from the second recording
    expect(headerCell(2, "2x12", 70, 2)).toEqual({ span: ftIn(5, 2), nj: 3 });
    expect(headerCell(1, "2x12", 70, 2)).toEqual({ span: ftIn(3, 6), nj: 3 });
    expect(headerCell(4, "2x12", 70, 0)).toEqual({ span: ftIn(11, 7), nj: 1 });
  });

  it("decreases with building width and snow, increases with depth and plies", () => {
    for (const snow of [30, 50, 70] as const) {
      for (const size of ["2x6", "2x8", "2x10", "2x12"] as const) {
        const row = [0, 1, 2].map((i) => headerCell(2, size, snow, i as 0 | 1 | 2)!.span);
        expect([...row].sort((a, b) => b - a)).toEqual(row);
        expect(headerCell(2, size, 50, 0)!.span).toBeLessThan(headerCell(2, size, 30, 0)!.span);
        expect(headerCell(2, size, 70, 0)!.span).toBeLessThan(headerCell(2, size, 50, 0)!.span);
      }
      const deep = ["2x8", "2x10", "2x12"] as const;
      for (let i = 1; i < deep.length; i++) expect(headerCell(3, deep[i], snow, 1)!.span).toBeGreaterThan(headerCell(3, deep[i - 1], snow, 1)!.span);
      for (const size of deep) expect(headerCell(3, size, snow, 1)!.span).toBeGreaterThan(headerCell(2, size, snow, 1)!.span);
    }
  });

  it("uses the 30 psf column under 30 psf (footnote e) and stops past 70", () => {
    expect([0, 20, 30, 31, 50, 51, 70, 71].map(groundSnowColumn)).toEqual([30, 30, 30, 50, 50, 70, 70, null]);
  });

  it("interpolates between building widths (footnote c), takes the larger NJ, and stops past 36 ft", () => {
    const q = { groundSnowPsf: 30, crippledAbove: false };
    // 15 ft: 2-2×10 9-0 (108) → 6-10 (82), a quarter of the way: 101.5; NJ 1 and 2 → 2
    expect(headerCapacity(2, "2x10", { ...q, buildingWidth: 180 })).toEqual({ span: 101.5, nj: 2 });
    // Under 12 ft reads the 12 ft column
    expect(headerCapacity(2, "2x6", { ...q, buildingWidth: 96 })).toEqual({ span: 72, nj: 1 });
    expect(headerCapacity(2, "2x6", { ...q, buildingWidth: 37 * 12 })).toBeNull();
  });

  it("takes 0.70 off 2×8–2×12 spans with cripples above (footnote f), not 2×6", () => {
    const q = { groundSnowPsf: 30, buildingWidth: 144, crippledAbove: true };
    expect(headerCapacity(2, "2x8", q)?.span).toBeCloseTo(91 * 0.7, 9);
    expect(headerCapacity(2, "2x6", q)?.span).toBe(72);
  });
});

describe("Table R602.7.5", () => {
  it("counts full-height studs by span, rounding up to the next row (footnote a)", () => {
    expect([48, 49, 72, 96, 97, 216].map((s) => fullHeightStuds(s, "under-140B-130C"))).toEqual([1, 2, 2, 2, 3, 4]);
    expect([48, 96, 97, 216].map((s) => fullHeightStuds(s, "115B"))).toEqual([1, 1, 2, 2]);
    expect(fullHeightStuds(217, "under-140B-130C")).toBeNull();
  });

  it("picks the column from wind speed and exposure", () => {
    expect(windColumn(undefined, undefined)).toBe("under-140B-130C");
    expect(windColumn(110, "B")).toBe("115B");
    expect(windColumn(110, undefined)).toBe("under-140B-130C");
    expect(windColumn(115, "C")).toBe("under-140B-130C");
    expect(windColumn(139, "B")).toBe("under-140B-130C");
    expect(windColumn(140, "B")).toBeNull();
    expect(windColumn(130, "C")).toBeNull();
  });
});
