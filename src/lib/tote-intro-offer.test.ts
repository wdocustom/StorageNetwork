import { describe, expect, it } from "vitest";
import { feePercent, inIntro, introCents, introEndsFrom, introMonthsLeft, nextBillingChange, perBookingFeeCents, TOTES_ADDON_PRICE_CENTS } from "./tote-business";

const now = new Date("2026-12-03T12:00:00Z");

describe("intro offer", () => {
  it("is half price for 3 months from signup", () => {
    expect(TOTES_ADDON_PRICE_CENTS).toBe(1499);
    expect(introCents(1499)).toBe(750);
    expect(introCents(11900)).toBe(5950);
    expect(feePercent(true)).toBe(5);
    expect(feePercent(false)).toBe(10);
    expect(perBookingFeeCents(10000, true)).toBe(500);
    expect(introEndsFrom(now).toISOString()).toBe("2027-03-03T12:00:00.000Z");
  });
  it("counts the months left, rounding up", () => {
    expect(introMonthsLeft("2027-03-03T12:00:00Z", now)).toBe(3);
    expect(introMonthsLeft("2027-02-10T00:00:00Z", now)).toBe(3);
    expect(introMonthsLeft("2027-01-20T00:00:00Z", now)).toBe(2);
    expect(introMonthsLeft("2026-12-04T00:00:00Z", now)).toBe(1);
    expect(introMonthsLeft("2026-12-01T00:00:00Z", now)).toBe(0);
    expect(introMonthsLeft(null, now)).toBe(0);
    expect(inIntro(null, now)).toBe(false);
  });
});

describe("switching how you pay", () => {
  it("is allowed once every 3 months", () => {
    expect(nextBillingChange(null, now)).toBeNull();
    expect(nextBillingChange("2026-11-01T00:00:00Z", now)?.toISOString()).toBe("2027-02-01T00:00:00.000Z");
    expect(nextBillingChange("2026-09-01T00:00:00Z", now)).toBeNull();
  });
});
