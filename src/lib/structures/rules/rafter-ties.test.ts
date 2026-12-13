// Spot checks against the 2021 IRC Table R802.5.2(1) and (2) screenshots.

import { describe, expect, it } from "vitest";
import { heelNails, heelNailsCell, tieAdjustment } from "@/lib/structures/rules/rafter-ties";
import { heelInTable } from "@/lib/structures/rules/rafter-ties-range";

describe("Table R802.5.2(1)", () => {
  it("reads cells as printed", () => {
    expect(heelNailsCell(3, 24, 70, 36)).toBe(34);
    expect(heelNailsCell(3, 12, 20, 12)).toBe(3);
    expect(heelNailsCell(4, 19.2, 50, 24)).toBe(11);
    expect(heelNailsCell(7, 16, 70, 36)).toBe(10);
    expect(heelNailsCell(12, 24, 70, 36)).toBe(9);
  });

  it("needs more nails with load, span and spacing, fewer with slope", () => {
    const slopes = [3, 4, 5, 7, 9, 12] as const;
    for (let i = 1; i < slopes.length; i++) expect(heelNailsCell(slopes[i], 24, 70, 36)).toBeLessThanOrEqual(heelNailsCell(slopes[i - 1], 24, 70, 36));
    expect(heelNailsCell(3, 24, 70, 36)).toBeGreaterThan(heelNailsCell(3, 16, 70, 36));
    expect(heelNailsCell(3, 24, 70, 36)).toBeGreaterThan(heelNailsCell(3, 24, 50, 36));
    expect(heelNailsCell(3, 24, 70, 36)).toBeGreaterThan(heelNailsCell(3, 24, 70, 24));
  });

  it("reads between rows and columns toward more nails, and 10d at 1.2× rounded up (footnote a)", () => {
    // 6/12 → 5:12; 10 ft → 12 ft; 25 psf → 30 psf
    expect(heelNails({ pitch: 6, spacing: 16, groundSnowPsf: 25, span: 120 })).toEqual({ common16d: 3, common10d: 4 });
    // 3:12, 24", 70 psf, 36 ft: 34 → 10d 40.8 → 41
    expect(heelNails({ pitch: 3, spacing: 24, groundSnowPsf: 70, span: 432 })).toEqual({ common16d: 34, common10d: 41 });
    expect(heelNails({ pitch: 2.5, spacing: 16, groundSnowPsf: 30, span: 144 })).toBeNull();
    expect(heelNails({ pitch: 6, spacing: 16, groundSnowPsf: 71, span: 144 })).toBeNull();
    expect(heelNails({ pitch: 6, spacing: 16, groundSnowPsf: 30, span: 433 })).toBeNull();
  });
});

describe("Table R802.5.2(2)", () => {
  it("adjusts for ties above the plates, and stops past 1/3", () => {
    expect([0, 0.1, 1 / 6, 0.18, 1 / 4, 1 / 3].map(tieAdjustment)).toEqual([1, 1.11, 1.2, 1.25, 1.33, 1.5]);
    expect(tieAdjustment(0.34)).toBeNull();
    expect(heelNails({ pitch: 3, spacing: 24, groundSnowPsf: 70, span: 432, tieHeightRatio: 1 / 3 })?.common16d).toBe(51);
  });
});

describe("the table's reach (client-safe)", () => {
  it("says the table applies exactly where it gives a count", () => {
    for (const pitch of [2.5, 3, 4.5, 12, 14])
      for (const spacing of [12, 16, 19.2, 24, 25])
        for (const groundSnowPsf of [0, 20, 45, 70, 71])
          for (const span of [96, 144, 300, 432, 433])
            for (const tieHeightRatio of [0, 0.2, 1 / 3, 0.34]) {
              const q = { pitch, spacing, groundSnowPsf, span, tieHeightRatio };
              expect(heelInTable(q), JSON.stringify(q)).toBe(heelNails(q) !== null);
            }
  });
});
