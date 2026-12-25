import { describe, expect, it } from "vitest";
import { calculateBuild } from "./calculator";

// "Fit it to a wall" has to give a rack that fits, and the biggest one.
describe("wall fit", () => {
  const fit = async (w: number, h: number, wheels = false, orientation: "standard" | "sideways" = "standard") => {
    const r = await calculateBuild({ wallWidth: w, wallHeight: h, mode: "wallFit", toteModel: "HDX", orientation, addOns: { totes: true, wheels, top: false } });
    if (!r.success) throw new Error("no fit");
    return r;
  };

  it.each([
    [120, 96, false],
    [120, 96, true],
    [97, 84, false],
    [60, 72, true],
    [200, 108, false],
  ])("%s x %s wall, wheels %s", async (w, h, wheels) => {
    for (const o of ["standard", "sideways"] as const) {
      const r = await fit(w, h, wheels, o);
      expect(r.dimensions.totalW).toBeLessThanOrEqual(w);
      expect(r.dimensions.totalH).toBeLessThanOrEqual(h);
      expect(r.dimensions.totalH + 16).toBeGreaterThan(h);
    }
  });
});
