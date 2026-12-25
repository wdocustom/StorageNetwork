import { describe, expect, it } from "vitest";
import { CEILING_CLEARANCE_IN } from "@/lib/sloped-ceiling";
import { calculateBuild } from "./calculator";

type Input = Parameters<typeof calculateBuild>[0];

describe("calculateBuild wallFit", () => {
  const fit = (over: Partial<Input>) =>
    calculateBuild({
      wallWidth: 96,
      wallHeight: 96,
      toteModel: "HDX",
      addOns: { totes: false, wheels: false, top: false },
      mode: "wallFit",
      ...over,
    });

  it("suggests the tallest rack that leaves 2\" above it, wheels and top included", async () => {
    const racks: Partial<Input>[] = [
      {},
      { orientation: "sideways", toteModel: "GM" },
      { unitType: "mini" },
      { installerPricing: { use_2x4_rails: true } as never },
    ];
    for (const rack of racks) {
      for (const wheels of [false, true]) {
        for (const top of [false, true]) {
          const addOns = { totes: false, wheels, top };
          const extra = (top && rack.unitType !== "mini" ? 0.75 : 0) + CEILING_CLEARANCE_IN;
          for (let wallHeight = 27.5; wallHeight <= 130; wallHeight += 1.5) {
            const res = await fit({ ...rack, addOns, wallHeight });
            if (!res.success) throw new Error(`${wallHeight}: ${res.error}`);
            expect(res.dimensions.totalH + extra).toBeLessThanOrEqual(wallHeight);
            const taller = await fit({ ...rack, addOns, mode: "manual", cols: res.cols, rows: res.rows + 1 });
            if (!taller.success) throw new Error(taller.error);
            // Either it's at this rack type's tallest, or one more row wouldn't fit
            if (taller.rows > res.rows) expect(taller.dimensions.totalH + extra).toBeGreaterThan(wallHeight);
          }
        }
      }
    }
  });

  it("no longer puts a 101-1/2\" plywood rack on a 96\" wall", async () => {
    expect(await fit({})).toMatchObject({ rows: 5, dimensions: { totalH: 85.5 } });
  });

  it("says when nothing fits instead of suggesting one tote", async () => {
    expect(await fit({ wallHeight: 15 })).toMatchObject({ success: false });
    expect(await fit({ wallWidth: 12 })).toMatchObject({ success: false });
  });
});
