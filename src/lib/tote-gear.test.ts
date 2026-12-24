import { describe, expect, it } from "vitest";
import { earlyPickups, gearNote, gearShort, type GearBooking } from "./tote-gear";
import { normalizeExtras, readExtras } from "./tote-extras";

const extras = readExtras([
  { id: "hand-truck", name: "Hand truck", price_cents: 3000, stock: 1 },
  { id: "extra-dolly", name: "Extra dolly", price_cents: 1000, adds_dollies: 1 },
  { id: "blanket", name: "Blanket", price_cents: 500, max_qty: 9 },
]);
const owned = { dollies: 3, extras };
const b = (id: string, from: string, to: string, o: Partial<GearBooking> = {}): GearBooking => ({
  id, status: "confirmed", payment_status: "paid", delivery_date: `2027-01-${from}`, pickup_date: `2027-01-${to}`, dolly_count: 0, extras: [], created_at: `2026-12-01T00:00:0${id}Z`, ...o,
});
const truck = { extras: [{ id: "hand-truck", name: "Hand truck", qty: 1 }] };
const note = (x: GearBooking, all: GearBooking[]) => gearNote(gearShort(x, all, owned), "Tue, Jan 5");

describe("gearShort", () => {
  it("tells the later booking to buy the second hand truck, not the first", () => {
    const [one, two] = [b("1", "05", "12", truck), b("2", "12", "19", truck)];
    expect(note(one, [one, two])).toBe("");
    expect(note(two, [one, two])).toBe("You need 1 more hand truck for this booking. Buy it by Tue, Jan 5 to complete it.");
  });
  it("is fine once the first is back, cancelled or never paid", () => {
    const two = b("2", "13", "19", truck);
    expect(note(two, [b("1", "05", "12", truck), two])).toBe("");
    for (const o of [{ status: "cancelled" }, { payment_status: "pending" }, { needs_approval_at: "x" }]) expect(note(b("2", "05", "12", truck), [b("1", "05", "12", { ...truck, ...o })])).toBe("");
  });
  it("counts dollies on the busiest day, and never more than the booking needs", () => {
    const all = [b("1", "01", "05", { dolly_count: 2 }), b("2", "06", "09", { dolly_count: 3 })];
    expect(gearShort(b("3", "04", "08", { dolly_count: 2 }), all, owned)).toEqual([{ one: "dolly", many: "dollies", qty: 2 }]);
    expect(gearShort(b("3", "04", "05", { dolly_count: 2 }), all, owned)[0].qty).toBe(1);
    expect(gearShort(b("3", "04", "08", { dolly_count: 2 }), all, { ...owned, dollies: null })).toEqual([]);
  });
  it("says both, and matches older bookings by name", () => {
    const one = b("1", "05", "12", { dolly_count: 3, extras: [{ name: "Hand Truck", qty: 1 }] });
    const two = b("2", "05", "12", { dolly_count: 2, ...truck });
    expect(note(two, [one])).toBe("You need 2 more dollies and 1 more hand truck for this booking. Buy them by Tue, Jan 5 to complete it.");
  });
  it("ignores extras nobody counts", () => {
    expect(note(b("1", "05", "12", { extras: [{ id: "blanket", name: "Blanket", qty: 9 }] }), [])).toBe("");
  });
});

describe("extra stock", () => {
  it("keeps zero, leaves blank out, refuses nonsense", () => {
    const n = (stock: unknown) => normalizeExtras([{ name: "Hand truck", price_cents: 1, stock }]);
    expect(n(0)).toMatchObject({ ok: true, extras: [{ stock: 0 }] });
    for (const v of ["", null, undefined]) expect(readExtras([{ name: "X", price_cents: 1, stock: v }])[0]).not.toHaveProperty("stock");
    expect(n(-1).ok).toBe(false);
  });
});

describe("earlyPickups", () => {
  const own = { totes: 100, dollies: 3, extras };
  const find = (x: GearBooking, all: GearBooking[]) => {
    const { pickups, left } = earlyPickups(x, all, own);
    return { who: pickups.map((p) => [p.booking.id, p.frees, p.sameDay]), left };
  };
  const me = b("9", "10", "20", { tote_count: 60 });

  it("finds the pickup that frees enough totes, the same day or up to 3 days after", () => {
    for (const [day, same] of [["10", true], ["13", false]] as const)
      expect(find(me, [b("1", "01", day, { tote_count: 50 })])).toEqual({ who: [["1", "50 totes", same]], left: [] });
    expect(find(me, [b("1", "01", "14", { tote_count: 50 })]).who).toEqual([]);
  });
  it("names no one when there's enough", () => {
    expect(find(me, [b("1", "01", "10", { tote_count: 40 })]).who).toEqual([]);
  });
  it("asks as few people as it takes, soonest first, and says what's still missing", () => {
    const all = [b("1", "01", "12", { tote_count: 50 }), b("2", "01", "10", { tote_count: 50 })];
    expect(find(me, all).who.map((w) => w[0])).toEqual(["2", "1"]);
    expect(find(b("9", "10", "20", { tote_count: 20 }), all).who.map((w) => w[0])).toEqual(["2"]);
    expect(find(b("9", "10", "20", { tote_count: 60, dolly_count: 5 }), all).left).toEqual([{ one: "dolly", many: "dollies", qty: 2 }]);
  });
  it("skips pickups that don't have what's short", () => {
    const all = [b("1", "01", "10", { tote_count: 5 }), b("2", "01", "11", truck)];
    expect(find(b("9", "10", "20", { tote_count: 5, ...truck }), all)).toEqual({ who: [["2", "1 hand truck", false]], left: [] });
  });
  it("gives a request waiting on an OK the last claim", () => {
    const later = b("9", "01", "10", { tote_count: 60 });
    expect(find({ ...me, id: "1", created_at: "2026-11-01T00:00:00Z", needs_approval_at: "x" }, [later]).who).toHaveLength(1);
  });
});
