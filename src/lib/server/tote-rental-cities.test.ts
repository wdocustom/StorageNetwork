import { describe, expect, it, vi } from "vitest";
import zipcodes from "@/lib/zipcodes";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({}) }));

import { cityPagesForZips } from "./tote-rental-cities";

describe("cityPagesForZips", () => {
  const zips = zipcodes.radius("68102", 15).map(String);

  it("groups service ZIPs into city pages, home city first", () => {
    const pages = cityPagesForZips(zips, "68102");
    expect(pages[0]).toMatchObject({ slug: "omaha-ne", city: "Omaha", stateCode: "NE" });
    expect(new Set(pages.map((p) => p.slug)).size).toBe(pages.length);
    expect(pages.reduce((s, p) => s + p.zipCount, 0)).toBeLessThanOrEqual(zips.length);
  });

  it("puts a suburb home base ahead of the bigger city", () => {
    const home = zips.find((z) => zipcodes.lookup(z)?.city !== "Omaha")!;
    const pages = cityPagesForZips(zips, home);
    expect(pages[0].city.toLowerCase()).toBe(zipcodes.lookup(home)!.city.toLowerCase());
    expect(pages[1].slug).toBe("omaha-ne");
  });

  it("is empty without a service area", () => {
    expect(cityPagesForZips([], null)).toEqual([]);
  });
});
