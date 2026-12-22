import { describe, expect, it } from "vitest";
import { distanceFeeFor, distanceFeeSummary, normalizeDistanceFees } from "./tote-distance-fees";

const boss = [
  { over_miles: 30, price_cents: 3000 },
  { over_miles: 40, price_cents: 4500 },
];

describe("distanceFeeFor", () => {
  it("is free inside the first distance and steps up past each one", () => {
    expect(distanceFeeFor(boss, 12)).toBeNull();
    expect(distanceFeeFor(boss, 30)).toBeNull();
    expect(distanceFeeFor(boss, 30.4)?.price_cents).toBe(3000);
    expect(distanceFeeFor(boss, 40)?.price_cents).toBe(3000);
    expect(distanceFeeFor(boss, 47)?.price_cents).toBe(4500);
  });
  it("no charges or no distance: nothing", () => {
    expect(distanceFeeFor([], 60)).toBeNull();
    expect(distanceFeeFor(boss, null)).toBeNull();
  });
});

describe("normalizeDistanceFees", () => {
  it("sorts and keeps good charges", () => {
    expect(normalizeDistanceFees([boss[1], boss[0]], 50)).toEqual({ ok: true, fees: boss });
  });
  it("refuses a charge at or past the delivery radius", () => {
    expect(normalizeDistanceFees([{ over_miles: 50, price_cents: 3000 }], 50).ok).toBe(false);
  });
  it("refuses duplicates and cheaper farther charges", () => {
    expect(normalizeDistanceFees([boss[0], { over_miles: 30, price_cents: 5000 }], 50).ok).toBe(false);
    expect(normalizeDistanceFees([boss[0], { over_miles: 40, price_cents: 2000 }], 50).ok).toBe(false);
  });
  it("refuses bad prices", () => {
    expect(normalizeDistanceFees([{ over_miles: 20, price_cents: 0 }], 50).ok).toBe(false);
  });
});

it("summary", () => {
  expect(distanceFeeSummary(boss, (c) => `$${c / 100}`)).toBe("Free delivery within 30 miles. More than 30 miles: $30. More than 40 miles: $45.");
});
