import { describe, expect, it } from "vitest";
import { inIntro, introCents, introEndsFrom, introMonthsLeft, paydownShareCents, PAYDOWN_PERCENTS, TOTES_ADDON_PRICE_CENTS } from "./tote-business";

const now = new Date("2026-12-03T12:00:00Z");

describe("intro offer", () => {
  it("is half price for 3 months from signup", () => {
    expect(TOTES_ADDON_PRICE_CENTS).toBe(1499);
    expect(introCents(1499)).toBe(750);
    expect(introCents(11900)).toBe(5950);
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

describe("booking pay-down", () => {
  it("takes the picked share of each booking, only up to what's left of the plan's charge", () => {
    expect(PAYDOWN_PERCENTS).toEqual([5, 10, 15, 20, 25]);
    // $249 plan, 10%: five $100 bookings put $50 toward it
    let left = 24900;
    let covered = 0;
    for (let i = 0; i < 5; i++) {
      const share = paydownShareCents(10000, 10, left);
      covered += share;
      left -= share;
    }
    expect(covered).toBe(5000);
    expect(24900 - covered).toBe(19900);
    // 30 bookings at $15 each: only $249 is taken, then nothing
    left = 24900;
    covered = 0;
    const shares: number[] = [];
    for (let i = 0; i < 30; i++) {
      const share = paydownShareCents(15000, 10, left);
      shares.push(share);
      covered += share;
      left -= share;
    }
    expect(covered).toBe(24900);
    expect(shares[15]).toBe(1500);
    expect(shares[16]).toBe(900);
    expect(shares.slice(17).every((x) => x === 0)).toBe(true);
  });
  it("takes nothing when off, covered, or given a bad percentage", () => {
    expect(paydownShareCents(10000, null, 24900)).toBe(0);
    expect(paydownShareCents(10000, 10, 0)).toBe(0);
    expect(paydownShareCents(10000, 0, 24900)).toBe(0);
    expect(paydownShareCents(10000, 80, 24900)).toBe(0);
    expect(paydownShareCents(1999, 5, 24900)).toBe(100);
  });
});
