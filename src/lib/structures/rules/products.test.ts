// Spot checks against MIDCO 2026/2027 catalog p. 19.

import { describe, expect, it } from "vitest";
import { isMidcoWindow, midcoDoor } from "@/lib/structures/rules/products";

describe("MIDCO door frames and rough openings", () => {
  it("adds 1\" to the frame width and 1/2\" to the frame height", () => {
    // 3/0 × 6/8: frame 37-1/2 × 82 (outswing 81-1/4)
    expect(midcoDoor("single", 35.75, 79.25, "in")).toEqual({ frameWidth: 37.5, frameHeight: 82, roughWidth: 38.5, roughHeight: 82.5 });
    expect(midcoDoor("single", 35.75, 79.25, "out")).toEqual({ frameWidth: 37.5, frameHeight: 81.25, roughWidth: 38.5, roughHeight: 81.75 });
    // 2/6 (30-1/2) × 5/10: frame 32-1/4 × 72-3/4 (outswing 72)
    expect(midcoDoor("single", 30.5, 70, "out")).toEqual({ frameWidth: 32.25, frameHeight: 72, roughWidth: 33.25, roughHeight: 72.5 });
    // French 6/0 × 6/6: frame 74 × 80-3/4
    expect(midcoDoor("french", 72, 78, "in")).toEqual({ frameWidth: 74, frameHeight: 80.75, roughWidth: 75, roughHeight: 81.25 });
  });

  it("knows only the catalog's sizes", () => {
    expect(midcoDoor("single", 36, 80, "out")).toBeNull();
    expect(midcoDoor("french", 35.75, 79.25, "out")).toBeNull();
  });

  it("lists the aluminum window stock sizes", () => {
    expect(isMidcoWindow(24, 36)).toBe(true);
    expect(isMidcoWindow(36, 24)).toBe(false);
  });
});
