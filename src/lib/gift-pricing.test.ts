import { describe, expect, it } from "vitest";
import { businessPriceCents, giftQuote } from "./gift-pricing";

const pkgs = [
  { tote_count: 15, pricing_tiers: [{ duration_days: 7, price_cents: 7900 }, { duration_days: 14, price_cents: 9900 }] },
  { tote_count: 30, pricing_tiers: [{ duration_days: 7, price_cents: 14900 }, { duration_days: 14, price_cents: 17900 }] },
  { tote_count: 50, pricing_tiers: [{ duration_days: 7, price_cents: 18900 }] },
];

describe("gift pricing", () => {
  it("uses the business's cheapest package with enough totes", () => {
    expect(businessPriceCents(pkgs, 20, 7)).toBe(14900);
    expect(businessPriceCents(pkgs, 30, 14)).toBe(17900);
    expect(businessPriceCents(pkgs, 40, 7)).toBe(18900);
  });

  it("covers longer rentals with extra weeks, or a longer tier", () => {
    // 50 totes for 14 days: only a 7-day price, plus one extra week
    expect(businessPriceCents(pkgs, 50, 14, 4900)).toBe(23800);
    // no extra-week price: can't price 14 days from a 7-day package
    expect(businessPriceCents([pkgs[2]], 50, 14, 0)).toBeNull();
    // 10 days: the 14-day tier, unless a week more is cheaper
    expect(businessPriceCents([pkgs[1]], 30, 10, 0)).toBe(17900);
    expect(businessPriceCents([pkgs[1]], 30, 10, 2000)).toBe(16900);
  });

  it("prices per tote past its largest package", () => {
    expect(businessPriceCents(pkgs, 60, 7)).toBe(Math.ceil((18900 * 60) / 50));
  });

  it("adds 15% for Storage Network, rounded up to a dollar, and pays the business its price", () => {
    expect(giftQuote({ packages: pkgs, totes: 30, days: 7 })).toEqual({ businessCents: 14900, deliveryCents: 0, realtorCents: 17200 });
    expect(giftQuote({ packages: pkgs, totes: 30, days: 7, distanceFees: [{ over_miles: 30, price_cents: 3000 }], miles: 35 })).toEqual({
      businessCents: 17900,
      deliveryCents: 3000,
      realtorCents: 20600,
    });
    expect(giftQuote({ packages: [], totes: 30, days: 7 })).toBeNull();
  });
});
