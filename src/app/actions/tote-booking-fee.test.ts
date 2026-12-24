/**
 * Booking checkout. Every business is on a flat monthly plan; with pay-down
 * on, the operator's chosen share of a card booking (capped at what's left of
 * the plan's next charge) rides on the payment as the application fee.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let business: Row;
let inserted: Row[];
let sessions: Row[];
let account: string | null;
let discount: Row | null;
let coupons: Row[];
let usedRows: Row[];
let blockedRows: Row[];
let rpcs: { name: string; args: Row }[];
let claim: Row;
let updates: Row[];
let approvalEmails: Row[];
/** What's left of the plan's next charge this period, for pay-down */
let paydownLeft: number;

const PKG = { id: "pkg-1", name: "Home", tote_count: 30, dolly_count: 0, pricing_tiers: [{ duration_days: 7, price_cents: 12900 }], active: true };

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    rpc: (name: string, args: Row) => {
      rpcs.push({ name, args });
      return { single: async () => ({ data: claim, error: null }) };
    },
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        neq: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: async () => ({ data: table === "tote_business_bookings" ? usedRows : table === "tote_business_blocked_dates" ? blockedRows : [] }),
        update: (row: Row) => {
          updates.push(row);
          return chain;
        },
        delete: () => chain,
        maybeSingle: async () => ({ data: table === "tote_businesses" ? business : table === "tote_business_discounts" ? discount : PKG }),
        insert: (row: Row) => {
          inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "booking-1", access_token: "tok-1" }, error: null }) }) };
        },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailNewBooking: async () => {},
  emailCustomerStatus: async () => {},
  emailToteBusinessWelcome: async () => {},
  emailNeedsApproval: async (_biz: Row, b: Row, short: Row) => void approvalEmails.push({ ...b, short }),
  emailBookingReady: async () => {},
}));
vi.mock("@/lib/server/push", () => ({ pushToToteOwner: async () => 0 }));
vi.mock("@/lib/server/tote-booking-payments", () => ({
  bookingStripe: () => ({
    coupons: {
      create: async (params: Row) => {
        coupons.push(params);
        return { id: "co_1" };
      },
    },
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
vi.mock("@/lib/server/tote-paydown", () => ({
  PAYDOWN_COLUMNS: "id",
  paydownShareFor: async (b: Row, total: number) => (b.paydown_percent ? Math.min(Math.round((total * (b.paydown_percent as number)) / 100), paydownLeft) : 0),
  paydownStatus: async () => null,
  reversePaydown: async () => {},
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
  agree: true,
  // A month out (the demo business is open every day)
  deliveryDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
};

beforeEach(() => {
  inserted = [];
  sessions = [];
  account = "acct_biz";
  discount = null;
  coupons = [];
  usedRows = [];
  blockedRows = [];
  rpcs = [];
  claim = { ok: true, totes_short: 0, dollies_short: 0 };
  updates = [];
  approvalEmails = [];
  paydownLeft = 100_000;
  business = {
    id: "biz-1",
    plan: "own_brand",
    name: "Demo Totes",
    city: "omaha",
    slug: "demo",
    status: "live",
    subscription_status: "active",
    billing: "monthly",
    paydown_percent: 10,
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

describe("pay-down: a share of each booking toward the plan", () => {
  it("takes the operator's percentage as the application fee and records it", async () => {
    const res = await requestToteBooking(input);
    expect(res).toMatchObject({ ok: true, checkoutUrl: "https://checkout.example/cs_1" });
    expect(inserted[0].platform_fee_cents).toBe(1290);
    expect((sessions[0].payment_intent_data as Row).application_fee_amount).toBe(1290);
  });

  it("takes only what's left of the plan's charge, then nothing", async () => {
    paydownLeft = 500;
    await requestToteBooking(input);
    expect(inserted[0].platform_fee_cents).toBe(500);
    paydownLeft = 0;
    await requestToteBooking(input);
    expect(inserted[1].platform_fee_cents).toBe(0);
    expect((sessions[1].payment_intent_data as Row).application_fee_amount).toBeUndefined();
  });

  it("takes no share when it's off", async () => {
    business.paydown_percent = null;
    const res = await requestToteBooking(input);
    expect(res.ok).toBe(true);
    expect(inserted[0].platform_fee_cents).toBe(0);
    expect((sessions[0].payment_intent_data as Row).application_fee_amount).toBeUndefined();
  });

  it("still books without card payments, with no share", async () => {
    business.payments_enabled = false;
    const res = await requestToteBooking(input);
    expect(res.ok).toBe(true);
    expect(inserted[0].platform_fee_cents).toBe(0);
    expect(sessions).toHaveLength(0);
  });
});

describe("a business without an active plan", () => {
  it("can't take bookings", async () => {
    business.subscription_status = "canceled";
    expect((await requestToteBooking(input)).ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });
});

describe("the rental agreement", () => {
  it("won't book without the box checked and a full name (their signature)", async () => {
    expect((await requestToteBooking({ ...input, agree: false })).ok).toBe(false);
    expect((await requestToteBooking({ ...input, name: " . " })).ok).toBe(false);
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
  it("charges for them, lengthens the rental, and takes the share on the full total", async () => {
    await requestToteBooking({ ...input, extras: { week: 1, bogus: 3 } });
    const row = inserted[0];
    expect(row.price_cents).toBe(12900 + 4900);
    expect(row.package_price_cents).toBe(12900);
    expect(row.duration_days).toBe(14);
    expect(row.extras).toEqual([{ id: "week", name: "Extra week", unit_cents: 4900, qty: 1 }]);
    expect(row.platform_fee_cents).toBe(1780);
    const items = sessions[0].line_items as Row[];
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ quantity: 1, price_data: { unit_amount: 4900 } });
  });
});

describe("booking with just a name and email", () => {
  it("claims the dates, holds the totes while they pay, and leaves the address for later", async () => {
    const res = await requestToteBooking({ ...input, holdId: "00000000-0000-4000-8000-000000000001", holdToken: "00000000-0000-4000-8000-000000000002" });
    expect(res.ok).toBe(true);
    expect(rpcs).toEqual([
      {
        name: "claim_rental_dates",
        args: {
          p_booking: "booking-1",
          p_delivery: input.deliveryDate,
          p_pickup: new Date(Date.parse(`${input.deliveryDate}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10),
          p_hold: "00000000-0000-4000-8000-000000000001",
          p_token: "00000000-0000-4000-8000-000000000002",
          p_hold_minutes: 36,
        },
      },
    ]);
    // The payment page closes before the hold ends, and backing out releases it
    const expiresIn = (sessions[0].expires_at as number) - Date.now() / 1000;
    expect(expiresIn).toBeGreaterThan(30 * 60);
    expect(expiresIn).toBeLessThan(36 * 60);
    expect(sessions[0].cancel_url).toContain("unpaid=tok-1");
    expect(inserted[0]).not.toHaveProperty("delivery_address");
    expect(inserted[0]).toMatchObject({ customer_name: "Pat Doe", customer_email: "pat@example.com", agreement_signed_name: "Pat Doe" });
    const item = (sessions[0].line_items as Row[])[0] as { price_data: { product_data: Row } };
    expect(item.price_data.product_data.description).toBeUndefined();
  });

  it("needs a drop-off day the business can take", async () => {
    expect((await requestToteBooking({ ...input, deliveryDate: "" })).ok).toBe(false);
    expect((await requestToteBooking({ ...input, deliveryDate: new Date().toISOString().slice(0, 10) })).ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("never turns a customer away when the totes don't fit: it waits for the owner's OK, unpaid", async () => {
    claim = { ok: false, totes_short: 18, dollies_short: 0 };
    const res = await requestToteBooking(input);
    expect(res).toEqual({ ok: true, token: "tok-1", request: true });
    // No payment page now: they pay from the link once the owner approves
    expect(sessions).toHaveLength(0);
    expect(updates[0]).toMatchObject({ payment_status: "unpaid", platform_fee_cents: 0, delivery_date: input.deliveryDate, hold_expires_at: null });
    expect(updates[0].needs_approval_at).toEqual(expect.any(String));
    expect(approvalEmails).toEqual([expect.objectContaining({ customer_name: "Pat Doe", short: 18 })]);
  });

  it("short on dollies only, it books and pays as usual: the owner is told what to buy", async () => {
    PKG.dolly_count = 1;
    business.extras = [{ id: "dolly", name: "Dolly", price_cents: 1500, max_qty: 4, adds_days: 0, adds_totes: 0, adds_dollies: 1 }];
    claim = { ok: false, totes_short: 0, dollies_short: 1 };
    const res = await requestToteBooking({ ...input, extras: { dolly: 2 } });
    PKG.dolly_count = 0;
    expect(res).toMatchObject({ ok: true });
    expect(res).not.toHaveProperty("request");
    expect(inserted[0]).toMatchObject({ tote_count: 30, dolly_count: 3, extras: [{ id: "dolly", name: "Dolly", unit_cents: 1500, qty: 2 }] });
    expect(sessions).toHaveLength(1);
    expect(approvalEmails).toHaveLength(0);
  });

  it("asks for approval, without a claim, when the package needs more totes than the business owns", async () => {
    business.rental_tote_stock = 20;
    const res = await requestToteBooking(input);
    expect(res).toMatchObject({ ok: true, request: true });
    expect(rpcs.filter((r) => r.name === "claim_rental_dates")).toHaveLength(0);
    expect(inserted[0]).toMatchObject({ payment_status: "unpaid", platform_fee_cents: 0 });
    expect(approvalEmails[0]).toMatchObject({ short: 10 });
  });

  it("needs a valid email", async () => {
    expect((await requestToteBooking({ ...input, email: "pat@" })).ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });
});

describe("discount codes", () => {
  const code = { id: "d1", code: "MOVE20", percent_off: 20, amount_off_cents: null, max_uses: null, expires_on: null, active: true };

  it("takes it off the whole order, with the share on what's charged", async () => {
    discount = { ...code };
    await requestToteBooking({ ...input, extras: { week: 1 }, discountCode: "move20" });
    const row = inserted[0];
    const off = Math.round((12900 + 4900) * 0.2);
    expect(row).toMatchObject({ discount_code: "MOVE20", discount_cents: off, price_cents: 12900 + 4900 - off });
    expect(row.platform_fee_cents).toBe(Math.round((12900 + 4900 - off) * 0.1));
    expect(coupons[0]).toMatchObject({ amount_off: off, duration: "once", max_redemptions: 1 });
    expect(sessions[0].discounts).toEqual([{ coupon: "co_1" }]);
  });

  it("refuses unknown, switched-off, expired and used-up codes", async () => {
    expect((await requestToteBooking({ ...input, discountCode: "NOPE" })).ok).toBe(false);
    discount = { ...code, active: false };
    expect((await requestToteBooking({ ...input, discountCode: "MOVE20" })).ok).toBe(false);
    discount = { ...code, expires_on: "2020-01-01" };
    expect((await requestToteBooking({ ...input, discountCode: "MOVE20" })).ok).toBe(false);
    discount = { ...code, max_uses: 2 };
    usedRows = [{ discount_code: "MOVE20" }, { discount_code: "MOVE20" }];
    expect((await requestToteBooking({ ...input, discountCode: "MOVE20" })).ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("never takes a booking below the minimum charge", async () => {
    discount = { ...code, percent_off: null, amount_off_cents: 50000 };
    await requestToteBooking({ ...input, discountCode: "MOVE20" });
    expect(inserted[0].price_cents).toBe(100);
    expect(inserted[0].discount_cents).toBe(12800);
  });
});

describe("delivery charges by distance", () => {
  beforeEach(() => {
    business = { ...business, home_zip: "68102", service_zips: ["68102", "68105", "68022"], distance_fees: [{ over_miles: 10, price_cents: 2500 }] };
  });

  it("needs the delivery ZIP when the business charges by distance", async () => {
    const r = await requestToteBooking(input);
    expect(r).toEqual({ ok: false, error: "Enter the delivery ZIP code." });
    expect(inserted).toHaveLength(0);
  });

  it("adds the charge past the distance, as its own line, and keeps the ZIP", async () => {
    await requestToteBooking({ ...input, deliveryZip: "68022" });
    expect(inserted[0].price_cents).toBe(12900 + 2500);
    expect(inserted[0].delivery_zip).toBe("68022");
    expect(inserted[0].extras).toEqual([{ name: "Delivery over 10 miles", unit_cents: 2500, qty: 1 }]);
    const items = sessions[0].line_items as { price_data: { unit_amount: number } }[];
    expect(items.map((l) => l.price_data.unit_amount)).toEqual([12900, 2500]);
  });

  it("nothing extra close by", async () => {
    await requestToteBooking({ ...input, deliveryZip: "68105" });
    expect(inserted[0].price_cents).toBe(12900);
    expect(inserted[0].extras).toEqual([]);
  });

  it("refuses a ZIP outside the area", async () => {
    const r = await requestToteBooking({ ...input, deliveryZip: "68508" });
    expect(r.ok).toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("a discount doesn't come off the delivery charge", async () => {
    discount = { id: "d1", code: "MOVE20", percent_off: 20, amount_off_cents: null, active: true, max_uses: null, uses: 0, expires_on: null };
    await requestToteBooking({ ...input, deliveryZip: "68022", discountCode: "MOVE20" });
    expect(inserted[0].discount_cents).toBe(2580);
    expect(inserted[0].price_cents).toBe(12900 - 2580 + 2500);
  });
});
