import { describe, expect, it } from "vitest";
import { gearNote, gearShort, type GearBooking } from "./tote-gear";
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
