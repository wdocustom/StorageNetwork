import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ coupons: [] as Record<string, unknown>[], sessions: [] as Record<string, unknown>[] }));
vi.mock("stripe", () => ({
  default: class {
    coupons = { create: async (c: Record<string, unknown>) => (calls.coupons.push(c), { id: "co_1" }) };
    checkout = { sessions: { create: async (s: Record<string, unknown>) => (calls.sessions.push(s), { url: "https://checkout.test/s" }) } };
  },
}));
vi.mock("@/lib/server/max-handoffs", () => ({ clientLink: (t: string) => `https://example.test/max/${t}` }));

import { maxClientCheckoutUrl } from "./max-client-checkout";
import { MAX_CLIENT_INTRO, maxClientIntroEligible } from "@/lib/max-clients";
import { maxFirstMonthEligible, maxIncludesPlan } from "@/lib/tote-business";

const client = { id: "c1", contact_email: "a@example.test", stripe_customer_id: null, max_link_token: "tok" };

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
  calls.coupons.length = 0;
  calls.sessions.length = 0;
});

describe("MAX on its own ($179): half off the first 3 months", () => {
  it("a first subscription gets a one-use 50% coupon for 3 months, instead of promo codes", async () => {
    expect(await maxClientCheckoutUrl({ ...client, max_marketing_status: "none" })).toBe("https://checkout.test/s");
    expect(calls.coupons[0]).toMatchObject({ percent_off: 50, duration: "repeating", duration_in_months: 3, max_redemptions: 1 });
    expect(calls.sessions[0]).toMatchObject({ discounts: [{ coupon: "co_1" }] });
    expect(calls.sessions[0].allow_promotion_codes).toBeUndefined();
    const item = (calls.sessions[0].line_items as { price_data: { unit_amount: number } }[])[0];
    expect(item.price_data.unit_amount).toBe(17900);
  });
  it("someone who had it before pays full price (promo codes still allowed)", async () => {
    await maxClientCheckoutUrl({ ...client, max_marketing_status: "canceled" });
    expect(calls.coupons).toHaveLength(0);
    expect(calls.sessions[0]).toMatchObject({ allow_promotion_codes: true });
    expect(calls.sessions[0].discounts).toBeUndefined();
  });
  it("intro rules", () => {
    expect(MAX_CLIENT_INTRO).toEqual({ percentOff: 50, months: 3 });
    expect(maxClientIntroEligible(null)).toBe(true);
    expect(maxClientIntroEligible("past_due")).toBe(false);
  });
});

describe("MAX with Marketing ($249)", () => {
  it("first month half off, once", () => {
    expect(maxFirstMonthEligible("none")).toBe(true);
    expect(maxFirstMonthEligible(undefined)).toBe(true);
    expect(maxFirstMonthEligible("canceled")).toBe(false);
  });
  it("includes the plan while on (past due included), never for MAX-only clients or network locations", () => {
    expect(maxIncludesPlan({ max_marketing_status: "active" })).toBe(true);
    expect(maxIncludesPlan({ max_marketing_status: "past_due" })).toBe(true);
    expect(maxIncludesPlan({ max_marketing_status: "canceled" })).toBe(false);
    expect(maxIncludesPlan({ max_marketing_status: "active", max_only: true })).toBe(false);
    expect(maxIncludesPlan({ max_marketing_status: "active", network_covers_plan: true })).toBe(false);
  });
});
