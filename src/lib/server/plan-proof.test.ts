import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({}) }));
import { floorPlus } from "./plan-proof";

describe("floorPlus", () => {
  it("rounds down to the ten, never overstating", () => {
    expect(floorPlus(46)).toBe("40+");
    expect(floorPlus(500)).toBe("500+");
    expect(floorPlus(509)).toBe("500+");
    expect(floorPlus(510)).toBe("510+");
  });
});
