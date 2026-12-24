import { describe, expect, it, vi } from "vitest";
import { addBillingMonths, billFromSubscription, billWords, type SubLike } from "./plan-bill";

vi.mock("@/lib/server/tote-booking-payments", () => ({ bookingStripe: () => null }));
import { planBill } from "./server/plan-bill";

const at = (m: number, d: number, y = 2026) => Date.UTC(y, m - 1, d, 18) / 1000;
const half = (end: number | null, duration = "repeating") => ({ end, source: { coupon: { percent_off: 50, amount_off: null, duration } } });
const sub = (o: Partial<SubLike> = {}): SubLike => ({
  status: "active", cancel_at_period_end: false, billing_cycle_anchor: at(12, 24),
  items: { data: [{ quantity: 1, current_period_start: at(12, 24), current_period_end: at(1, 24, 2027), price: { unit_amount: 24900, recurring: { interval: "month" } } }] },
  discounts: [], latest_invoice: { amount_paid: 24900, total: 24900, subtotal: 24900, created: at(12, 24), status: "paid" }, ...o,
});

describe("what a business pays", () => {
  it("half off for 3 months: every charge, and the day the regular price starts", () => {
    // The discount starts a few seconds after the billing date
    const b = billFromSubscription("MAX with Marketing", sub({ discounts: [half(at(3, 24, 2027) + 3)], latest_invoice: { amount_paid: 3518, total: 3518, subtotal: 24900, created: at(12, 24), status: "paid" } }));
    expect(b).toMatchObject({ kind: "promo", percentOff: 50, lastPaid: { cents: 3518 } });
    expect(b.upcoming.map((c) => [c.at.slice(0, 10), c.cents])).toEqual([["2027-01-24", 12450], ["2027-02-24", 12450], ["2027-03-24", 24900]]);
    expect(billWords(b)).toMatchObject({ badge: "Half off", line: "$124.50/month for now. $249/month starts Mar 24, 2027." });
  });
  it("first month half off", () => {
    const b = billFromSubscription("MAX with Marketing", sub({ discounts: [half(null, "once")], latest_invoice: { amount_paid: 12450, total: 12450, subtotal: 24900, created: at(12, 24), status: "paid" } }));
    expect(billWords(b)).toMatchObject({ badge: "Half off", line: "This month is discounted. $249/month starts Jan 24, 2027." });
  });
  it("regular price, no end to a discount, failed and canceled", () => {
    expect(billWords(billFromSubscription("X", sub()))).toMatchObject({ badge: "$249/month", line: "Regular price. Next charge Jan 24, 2027." });
    const forever = billFromSubscription("X", sub({ discounts: [half(null, "forever")] }));
    expect(forever).toMatchObject({ kind: "promo", fullFrom: null, upcoming: [{ cents: 12450 }] });
    expect(billWords(forever).line).toContain("no end date");
    expect(billFromSubscription("X", sub({ status: "past_due" })).kind).toBe("past_due");
    expect(billWords(billFromSubscription("X", sub({ cancel_at_period_end: true }))).line).toContain("until Jan 24, 2027");
  });
  it("bills on the 31st where there is one", () => {
    const d = (n: number) => new Date(addBillingMonths(at(1, 31, 2027), n) * 1000).toISOString().slice(0, 10);
    expect([d(1), d(2)]).toEqual(["2027-02-28", "2027-03-31"]);
  });
  it("knows free, network-paid and not started without asking Stripe", async () => {
    const row = { plan: "own_brand", subscription_status: "active", max_marketing_status: "none" };
    expect((await planBill(row)).kind).toBe("free");
    expect(await planBill({ ...row, max_marketing_status: "active", max_comped: true })).toMatchObject({ kind: "free", plan: "MAX with Marketing" });
    expect((await planBill({ ...row, network_covers_plan: true })).kind).toBe("network");
    expect(await planBill({ ...row, subscription_status: "none", intro_ends_at: new Date(Date.now() + 40 * 864e5).toISOString() })).toMatchObject({ kind: "none", offer: expect.stringContaining("$44.50/month for 2 months") });
    expect(await planBill({ ...row, max_only: true, max_marketing_status: "active", max_marketing_subscription_id: "s", max_intro_months: 3 })).toMatchObject({ plan: "Leads Only", kind: "unknown", offer: expect.stringContaining("3 months") });
    // On MAX already: nothing is waiting
    expect((await planBill({ ...row, max_marketing_status: "active", max_marketing_subscription_id: "s", max_intro_months: 3 })).offer).toBeNull();
  });
  it("adds half-off months given after the first bill", () => {
    // Given an hour after they started: 2 more bills, not 3
    const b = billFromSubscription("X", sub({ discounts: [half(at(2, 24, 2027) + 3600)] }));
    expect(b.upcoming.map((c) => c.cents)).toEqual([12450, 12450, 24900]);
    expect(b.fullFrom!.slice(0, 10)).toBe("2027-03-24");
  });
});
