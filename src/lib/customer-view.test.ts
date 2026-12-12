import { describe, expect, it } from "vitest";
import { parseViewMode } from "./customer-view";

describe("parseViewMode", () => {
  it("accepts the two non-admin views", () => {
    expect(parseViewMode("installer")).toBe("installer");
    expect(parseViewMode("customer")).toBe("customer");
  });
  it("treats anything else as normal admin view", () => {
    for (const v of ["admin", "", null, undefined, "Installer", "root"]) expect(parseViewMode(v)).toBe("admin");
  });
});
