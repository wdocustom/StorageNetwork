import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAVED_DESIGN_DAYS, saveDesign, takeSavedDesign } from "./saved-design";
import type { TotePlanDesign } from "./tote-plans";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const design: TotePlanDesign = { units: [{ cols: 3, rows: 5, toteType: "HDX", hasWheels: true, hasTop: false }] };
const NOW = 1_800_000_000_000;

describe("the saved rack", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", store());
    vi.stubGlobal("sessionStorage", store());
  });

  it("comes back on the next visit, once", () => {
    saveDesign(design, NOW);
    expect(takeSavedDesign(NOW)).toBeNull(); // same visit
    vi.stubGlobal("sessionStorage", store());
    expect(takeSavedDesign(NOW + 1000)).toMatchObject(design);
    expect(takeSavedDesign(NOW + 2000)).toBeNull();
  });

  it("is let go when it's old, unreadable or never saved", () => {
    expect(takeSavedDesign(NOW)).toBeNull();
    saveDesign(design, NOW);
    vi.stubGlobal("sessionStorage", store());
    expect(takeSavedDesign(NOW + (SAVED_DESIGN_DAYS + 1) * 86_400_000)).toBeNull();
    localStorage.setItem("sn_plan_design", "{oops");
    expect(takeSavedDesign(NOW)).toBeNull();
  });
});
