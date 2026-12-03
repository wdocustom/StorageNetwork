import { describe, expect, it } from "vitest";
import { cleanCode, discountCents, discountLabel, discountProblem, normalizeWindows } from "./tote-discounts";

describe("time windows", () => {
  it("tidies, drops blanks and duplicates", () => {
    expect(normalizeWindows([" 8–11 AM ", "", "8–11 am", "2–5 PM"])).toEqual({ ok: true, windows: ["8–11 AM", "2–5 PM"] });
  });
  it("caps how many and how long", () => {
    expect(normalizeWindows(Array.from({ length: 9 }, (_, i) => `${i} AM`)).ok).toBe(false);
    expect(normalizeWindows(["x".repeat(41)]).ok).toBe(false);
  });
});

describe("discount codes", () => {
  it("cleans what people type", () => {
    expect(cleanCode(" move 20 ")).toBe("MOVE20");
  });
  it("labels and prices percent and dollar codes", () => {
    expect(discountLabel({ percent_off: 15, amount_off_cents: null })).toBe("15% off");
    expect(discountLabel({ percent_off: null, amount_off_cents: 2550 })).toBe("$25.50 off");
    expect(discountCents({ percent_off: 15, amount_off_cents: null }, 10000)).toBe(1500);
    expect(discountCents({ percent_off: null, amount_off_cents: 2500 }, 10000)).toBe(2500);
    expect(discountCents({ percent_off: 100, amount_off_cents: null }, 10000)).toBe(9900);
  });
  it("knows when a code can't be used", () => {
    const d = { active: true, expires_on: "2026-12-31", max_uses: 3 };
    expect(discountProblem(d, 2, "2026-12-31")).toBeNull();
    expect(discountProblem(d, 3, "2026-12-01")).toMatch(/used up/);
    expect(discountProblem(d, 0, "2027-01-01")).toMatch(/expired/);
    expect(discountProblem({ ...d, active: false }, 0, "2026-12-01")).toMatch(/active/);
  });
});
