import { describe, expect, it } from "vitest";
import { homeDepotLink } from "./home-depot-links";
import { MINI_TOTE_URL } from "./plan-product-links";

describe("homeDepotLink", () => {
  it("opens the product page when we know it", () => {
    expect(homeDepotLink("HDX 6.5 qt Totes")).toBe(MINI_TOTE_URL);
  });

  it("searches Home Depot's wording for known items", () => {
    expect(homeDepotLink("2x4 Lumber")).toBe("https://www.homedepot.com/s/2%20in.%20x%204%20in.%20x%208%20ft.%20stud");
    expect(homeDepotLink('#9 × 3" Star-Drive Screws')).toContain(encodeURIComponent("#9 x 3 in. star drive"));
  });

  it("falls back to a plain search for anything new", () => {
    expect(homeDepotLink('#10 × 4" Lag Screws')).toBe(
      "https://www.homedepot.com/s/" + encodeURIComponent("#10 x 4 in. Lag Screws"),
    );
  });

  it("only ever links to homedepot.com", () => {
    for (const name of ["2x4 Lumber", "Plywood", "Caster Kits", "anything at all"]) {
      expect(new URL(homeDepotLink(name)).hostname).toBe("www.homedepot.com");
    }
  });
});
