import { describe, expect, it } from "vitest";
import { changePatch, changesOpen, checkChange, describeChange, extraWeekCents, hasTotes, packingOpen, rentalHeadline, type ChangeBooking, type ChangeRules } from "./tote-changes";

const b: ChangeBooking = {
  status: "confirmed", delivery_date: "2026-12-30", pickup_date: "2027-01-13", pickup_requested_at: null, duration_days: 14,
  delivery_window: null, pickup_window: null, delivery_address: "1 Main St", delivery_zip: "68102", pickup_address: null, pickup_zip: null,
};
const out = { ...b, status: "delivered", delivery_date: "2026-12-20", pickup_date: "2027-01-03" };
const r: ChangeRules = { today: "2026-12-26", minNoticeDays: 2, closedWeekdays: [0], blocks: [], timeWindows: ["8–11 AM"], serviceZips: [], weekCents: 4900, feeTo: (z) => (z === "68999" ? 3000 : 0), businessName: "Otter Haul" };
const err = (x: ReturnType<typeof checkChange>) => (x.ok ? "" : x.error);

describe("where the rental is", () => {
  it("knows when the totes are with them", () => {
    expect(hasTotes(b, "2026-12-30")).toBe(false);
    expect(hasTotes(b, "2026-12-31")).toBe(true); // nobody marked it delivered
    expect(hasTotes({ ...b, status: "requested" }, "2026-12-31")).toBe(false);
  });
  it("shows the packing list from five days before", () => {
    expect(packingOpen(b, "2026-12-24")).toBe(false);
    expect(packingOpen(b, "2026-12-25")).toBe(true);
    expect(packingOpen({ ...b, status: "requested" }, "2026-12-29")).toBe(false);
    expect(packingOpen(out, "2026-12-26")).toBe(true);
  });
  it("says what's next", () => {
    const say = (x: object, t: string) => rentalHeadline({ ...b, ...x }, t, "Riley");
    expect(say({}, "2026-12-26")).toBe("Drop-off is Wednesday.");
    expect(say({}, "2026-12-29")).toBe("Drop-off is tomorrow.");
    expect(say({ delivery_date: "2027-02-10" }, "2026-12-26")).toBe("Drop-off is February 10.");
    expect(say({ status: "delivered" }, "2027-01-03")).toBe("10 days left to pack.");
    expect(say({ status: "delivered" }, "2027-01-12")).toBe("Pickup is tomorrow.");
    expect(say({ status: "delivered" }, "2027-01-15")).toBe("Your pickup was due January 13.");
    expect(say({ status: "delivered", pickup_requested_at: "x" }, "2027-01-03")).toBe("Packed and ready.");
  });
});

describe("asking for a change", () => {
  it("prices extra weeks and moves the pickup", () => {
    const x = checkChange({ kind: "longer", weeks: 2 }, b, r);
    expect(x.ok && x.row).toMatchObject({ pickup_date: "2027-01-27", add_days: 14, price_cents: 9800 });
    expect(x.ok && describeChange(x.row)).toBe("2 more weeks, with pickup Wed, Jan 27");
    expect(x.ok && changePatch(x.row, b)).toEqual({ pickup_date: "2027-01-27", duration_days: 28 });
    expect(err(checkChange({ kind: "longer", weeks: 9 }, b, r))).toContain("1 to 4");
    expect(err(checkChange({ kind: "longer", weeks: 1 }, out, r))).toContain("Closed on Sundays");
  });
  it("uses the add-on's price, else the agreement's, and the late price once it's late", () => {
    const biz = { extras: [{ id: "w", name: "Extra week", price_cents: 1500, max_qty: 4, adds_days: 7 }], agreement_terms: { extra_week_cents: 4000, extra_week_advance_cents: 2000 } };
    expect(extraWeekCents(biz, false)).toBe(1500);
    expect(extraWeekCents({ ...biz, extras: [] }, false)).toBe(2000);
    expect(extraWeekCents(biz, true)).toBe(4000);
  });
  it("moves both days before the drop-off, only the pickup after it", () => {
    const x = checkChange({ kind: "dates", deliveryDate: "2027-01-05" }, b, r);
    expect(x.ok && x.row).toMatchObject({ delivery_date: "2027-01-05", pickup_date: "2027-01-19", price_cents: 0 });
    expect(err(checkChange({ kind: "dates", deliveryDate: "2026-12-27" }, b, r))).toContain("earliest");
    expect(err(checkChange({ kind: "dates", deliveryDate: "2026-12-30" }, b, r))).toContain("what you have now");
    expect(checkChange({ kind: "dates", deliveryDate: "2026-12-30", deliveryWindow: "8–11 AM" }, b, r).ok).toBe(true);
    const p = checkChange({ kind: "dates", pickupDate: "2026-12-30", deliveryDate: "2027-05-01" }, out, r);
    expect(p.ok && p.row).toMatchObject({ delivery_date: null, pickup_date: "2026-12-30" });
    expect(err(checkChange({ kind: "dates", pickupDate: "2027-01-12" }, out, r))).toContain("keep them longer");
  });
  it("checks addresses, and charges the difference for a farther one", () => {
    const x = checkChange({ kind: "address", address: "9 Oak St", zip: "68999" }, b, r);
    expect(x.ok && x.row).toMatchObject({ delivery_address: "9 Oak St", price_cents: 3000 });
    expect(err(checkChange({ kind: "address", address: "9 Oak St", zip: "68999" }, b, { ...r, serviceZips: ["68102"] }))).toContain("doesn't deliver");
    expect(err(checkChange({ kind: "address", address: "9 Oak St", zip: "68999" }, out, r))).toContain("Enter the new one");
    expect(checkChange({ kind: "address", pickupAddress: "9 Oak St", pickupZip: "68131" }, out, r).ok).toBe(true);
  });
  it("closes once they're packed, picked up or not confirmed", () => {
    for (const x of [{ status: "requested" }, { status: "returned" }, { pickup_requested_at: "x" }]) expect(changesOpen({ ...b, ...x }, r.today)).toEqual([]);
    // Overdue: more time, not another free day
    expect(changesOpen({ ...out, pickup_date: "2026-12-20" }, r.today)).toEqual(["longer", "address"]);
  });
});
