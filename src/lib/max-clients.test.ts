import { describe, expect, it } from "vitest";
import { MAX_CLIENT_ZIP_CAP, maxClientSlug, parsePrice, zipsWithin } from "./max-clients";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

describe("maxClientSlug", () => {
  it("fits the storefront slug rule", () => {
    for (const name of ["Totes 4 U, LLC", "A", "!!!", "The Very Long Name Moving Tote Rental Company of Greater Omaha"]) {
      const s = maxClientSlug(name);
      expect(s, name).toMatch(SLUG);
      expect(s).not.toContain("--");
      expect(maxClientSlug(name, "x1y2")).toMatch(SLUG);
    }
    expect(maxClientSlug("Totes 4 U, LLC")).toBe("max-totes-4-u-llc");
  });
});

describe("zipsWithin", () => {
  it("starts at home, nearest first, capped", () => {
    const z = zipsWithin("68105", 10);
    expect(z[0]).toBe("68105");
    expect(z.length).toBeGreaterThan(10);
    expect(zipsWithin("10001", 100).length).toBe(MAX_CLIENT_ZIP_CAP);
    expect(zipsWithin("00000", 10)).toEqual([]);
  });
});

describe("parsePrice", () => {
  it("reads dollars", () => {
    expect(parsePrice("$99")).toBe(9900);
    expect(parsePrice("1,299.50")).toBe(129950);
    expect(parsePrice("ninety")).toBeNull();
    expect(parsePrice("0")).toBeNull();
  });
});
