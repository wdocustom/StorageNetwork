/**
 * Booking pay-down: which plan bookings pay toward, the cap at the plan's
 * next charge, crediting a paid booking's share once, and taking it back on
 * a refund.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let bookings: Row[];
let businesses: Row[];
let balance: { customer: string; params: Row; key?: string }[];
let preview: number;
let stripeFails: boolean;

vi.mock("server-only", () => ({}));

/** A tiny in-memory stand-in for the Supabase query builder: eq/is/gt/gte/in/not filters, update, select. */
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const rows = () => (table === "tote_businesses" ? businesses : bookings);
      const filters: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const run = () => {
        const hit = rows().filter((r) => filters.every((f) => f(r)));
        if (patch) for (const r of hit) Object.assign(r, patch);
        return hit;
      };
      const chain: Record<string, unknown> = {
        select: () => chain,
        update: (p: Row) => ((patch = p), chain),
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), chain),
        is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), chain),
        gt: (k: string, v: number) => (filters.push((r) => (r[k] as number) > v), chain),
        gte: (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) >= v), chain),
        in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), chain),
        not: (k: string) => (filters.push((r) => r[k] != null), chain),
        maybeSingle: async () => ({ data: run()[0] ?? null }),
        single: async () => ({ data: run()[0] ?? null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
      };
      return chain;
    },
  }),
}));

const NOW = Math.floor(Date.now() / 1000);
const PERIOD_START = new Date((NOW - 10 * 86400) * 1000).toISOString();

vi.mock("@/lib/server/tote-booking-payments", () => ({
  bookingStripe: () => ({
    subscriptions: {
      retrieve: async (id: string) => {
        if (stripeFails) throw new Error("stripe down");
        return { id, status: "active", cancel_at_period_end: false, items: { data: [{ current_period_start: NOW - 10 * 86400, current_period_end: NOW + 20 * 86400 }] } };
      },
    },
    invoices: { createPreview: async () => ({ total: preview }) },
    customers: {
      createBalanceTransaction: async (customer: string, params: Row, opts?: { idempotencyKey?: string }) => {
        if (stripeFails) throw new Error("stripe down");
        balance.push({ customer, params, key: opts?.idempotencyKey });
        return { id: "cbtxn_1" };
      },
    },
  }),
}));

const { mainPlanSubscription, paydownShareFor, paydownStatus, creditPaydown, reversePaydown } = await import("./tote-paydown");

