/**
 * Per-booking pricing: a business with no monthly plan pays Storage Network
 * 10% of each booking, taken from the customer's card payment. Monthly
 * businesses pay nothing per booking, and a per-booking business can't take
 * a booking without a card payment.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let business: Row;
let inserted: Row[];
let sessions: Row[];
let account: string | null;

const PKG = { id: "pkg-1", name: "Home", tote_count: 30, pricing_tiers: [{ duration_days: 7, price_cents: 12900 }], active: true };

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        update: () => chain,
        delete: () => chain,
        maybeSingle: async () => ({ data: table === "tote_businesses" ? business : PKG }),
        insert: (row: Row) => {
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "booking-1" }, error: null }) }) };
        },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/lib/server/tote-business-emails", () => ({ emailNewBooking: async () => {}, emailCustomerStatus: async () => {}, emailToteBusinessWelcome: async () => {} }));
vi.mock("@/lib/server/tote-booking-payments", () => ({
  bookingStripe: () => ({
    checkout: {
      sessions: {
        create: async (params: Row) => {
          sessions.push(params);
          return { id: "cs_1", url: "https://checkout.example/cs_1" };
        },
      },
    },
  }),
  businessStripeAccount: async () => account,
  finalizeToteBookingPayment: async () => "paid",
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Map([["host", "demo.storage-network.app"]]) }));

const { requestToteBooking } = await import("./tote-business");

const input = {
  slug: "demo",
  packageId: "pkg-1",
  durationDays: 7,
  name: "Pat Doe",
  email: "pat@example.com",
  address: "1 Main St",
  zip: "68102",
  deliveryDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
  agree: true,
  signature: "Pat Doe",
};

beforeEach(() => {
  inserted = [];
  sessions = [];
  account = "acct_biz";
  business = {
    id: "biz-1",
    plan: "own_brand",
    name: "Demo Totes",
    city: "omaha",
    slug: "demo",
    status: "live",
    subscription_status: "none",
    billing: "per_booking",
    service_zips: ["68102"],
    min_notice_days: 1,
    contact_email: "owner@example.com",
    contact_phone: null,
    owner_id: "owner-1",
    payments_enabled: true,
    state: "NE",
    legal_name: "Demo Totes LLC",
    legal_county: "Douglas",
    agreement_terms: { extra_week_cents: 3900 },
    created_at: "2026-11-01T00:00:00Z",
    extras: [{ id: "week", name: "Extra week", price_cents: 4900, max_qty: 2, adds_days: 7, adds_totes: 0 }],
  };
});

describe("booking a per-booking business", () => {
  it("takes 10% of the payment as the application fee and records it", async () => {
    const res = await requestToteBooking(input);
    expect(res).toMatchObject({ ok: true, checkoutUrl: "https://checkout.example/cs_1" });
    expect(inserted[0].platform_fee_cents).toBe(1290);
    expect((sessions[0].payment_intent_data as Row).application_fee_amount).toBe(1290);
  });

  it("refuses a booking it can't charge (card payments off)", async () => {
    business.payments_enabled = false;
    const res = await requestToteBooking(input);
    expect(res.ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("refuses a booking when Stripe isn't connected", async () => {
    account = null;
    const res = await requestToteBooking(input);
    expect(res.ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });
});

describe("booking a monthly business", () => {
  it("takes no fee", async () => {
    Object.assign(business, { billing: "monthly", subscription_status: "active" });
    const res = await requestToteBooking(input);
    expect(res.ok).toBe(true);
    expect(inserted[0].platform_fee_cents).toBe(0);
    expect((sessions[0].payment_intent_data as Row).application_fee_amount).toBeUndefined();
  });
});

describe("the rental agreement", () => {
  it("won't book without the box checked and a typed name", async () => {
    expect((await requestToteBooking({ ...input, agree: false })).ok).toBe(false);
    expect((await requestToteBooking({ ...input, signature: " . " })).ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("keeps the signed document, filled in for this business, with the booking", async () => {
    await requestToteBooking(input);
    const row = inserted[0];
    expect(row.agreement_signed_name).toBe("Pat Doe");
    expect(row.agreement_signed_at).toBeTruthy();
    const text = JSON.stringify(row.agreement_doc);
    expect(text).toContain("Demo Totes LLC d/b/a Demo Totes");
    expect(text).toContain("State of Nebraska");
    expect(text).toContain("Douglas County, Nebraska");
    expect(text).toContain("$39");
  });

  it("keeps the card on file for charges the agreement allows", async () => {
    await requestToteBooking(input);
    expect(sessions[0].customer_creation).toBe("always");
    expect((sessions[0].payment_intent_data as Row).setup_future_usage).toBe("off_session");
  });
});

describe("extras", () => {
  it("charges for them, lengthens the rental, and takes the fee on the full total", async () => {
    await requestToteBooking({ ...input, extras: { week: 1, bogus: 3 } });
    const row = inserted[0];
    expect(row.price_cents).toBe(12900 + 4900);
    expect(row.package_price_cents).toBe(12900);
    expect(row.duration_days).toBe(14);
    expect(row.extras).toEqual([{ name: "Extra week", unit_cents: 4900, qty: 1 }]);
    expect(row.platform_fee_cents).toBe(1780);
    const items = sessions[0].line_items as Row[];
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ quantity: 1, price_data: { unit_amount: 4900 } });
  });
});
