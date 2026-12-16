import { describe, it, expect } from "vitest";
import { changeLabel, networkAnalytics } from "./network-analytics";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const locs = [
  { id: "hou", name: "Houston", joinedAt: ago(100) },
  { id: "nash", name: "Nashville", joinedAt: ago(20) },
];
const b = (id: string, d: number, cents: number, source: string | null = null, detail: string | null = null) => ({ business_id: id, price_cents: cents, created_at: ago(d), source, source_detail: detail });

describe("network analytics", () => {
  const a = networkAnalytics(
    [b("hou", 2, 10000, "instagram", "houston"), b("hou", 10, 20000, "instagram", "houston"), b("hou", 40, 5000, "google"), b("nash", 5, 15000, "network"), b("nash", 25, 9999, "direct"), b("other", 1, 999)],
    locs,
    NOW,
  );

  it("counts network bookings only from each location's join date", () => {
    expect(a.growth.bookings).toBe(3);
    expect(a.growth.cents).toBe(45000);
    expect(a.growth.prevBookings).toBe(1);
    expect(a.growth.locations).toBe(2);
    expect(a.growth.prevLocations).toBe(1);
  });

  it("buckets 12 weeks, last ending now", () => {
    expect(a.weeks).toHaveLength(12);
    expect(a.weeks[11].bookings).toBe(2);
    expect(a.weeks.reduce((n, w) => n + w.bookings, 0)).toBe(4);
  });

  it("ranks sources, campaigns and markets", () => {
    expect(a.sources[0]).toEqual({ source: "instagram", bookings: 2, cents: 30000 });
    expect(a.details[0]).toEqual({ source: "instagram", detail: "houston", bookings: 2 });
    expect(a.markets.map((m) => [m.name, m.bookings, m.topSource])).toEqual([
      ["Houston", 3, "instagram"],
      ["Nashville", 1, "network"],
    ]);
  });

  it("labels change", () => {
    expect(changeLabel(5, 4)).toBe("+25%");
    expect(changeLabel(3, 4)).toBe("−25%");
    expect(changeLabel(2, 0)).toBe("new");
    expect(changeLabel(0, 0)).toBe("—");
  });
});
