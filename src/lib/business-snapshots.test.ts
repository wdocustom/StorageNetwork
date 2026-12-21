import { describe, expect, it } from "vitest";
import { bookingSource, lastFullWeek, snapshotMetrics, type SnapshotRows } from "./business-snapshots";

const empty = (): SnapshotRows => ({ bookings: [], reviews: [], messages: [], contacts: [], visits: [], maxLeads: [] });

describe("lastFullWeek", () => {
  it("is the Monday-to-Monday before this week", () => {
    expect(lastFullWeek(new Date("2026-12-21T06:00:00Z"))).toEqual({ start: "2026-12-14", end: "2026-12-21" }); // Monday
    expect(lastFullWeek(new Date("2026-12-27T23:00:00Z"))).toEqual({ start: "2026-12-14", end: "2026-12-21" }); // Sunday
    expect(lastFullWeek(new Date("2026-12-23T12:00:00Z"))).toEqual({ start: "2026-12-14", end: "2026-12-21" });
  });
});

describe("bookingSource", () => {
  const codes = new Set(["JANE10"]);
  it("uses the booking's source, then a realtor code, else direct", () => {
    expect(bookingSource({ created_at: "", status: "confirmed", price_cents: 0, source: "referral", discount_code: "JANE10" }, codes)).toBe("referral");
    expect(bookingSource({ created_at: "", status: "confirmed", price_cents: 0, source: null, discount_code: "jane10" }, codes)).toBe("realtor");
    expect(bookingSource({ created_at: "", status: "confirmed", price_cents: 0, source: null, discount_code: null }, codes)).toBe("direct");
  });
});

describe("snapshotMetrics", () => {
  const rows = empty();
  rows.visits = [
    { day: "2026-12-13", source: "instagram" },
    { day: "2026-12-14", source: "instagram" },
    { day: "2026-12-15", source: "direct" },
    { day: "2026-12-21", source: "google" },
  ];
  rows.contacts = [
    { created_at: "2026-12-01T00:00:00Z", updated_at: "", kind: "realtor", stage: "partner", discount_code: "JANE10" },
    { created_at: "2026-12-16T00:00:00Z", updated_at: "", kind: "mover", stage: "contacted", discount_code: null },
  ];
  rows.bookings = [
    { created_at: "2026-12-15T10:00:00Z", status: "confirmed", price_cents: 12000, source: null, discount_code: "JANE10" },
    { created_at: "2026-12-16T10:00:00Z", status: "requested", price_cents: 9000, source: null, discount_code: null },
    { created_at: "2026-12-17T10:00:00Z", status: "cancelled", price_cents: 9000, source: null, discount_code: null },
    { created_at: "2026-12-10T10:00:00Z", status: "returned", price_cents: 8000, source: null, discount_code: null },
  ];
  rows.reviews = [
    { created_at: "2026-12-18T00:00:00Z", rating: 5 },
    { created_at: "2026-12-19T00:00:00Z", rating: 4 },
  ];
  rows.maxLeads = [
    { created_at: "2026-12-15T00:00:00Z", kind: "listing_agent", status: "contacted", status_at: "2026-12-16T00:00:00Z" },
    { created_at: "2026-12-15T00:00:00Z", kind: "moving_post", status: "new", status_at: null },
  ];
  const m = snapshotMetrics(rows, "2026-12-14", "2026-12-21");

  it("counts the week only", () => {
    expect(m.period.visitors).toBe(2);
    expect(m.period.visitsBySource).toEqual({ instagram: 1, direct: 1 });
    expect(m.period.requests).toBe(2);
    expect(m.period.bookings).toBe(1);
    expect(m.period.bookedCents).toBe(12000);
    expect(m.period.bookingsBySource).toEqual({ realtor: 1 });
    expect(m.period.reviews).toBe(2);
    expect(m.period.avgRating).toBe(4.5);
    expect(m.period.contactsAdded).toBe(1);
    expect(m.period.maxLeads).toEqual({ listing_agent: 1, moving_post: 1 });
    expect(m.period.maxContacted).toBe(1);
  });

  it("totals everything before the end", () => {
    expect(m.totals.visitors).toBe(3);
    expect(m.totals.bookings).toBe(2);
    expect(m.totals.bookedCents).toBe(20000);
    expect(m.totals.realtors).toBe(1);
    expect(m.totals.partners).toBe(1);
  });

  it("handles an empty business", () => {
    const e = snapshotMetrics(empty(), "2026-12-14", "2026-12-21");
    expect(e.period.avgRating).toBeNull();
    expect(e.totals.bookings).toBe(0);
  });
});
