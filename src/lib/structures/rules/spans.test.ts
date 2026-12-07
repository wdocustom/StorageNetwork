// Spot checks against the source, read off the rendered pages of SFPA
// "Maximum Spans: Southern Pine Joists & Rafters" (2013), feet-inches as printed.

import { describe, expect, it } from "vitest";
import { DESIGN_BASIS, RAFTER_TABLE_FOR_SNOW, SPAN_TABLES, maxSpan } from "@/lib/structures/rules/spans";

const ftIn = (ft: number, inch: number) => ft * 12 + inch;

describe("transcribed tables", () => {
  it("Table 2 (floor, 40/10, L/360), page 9", () => {
    const t = SPAN_TABLES["floor-40-10-dry"];
    expect(t.table).toBe(2);
    expect(t.spans["No.2"]["2x6"]).toEqual([ftIn(10, 3), ftIn(9, 4), ftIn(8, 6), ftIn(7, 7)]);
    expect(t.spans["No.2"]["2x12"]).toEqual([ftIn(19, 1), ftIn(16, 6), ftIn(15, 1), ftIn(13, 6)]);
    // and the publication's own comparison chart: No.1 2×12 at 16" = 19-1
    expect(t.spans["No.1"]["2x12"]?.[1]).toBe(ftIn(19, 1));
  });

  it("Table 29 (rafters, 20 psf snow, 10 dead, L/180), page 23", () => {
    const t = SPAN_TABLES["rafter-snow20-d10-l180"];
    expect(t.spans["No.2"]["2x4"]).toEqual([ftIn(9, 11), ftIn(8, 7), ftIn(7, 10), ftIn(7, 0)]);
    expect(t.spans["No.2"]["2x6"]).toEqual([ftIn(14, 11), ftIn(12, 11), ftIn(11, 9), ftIn(10, 7)]);
    expect(t.spans["No.1"]["2x10"]?.[0]).toBe(ftIn(25, 8));
    // The L/180 tables stop at 2×10
    expect(t.spans["No.2"]["2x12"]).toBeUndefined();
  });

  it("Table 30 (rafters, 30 psf snow), page 23", () => {
    expect(SPAN_TABLES["rafter-snow30-d10-l180"].spans["No.2"]["2x8"]).toEqual([ftIn(16, 4), ftIn(14, 2), ftIn(12, 11), ftIn(11, 7)]);
  });

  it("every table decreases with spacing and increases with depth", () => {
    for (const t of Object.values(SPAN_TABLES)) {
      for (const grade of ["No.1", "No.2"] as const) {
        const rows = Object.values(t.spans[grade]) as number[][];
        for (const row of rows) expect([...row].sort((a, b) => b - a)).toEqual(row);
        for (let i = 1; i < rows.length; i++) rows[i].forEach((v, j) => expect(v).toBeGreaterThan(rows[i - 1][j]));
      }
    }
  });
});

describe("maxSpan", () => {
  it("reads the design basis table and grade", () => {
    expect(DESIGN_BASIS.floorTable).toBe("floor-40-10-wet");
    expect(maxSpan([DESIGN_BASIS.floorTable], "2x6", 16)).toBe(ftIn(9, 0));
  });

  it("never interpolates or extrapolates", () => {
    expect(maxSpan(RAFTER_TABLE_FOR_SNOW[20], "2x6", 20)).toBeNull();
    expect(maxSpan(RAFTER_TABLE_FOR_SNOW[20], "2x12", 16)).toBeNull();
  });

  it("takes the shorter span when two tables apply (no-snow roofs)", () => {
    // Table 44 (roof live, CD 1.25) 2×6 @16 = 13-6; Table 29 (20 psf snow) = 12-11
    expect(maxSpan(["rafter-live20-d10-l180"], "2x6", 16)).toBe(ftIn(13, 6));
    expect(maxSpan(RAFTER_TABLE_FOR_SNOW[0], "2x6", 16)).toBe(ftIn(12, 11));
  });
});
