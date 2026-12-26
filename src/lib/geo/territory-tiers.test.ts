import { describe, expect, it } from "vitest";
import { sameCountryRadius } from "./territory-tiers";
import { countryOfPostal } from "./postal";

describe("sameCountryRadius", () => {
  it("never crosses the border (Detroit ↔ Windsor)", () => {
    const detroit = sameCountryRadius("48226", 15);
    expect(detroit.length).toBeGreaterThan(0);
    expect(detroit.every((z) => countryOfPostal(z) === "US")).toBe(true);

    const windsor = sameCountryRadius("N9A", 15);
    expect(windsor.length).toBeGreaterThan(0);
    expect(windsor.every((z) => countryOfPostal(z) === "CA")).toBe(true);
  });
});
