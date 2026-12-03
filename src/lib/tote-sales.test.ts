import { describe, expect, it } from "vitest";
import { customersFromBookings, normalizeContact } from "./tote-sales";

describe("tote sales", () => {
  it("normalizes a contact", () => {
    const r = normalizeContact({ name: "  Dana  Ruiz ", email: "Dana@Example.com ", kind: "realtor", stage: "talking", discount_code: "dana 10", next_follow_up: "2026-12-10" });
    expect(r).toEqual({
      ok: true,
      row: { name: "Dana Ruiz", company: null, kind: "realtor", stage: "talking", email: "dana@example.com", phone: null, discount_code: "DANA10", next_follow_up: "2026-12-10", notes: null },
    });
  });

  it("rejects bad input and defaults unknown kinds", () => {
    expect(normalizeContact({ name: " " }).ok).toBe(false);
    expect(normalizeContact({ name: "A", email: "nope" }).ok).toBe(false);
    expect(normalizeContact({ name: "A", phone: "12" }).ok).toBe(false);
    const r = normalizeContact({ name: "A", kind: "bogus" as never, stage: "x" as never, next_follow_up: "soon" });
    expect(r.ok && r.row.kind).toBe("other");
    expect(r.ok && r.row.stage).toBe("lead");
    expect(r.ok && r.row.next_follow_up).toBeNull();
  });

  it("rolls bookings up into customers", () => {
    const list = customersFromBookings([
      { customer_email: "a@x.com", customer_name: "Ann", customer_phone: null, status: "returned", price_cents: 12900, delivery_date: "2026-05-01" },
      { customer_email: "A@x.com", customer_name: "Ann B", customer_phone: "555", status: "confirmed", price_cents: 9900, delivery_date: "2026-11-01" },
      { customer_email: "b@x.com", customer_name: "Bo", customer_phone: null, status: "cancelled", price_cents: 9900, delivery_date: "2026-12-01" },
      { customer_email: "c@x.com", customer_name: "Cy", customer_phone: null, status: "requested", price_cents: 9900, delivery_date: "2026-12-01" },
    ]);
    expect(list).toEqual([{ email: "a@x.com", name: "Ann B", phone: "555", bookings: 2, spentCents: 22800, lastMove: "2026-11-01" }]);
  });
});
