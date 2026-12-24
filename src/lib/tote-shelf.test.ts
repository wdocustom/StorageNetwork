import { describe, expect, it } from "vitest";
import { findTotes, outByBooking, shelfByKind, type ShelfTote } from "./tote-shelf";

const t = (o: Partial<ShelfTote>): ShelfTote => ({ id: "t", code: "K7PQ2D9", label: null, status: "available", booking_id: null, booking_customer: null, ...o });

describe("tote shelf", () => {
  it("groups totes out by booking, soonest back first", () => {
    const out = (booking_id: string | null, booking_customer: string | null) => t({ status: "out", booking_id, booking_customer });
    const g = outByBooking([out(null, null), out("late", "Lee"), out("soon", "Sam"), out("soon", "Sam"), out("old", "Pat"), t({})], [
      { id: "late", pickup_date: "2027-01-09" },
      { id: "soon", pickup_date: "2026-12-20" },
    ]);
    expect(g.map((x) => [x.id, x.customer, x.due, x.totes.length])).toEqual([
      ["soon", "Sam", "2026-12-20", 2],
      ["late", "Lee", "2027-01-09", 1],
      ["old", "Pat", null, 1],
      ["", null, null, 1],
    ]);
  });
  it("groups the shelf by name, most first, nameless last", () => {
    const g = shelfByKind([t({}), t({}), t({}), t({ label: "Wardrobe" }), t({ label: "Large" }), t({ label: "Large" }), t({ label: "Large", status: "out" })]);
    expect(g.map((x) => [x.label, x.totes.length])).toEqual([["Large", 2], ["Wardrobe", 1], ["", 3]]);
  });
  it("finds by ID with or without the dash, name or customer", () => {
    const all = [t({ id: "a" }), t({ id: "b", code: "3XMV8RA", label: "Large 27-gal" }), t({ id: "c", code: "W1NC4HT", booking_customer: "Sam Lee", status: "retired" })];
    const ids = (q: string) => findTotes(all, q).map((x) => x.id);
    expect(ids("k7pq-2")).toEqual(["a"]);
    expect(ids("large 27-g")).toEqual(["b"]);
    expect(ids("sam l")).toEqual(["c"]);
    expect(ids(" ")).toEqual([]);
  });
});
