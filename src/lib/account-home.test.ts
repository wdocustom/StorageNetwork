import { describe, expect, it } from "vitest";
import { homeFor, isStructureBuilder } from "./account-home";

describe("homeFor", () => {
  it("sends tote-only businesses to the tote rental dashboard", () => {
    expect(homeFor({ is_tote_business: true })).toBe("/rentals/dashboard");
    expect(homeFor({ is_tote_business: true, is_realtor: true })).toBe("/rentals/dashboard");
  });

  it("keeps installers on the installer dashboard, tote business or not", () => {
    expect(homeFor({ slug: "omaha-racks", service_zip: "68102" })).toBe("/dashboard");
    expect(homeFor({ slug: "omaha-racks", is_tote_business: true })).toBe("/dashboard");
    expect(homeFor({ service_zip: "68102", is_tote_business: true })).toBe("/dashboard");
  });

  it("sends realtors without Pro to the realtor dashboard", () => {
    expect(homeFor({ is_realtor: true, is_pro: false })).toBe("/realtors/dashboard");
    expect(homeFor({ is_realtor: true, is_pro: true, slug: "x" })).toBe("/dashboard");
  });

  it("falls back to the installer dashboard", () => {
    expect(homeFor(null)).toBe("/dashboard");
    expect(homeFor({ slug: "  ", is_tote_business: true })).toBe("/rentals/dashboard");
  });
});

describe("isStructureBuilder", () => {
  it("is a shed and coop builder until they join the tote rack network", () => {
    expect(isStructureBuilder({ structure_only: true })).toBe(true);
    expect(homeFor({ structure_only: true })).toBe("/dashboard");
    expect(isStructureBuilder({ structure_only: true, service_zip: "68102" })).toBe(false);
    expect(isStructureBuilder({ slug: "omaha-racks" })).toBe(false);
    expect(isStructureBuilder(null)).toBe(false);
  });
});
