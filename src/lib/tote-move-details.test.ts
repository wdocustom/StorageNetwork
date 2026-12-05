import { describe, expect, it } from "vitest";
import { checkMoveDetails, type MoveDetailsRules } from "./tote-move-details";

const rules: MoveDetailsRules = {
  today: "2026-12-05",
  minNoticeDays: 2,
  durationDays: 14,
  serviceZips: ["68102", "68104"],
  closedWeekdays: [0], // Sundays
  blocks: [],
  timeWindows: [],
  businessName: "Omaha Totes",
};
const ok = { deliveryDate: "2026-12-08", address: "1 Main St", zip: "68102", phone: "(402) 555-0100" };

describe("checkMoveDetails", () => {
  it("works out the pickup date and cleans the row", () => {
    const r = checkMoveDetails({ ...ok, address: "  1   Main St ", notes: " gate 12 " }, rules);
    expect(r).toEqual({
      ok: true,
      row: expect.objectContaining({ delivery_date: "2026-12-08", pickup_date: "2026-12-22", delivery_address: "1 Main St", notes: "gate 12", pickup_address: null }),
    });
  });

  it("holds to the notice period", () => {
    expect(checkMoveDetails({ ...ok, deliveryDate: "2026-12-06" }, rules)).toEqual({ ok: false, error: "The earliest delivery date is 2026-12-07." });
  });

  it("refuses closed days, for drop-off and pickup", () => {
    expect(checkMoveDetails({ ...ok, deliveryDate: "2026-12-13" }, rules).ok).toBe(false); // a Sunday
    expect(checkMoveDetails({ ...ok, deliveryDate: "2026-12-07" }, { ...rules, durationDays: 6 }).ok).toBe(false); // pickup Sunday
  });

  it("checks the service area for both addresses", () => {
    expect(checkMoveDetails({ ...ok, zip: "10001" }, rules)).toEqual({ ok: false, error: "Omaha Totes doesn't deliver to 10001 yet." });
    expect(checkMoveDetails({ ...ok, pickupAddress: "9 New Rd", pickupZip: "10001" }, rules).ok).toBe(false);
    const moved = checkMoveDetails({ ...ok, pickupAddress: "9 New Rd", pickupZip: "68104" }, rules);
    expect(moved.ok && moved.row.pickup_zip).toBe("68104");
  });

  it("needs a reachable phone", () => {
    expect(checkMoveDetails({ ...ok, phone: "" }, rules).ok).toBe(false);
    expect(checkMoveDetails({ ...ok, phone: "555-0100" }, rules).ok).toBe(false);
  });

  it("needs time windows when the business offers them", () => {
    const w = { ...rules, timeWindows: ["Morning", "Afternoon"] };
    expect(checkMoveDetails(ok, w)).toEqual({ ok: false, error: "Pick a delivery time." });
    expect(checkMoveDetails({ ...ok, deliveryWindow: "Morning", pickupWindow: "Noon" }, w)).toEqual({ ok: false, error: "Pick a pickup time." });
    expect(checkMoveDetails({ ...ok, deliveryWindow: "Morning", pickupWindow: "Afternoon" }, w).ok).toBe(true);
  });
});
