import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { estimatePlanMaterials } from "./plan-materials";

describe("estimatePlanMaterials", () => {
  it("returns the priced materials and the plan's tools, power tools first", async () => {
    const needs = await estimatePlanMaterials({ units: [{ cols: 4, rows: 4, toteType: "HDX", hasWheels: true, hasTop: true }] });
    expect(needs!.materialsTotal).toBeGreaterThan(0);
    expect(needs!.tools.slice(0, needs!.powerTools)).toEqual(["Table Saw", "Miter Saw", "Circular Saw", "Drill/Driver"]);
    expect(needs!.tools).toContain("Safety Glasses");
    expect(new Set(needs!.tools).size).toBe(needs!.tools.length);
  });

  it("lists only the power tools a build actually uses", async () => {
    // No worktop: no plywood to cut, so no circular saw
    const needs = await estimatePlanMaterials({ units: [{ cols: 4, rows: 4, toteType: "HDX", hasWheels: false, hasTop: false }] });
    expect(needs!.tools.slice(0, needs!.powerTools)).toEqual(["Table Saw", "Miter Saw", "Drill/Driver"]);
  });

  it("is null for something that isn't a design", async () => {
    expect(await estimatePlanMaterials({ nope: true })).toBeNull();
  });
});
