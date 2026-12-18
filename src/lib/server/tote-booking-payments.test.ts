import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: { metadata: { type: "tote_booking" }, payment_status: "paid", payment_intent: "pi_1" } as Record<string, unknown>,
  pending: true,
  updates: 0,
  emails: 0,
}));

vi.mock("stripe", () => ({
  default: class {
    checkout = { sessions: { retrieve: async () => state.session } };
  },
}));
vi.mock("@/lib/server/tote-business-emails", () => ({ emailNewBooking: async () => void state.emails++ }));
vi.mock("@/lib/server/push", () => ({ pushToToteOwner: async () => 0 }));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      if (table === "tote_business_bookings") {
        const chain = {
          update: () => chain,
          eq: () => chain,
          in: () => chain,
          select: () => chain,
          maybeSingle: async () => {
            state.updates++;
            if (!state.pending) return { data: null };
            state.pending = false;
            return { data: { business_id: "b1", package_name: "Home", tote_count: 30, customer_name: "Pat", customer_email: "p@x.com", delivery_date: "2026-12-10", pickup_date: "2026-12-17" } };
          },
        };
        return chain;
      }
      const row =
        table === "tote_businesses"
          ? { owner_id: "u1", plan: "network", name: "Joe", city: "dallas", contact_email: "joe@x.com", contact_phone: null }
          : { stripe_account_id: "acct_1" };
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row }), single: async () => ({ data: row }) };
      return chain;
    },
  }),
}));

import { finalizeToteBookingPayment } from "./tote-booking-payments";

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  state.session = { metadata: { type: "tote_booking" }, payment_status: "paid", payment_intent: "pi_1" };
  state.pending = true;
  state.updates = 0;
  state.emails = 0;
});

describe("finalizeToteBookingPayment", () => {
  it("records a paid booking once and emails once, however often it's called", async () => {
    expect(await finalizeToteBookingPayment("cs_1", "acct_1")).toBe("paid");
    expect(await finalizeToteBookingPayment("cs_1", "acct_1")).toBe("paid");
    expect(state.emails).toBe(1);
  });
  it("leaves unpaid sessions pending", async () => {
    state.session = { ...state.session, payment_status: "unpaid" };
    expect(await finalizeToteBookingPayment("cs_1", "acct_1")).toBe("pending");
    expect(state.updates).toBe(0);
  });
  it("ignores sessions that aren't tote bookings", async () => {
    state.session = { ...state.session, metadata: { type: "diy_plan" } };
    expect(await finalizeToteBookingPayment("cs_1", "acct_1")).toBe("unknown");
    expect(state.updates).toBe(0);
  });
});
