import { describe, expect, it } from "vitest";
import { buildMarkets } from "./network-markets";

const places = [{ name: "Houston", state: "TX", lat: 29.7604, lng: -95.3698 }];

describe("buildMarkets", () => {
  it("merges nearby installers into one market, oldest first", () => {
    const m = buildMarkets(
      [
        { lat: 41.24, lng: -95.99, city: "OMAHA", state: "NE", joinedAt: "2026-02-01" },
        { lat: 41.26, lng: -96.05, city: "Omaha", state: "NE", joinedAt: "2026-01-01" },
        { lat: 31.78, lng: -106.44, city: "El Paso", state: "TX", joinedAt: "2026-04-01" },
      ],
      places,
    );
    expect(m.map((x) => x.name)).toEqual(["Omaha", "El Paso"]);
    expect(m[0].joinedAt).toBe("2026-01-01");
  });

  it("names a market after a close major city", () => {
    const m = buildMarkets([{ lat: 29.99, lng: -95.26, city: "HUMBLE", state: "TX", joinedAt: "2026-06-01" }], places);
    expect(m[0].name).toBe("Houston");
  });
});