const core = { id: "biz-1", paydown_percent: 10, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_core", subscription_status: "active" };

beforeEach(() => {
  balance = [];
  preview = 24900;
  stripeFails = false;
  businesses = [{ ...core }];
  bookings = [];
});

describe("which plan bookings pay toward", () => {
  it("is the Core plan, or MAX with Marketing when it includes the plan", () => {
    expect(mainPlanSubscription(core)).toBe("sub_core");
    expect(mainPlanSubscription({ ...core, max_marketing_status: "active", max_marketing_subscription_id: "sub_max" })).toBe("sub_max");
  });
  it("is nothing for a comped MAX, a network-paid plan, MAX on its own, or no plan", () => {
    expect(mainPlanSubscription({ ...core, max_marketing_status: "active", max_marketing_subscription_id: "sub_max", max_comped: true })).toBeNull();
    expect(mainPlanSubscription({ ...core, network_covers_plan: true })).toBeNull();
    expect(mainPlanSubscription({ ...core, max_only: true, max_marketing_status: "active" })).toBeNull();
    expect(mainPlanSubscription({ ...core, subscription_status: "canceled" })).toBeNull();
    expect(mainPlanSubscription({ ...core, stripe_customer_id: null })).toBeNull();
  });
});

describe("the share at checkout", () => {
  it("is the picked percentage while the next charge isn't covered", async () => {
    expect(await paydownShareFor(core, 10000)).toBe(1000);
  });
  it("counts credited shares this period and open payment pages, and stops at the charge", async () => {
    bookings = [
      { business_id: "biz-1", platform_fee_cents: 20000, paydown_credited_at: PERIOD_START, paydown_reversed_at: null },
      // last period: doesn't count
      { business_id: "biz-1", platform_fee_cents: 9999, paydown_credited_at: "2000-01-01T00:00:00Z", paydown_reversed_at: null },
      // refunded: doesn't count
      { business_id: "biz-1", platform_fee_cents: 9999, paydown_credited_at: PERIOD_START, paydown_reversed_at: PERIOD_START },
      // an open payment page holds its share
      { business_id: "biz-1", platform_fee_cents: 4000, paydown_credited_at: null, payment_status: "pending", stripe_checkout_session_id: "cs_1", updated_at: new Date().toISOString() },
    ];
    const s = await paydownStatus(core);
    expect(s).toMatchObject({ nextChargeCents: 24900, coveredCents: 24000 });
    expect(await paydownShareFor(core, 10000)).toBe(900);
    bookings[0].platform_fee_cents = 20900;
    expect(await paydownShareFor(core, 10000)).toBe(0);
  });
  it("follows the next charge as Stripe will bill it (a half-off month caps at half)", async () => {
    preview = 4450;
    expect(await paydownShareFor(core, 100000)).toBe(4450);
  });
  it("is 0 when off, or when Stripe can't be reached (never blocks a booking)", async () => {
    expect(await paydownShareFor({ ...core, paydown_percent: null }, 10000)).toBe(0);
    stripeFails = true;
    expect(await paydownShareFor(core, 10000)).toBe(0);
  });
});

describe("crediting a paid booking's share", () => {
  it("credits it to the operator's billing account once", async () => {
    bookings = [{ id: "bk-1", business_id: "biz-1", platform_fee_cents: 1290, payment_status: "paid", paydown_credited_at: null, paydown_reversed_at: null }];
    await creditPaydown("bk-1");
    await creditPaydown("bk-1");
    expect(balance).toEqual([{ customer: "cus_1", params: expect.objectContaining({ amount: -1290, currency: "usd" }), key: "tote-paydown-bk-1" }]);
    expect(bookings[0].paydown_credited_at).toEqual(expect.any(String));
  });
  it("skips unpaid bookings and bookings with no share", async () => {
    bookings = [
      { id: "bk-2", business_id: "biz-1", platform_fee_cents: 1290, payment_status: "pending", paydown_credited_at: null },
      { id: "bk-3", business_id: "biz-1", platform_fee_cents: 0, payment_status: "paid", paydown_credited_at: null },
    ];
    await creditPaydown("bk-2");
    await creditPaydown("bk-3");
    expect(balance).toHaveLength(0);
  });
  it("lets a failed credit be tried again", async () => {
    bookings = [{ id: "bk-4", business_id: "biz-1", platform_fee_cents: 500, payment_status: "paid", paydown_credited_at: null, paydown_reversed_at: null }];
    stripeFails = true;
    await creditPaydown("bk-4");
    expect(bookings[0].paydown_credited_at).toBeNull();
    stripeFails = false;
    await creditPaydown("bk-4");
    expect(balance).toHaveLength(1);
  });
});

describe("a refunded booking", () => {
  it("takes back a share that was credited, once", async () => {
    bookings = [{ id: "bk-5", business_id: "biz-1", platform_fee_cents: 1290, payment_status: "refunded", paydown_credited_at: PERIOD_START, paydown_reversed_at: null }];
    await reversePaydown("bk-5");
    await reversePaydown("bk-5");
    expect(balance).toEqual([{ customer: "cus_1", params: expect.objectContaining({ amount: 1290 }), key: "tote-paydown-reverse-bk-5" }]);
  });
  it("never credits a share refunded before it was credited", async () => {
    bookings = [{ id: "bk-6", business_id: "biz-1", platform_fee_cents: 1290, payment_status: "paid", paydown_credited_at: null, paydown_reversed_at: null }];
    await reversePaydown("bk-6");
    await creditPaydown("bk-6");
    expect(balance).toHaveLength(0);
  });
});
