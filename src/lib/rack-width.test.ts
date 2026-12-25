import { describe, expect, it } from "vitest";
import { calculateBuild } from "@/app/actions/calculator";
import { generateBuildManifest } from "./buildEngine";
import type { QuoteUnit } from "./buildEngine.types";

type Input = Parameters<typeof calculateBuild>[0];
const build = async (over: Partial<Input>) => {
  const res = await calculateBuild({ toteModel: "HDX", addOns: { totes: false, wheels: false, top: false }, mode: "manual", ...over });
  if (!res.success) throw new Error(res.error);
  return res;
};

const KINDS: Partial<Input>[] = [
  {},
  { toteModel: "GM" },
  { orientation: "sideways" },
  { unitType: "mini" },
  { installerPricing: { use_2x4_rails: true } as never },
  { orientation: "sideways", toteModel: "GM", installerPricing: { use_2x4_rails: true } as never },
];

describe("rack width", () => {
  it("is the width of the frames on the cut list, doubled uprights included", async () => {
    for (const kind of KINDS)
      for (let cols = 1; cols <= 12; cols++) {
        const r = await build({ ...kind, cols, rows: 2 });
        const unit = {
          cols, rows: 2, toteType: kind.toteModel ?? "HDX", unitType: kind.unitType ?? "standard", orientation: kind.orientation ?? "standard",
          use2x4Rails: !!kind.installerPricing, hasTotes: false, hasWheels: false, hasTop: false, price: 0, totalW: 0, totalH: 0, depth: 30, desc: "",
        } as QuoteUnit;
        const frames = generateBuildManifest([unit]).cut_plan_visuals.reduce((s, m) => s + m.moduleWidth, 0);
        expect(r.dimensions.totalW).toBeCloseTo(frames);
      }
  });

  it("fits the wall it was asked to fit", async () => {
    const fit = (wallWidth: number, over: Partial<Input> = {}) => build({ mode: "wallFit", wallWidth, wallHeight: 96, ...over });
    expect((await fit(86.5)).cols).toBe(4);
    expect((await fit(108)).cols).toBe(4); // 5 wide is 109-1/4" as built
    expect((await fit(109.25)).cols).toBe(5);
    for (const kind of KINDS)
      for (let wall = 40; wall <= 300; wall += 3.25) {
        const r = await fit(wall, kind);
        expect(r.dimensions.totalW).toBeLessThanOrEqual(wall);
        const wider = await build({ ...kind, cols: r.cols + 1, rows: 1 });
        expect(wider.dimensions.totalW).toBeGreaterThan(kind.unitType === "mini" ? Math.min(wall, 96) : wall);
      }
  });

  it("doesn't change what a plywood top costs", async () => {
    const r = await build({ orientation: "sideways", cols: 6, rows: 2, addOns: { totes: false, wheels: false, top: true } });
    expect(r.dimensions.totalW).toBe(195);
    expect(r.config.topSheets).toBe(2);
  });
});
