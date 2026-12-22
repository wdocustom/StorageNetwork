/**
 * Webhook handler tests — Tests core logic of the Stripe webhook route.
 *
 * Strategy: Mock Stripe (constructEventAsync, transfers.create), Supabase, and email.
 * Test the POST handler's behavior for different event types, idempotency,
 * signature verification, and error handling.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";
import type Stripe from "stripe";

// ── Mock Supabase ─────────────────────────────────────────────────────────
// Like Supabase's query builder: every call returns the query, and awaiting
// it (or .single() / .maybeSingle()) gives the result. Reads find nothing;
// writes resolve to `db.writeResult`, which a test can set (an error, or no
// row when the state guard matched nothing). Every write is recorded.
const db = {
  writeResult: { data: { id: "lead_test123" }, error: null } as { data: unknown; error: unknown },
  writes: [] as { table: string; op: "update" | "insert" | "upsert"; values: Record<string, unknown> }[],
};
const mockFrom = vi.fn((table: string) => {
  let write: (typeof db.writes)[number] | null = null;
  const result = () => Promise.resolve(write ? db.writeResult : { data: null, error: null });
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "in", "is", "gte", "lte", "lt", "gt", "order", "limit", "match", "contains", "ilike", "not", "or"]) {
    q[m] = () => q;
  }
  for (const op of ["update", "insert", "upsert"] as const) {
    q[op] = (values: Record<string, unknown>) => {
      write = { table, op, values };
      db.writes.push(write);
      return q;
    };
  }
  q.delete = () => q;
  q.single = result;
  q.maybeSingle = result;
  q.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => result().then(ok, fail);
  return q;
});
const leadUpdates = () => db.writes.filter((w) => w.table === "leads" && w.op === "update").map((w) => w.values);
const mockAuth = {
  admin: {
    getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "installer@test.com" } } }),
  },
};

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: mockFrom,
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    auth: mockAuth,
  }),
}));

// ── Mock email ────────────────────────────────────────────────────────────
vi.mock("@/lib/email", () => ({
  sendBookingConfirmation: vi.fn().mockResolvedValue(undefined),
  sendNewBookingAlert: vi.fn().mockResolvedValue(undefined),
  sendProWelcomeEmail: vi.fn().mockResolvedValue(undefined),
  sendBountyPaidEmail: vi.fn().mockResolvedValue(undefined),
  sendJobReceipt: vi.fn().mockResolvedValue(undefined),
  sendPaymentReceivedAlert: vi.fn().mockResolvedValue(undefined),
}));

// ── Mock pro-subscription ─────────────────────────────────────────────────
vi.mock("@/app/actions/pro-subscription", () => ({
  activateProSubscription: vi.fn().mockResolvedValue({ success: true, slug: "test-pro" }),
  deactivateProSubscription: vi.fn().mockResolvedValue({ success: true }),
}));

// ── Mock cleanout-upsell ──────────────────────────────────────────────────
vi.mock("@/app/actions/cleanout-upsell", () => ({
  handleCleanoutUpsellPayment: vi.fn().mockResolvedValue(undefined),
}));

// ── Mock next/server after() ──────────────────────────────────────────────
// Outside a real Next request scope after() throws; run the work inline.
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: vi.fn((task: unknown) => task) };
});

// ── Mock Stripe ───────────────────────────────────────────────────────────
const mockConstructEvent = vi.fn();
const mockTransferCreate = vi.fn().mockResolvedValue({ id: "tr_test123" });
// The handler re-checks a final payment's PaymentIntent before marking a job paid
const mockPiRetrieve = vi.fn();

vi.mock("stripe", () => {
  const MockStripe = function() {
    return {
      // Route uses the async verifier (required on Cloudflare Workers);
      // a throwing mock implementation becomes a rejection, like Stripe's.
      webhooks: {
        constructEventAsync: (...args: unknown[]) =>
          Promise.resolve().then(() => mockConstructEvent(...args)),
      },
      transfers: { create: mockTransferCreate },
      paymentIntents: { retrieve: (...args: unknown[]) => mockPiRetrieve(...args) },
    };
  };
  return { default: MockStripe };
});

// Meta Conversions API Purchase + plan fulfilment (plans sessions)
const mockSendPlanPurchase = vi.fn().mockResolvedValue({ sent: true });
vi.mock("@/lib/server/meta-capi-plans", () => ({
  META_PURCHASE_TYPES: new Set(["diy_plan", "mini_plan"]),
  sendPlanPurchase: (...args: unknown[]) => mockSendPlanPurchase(...args),
}));
vi.mock("@/lib/server/plan-fulfilment", () => ({ fulfilPlanSession: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/lib/server/plan-split-payouts", () => ({ processPlanSplits: vi.fn().mockResolvedValue(undefined) }));

// Set env before importing the route
process.env.STRIPE_SECRET_KEY = "sk_test_123";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";

// Import the handler AFTER mocks are in place
const { POST } = await import("./route");

// ── Helpers ───────────────────────────────────────────────────────────────

function makeRequest(body = "{}", signature = "sig_test") {
  return new Request("https://test.com/api/webhooks/stripe", {
    method: "POST",
    body,
    headers: {
      "stripe-signature": signature,
      "content-type": "application/json",
    },
  }) as unknown as import("next/server").NextRequest;
}

function makeCheckoutEvent(overrides: Partial<{
  id: string;
  leadId: string;
  paymentType: string;
  amount: number;
  email: string;
  paymentStatus: string;
}>): Stripe.Event {
  const id = overrides.id ?? `evt_test_${Math.random().toString(36).slice(2)}`;
  return {
    id,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_123",
        client_reference_id: overrides.leadId ?? "lead-uuid-123",
        amount_total: (overrides.amount ?? 150) * 100,
        // A completed card checkout: the money was collected
        payment_status: overrides.paymentStatus ?? "paid",
        metadata: {
          type: overrides.paymentType ?? "booking",
          installerId: "installer-uuid-123",
        },
        customer_details: {
          email: overrides.email ?? "customer@test.com",
          address: {
            line1: "123 Main St",
            city: "Austin",
            state: "TX",
            postal_code: "78701",
          },
        },
        payment_intent: "pi_test_456",
      },
    },
    api_version: "2025-12-15.clover",
    created: Date.now() / 1000,
    livemode: false,
    object: "event",
    pending_webhooks: 0,
    request: null,
  } as unknown as Stripe.Event;
}

function makePaymentIntentEvent(overrides: Partial<{
  id: string;
  leadId: string;
  paymentType: string;
  amount: number;
}>): Stripe.Event {
  return {
    id: overrides.id ?? `evt_pi_${Math.random().toString(36).slice(2)}`,
    type: "payment_intent.succeeded",
    data: {
      object: {
        id: "pi_test_789",
        amount: (overrides.amount ?? 150) * 100,
        metadata: {
          leadId: overrides.leadId ?? "lead-uuid-456",
          type: overrides.paymentType ?? "deposit",
          customer_email: "cust@test.com",
          customer_name: "Test Customer",
        },
        receipt_email: "cust@test.com",
      },
    },
    api_version: "2025-12-15.clover",
    created: Date.now() / 1000,
    livemode: false,
    object: "event",
    pending_webhooks: 0,
    request: null,
  } as unknown as Stripe.Event;
}

describe("Stripe Webhook POST handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.writeResult = { data: { id: "lead_test123" }, error: null };
    db.writes = [];
    mockPiRetrieve.mockResolvedValue({ status: "succeeded" });
  });

  // ── Signature & Config ────────────────────────────────────────────────

  it("returns 400 when stripe-signature header is missing", async () => {
    const req = new Request("https://test.com/api/webhooks/stripe", {
      method: "POST",
      body: "{}",
    }) as unknown as import("next/server").NextRequest;

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/Missing stripe-signature/i);
  });

  it("returns 400 when signature verification fails", async () => {
    mockConstructEvent.mockImplementation(() => {
      throw new Error("Invalid signature");
    });

    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
  });

  // ── checkout.session.completed (booking) ──────────────────────────────

  it("processes checkout.session.completed booking event", async () => {
    const event = makeCheckoutEvent({});

    mockConstructEvent.mockReturnValue(event);

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.received).toBe(true);

    // The deposit is recorded on the lead
    expect(leadUpdates()).toContainEqual(expect.objectContaining({ deposit_paid: true, payout_status: "deposit_collected", status: "open" }));
  });

  it("returns 200 when leadId is missing from checkout session", async () => {
    const event = makeCheckoutEvent({ leadId: undefined });
    // Remove client_reference_id to simulate missing leadId
    (event.data.object as any).client_reference_id = null;
    (event.data.object as any).metadata = {};

    mockConstructEvent.mockReturnValue(event);
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
  });

  // ── Idempotency ───────────────────────────────────────────────────────

  it("ignores duplicate events (idempotency guard)", async () => {
    const event = makeCheckoutEvent({ id: "evt_duplicate_test" });
    mockConstructEvent.mockReturnValue(event);

    // First call
    const res1 = await POST(makeRequest());
    expect(res1.status).toBe(200);

    // Second call with same event ID
    const res2 = await POST(makeRequest());
    expect(res2.status).toBe(200);

    // The second delivery is refused before any write: the deposit is recorded once
    expect(leadUpdates().filter((u) => u.deposit_paid === true)).toHaveLength(1);
  });

  // ── checkout.session.completed (cleanout_upsell) ──────────────────────

  it("routes cleanout_upsell to handler and returns 200", async () => {
    const event = makeCheckoutEvent({ paymentType: "cleanout_upsell" });
    mockConstructEvent.mockReturnValue(event);

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
  });

  // ── checkout.session.completed (final_payment) ─────────────────────────

  it("marks lead as paid for final_payment type", async () => {
    const event = makeCheckoutEvent({ paymentType: "final_payment" });
    mockConstructEvent.mockReturnValue(event);

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(leadUpdates()).toContainEqual(expect.objectContaining({ status: "paid", deposit_paid: true, payout_status: "paid" }));
  });

  it("doesn't mark a lead paid when the final payment wasn't collected", async () => {
    mockConstructEvent.mockReturnValue(makeCheckoutEvent({ paymentType: "final_payment", paymentStatus: "unpaid" }));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(leadUpdates()).toEqual([]);
  });

  it("doesn't mark a lead paid when Stripe says the PaymentIntent didn't succeed", async () => {
    mockPiRetrieve.mockResolvedValue({ status: "canceled" });
    mockConstructEvent.mockReturnValue(makeCheckoutEvent({ paymentType: "final_payment" }));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(leadUpdates()).toEqual([]);
  });

  // ── payment_intent.succeeded ──────────────────────────────────────────

  it("processes payment_intent.succeeded deposit event", async () => {
    const event = makePaymentIntentEvent({ paymentType: "deposit" });
    mockConstructEvent.mockReturnValue(event);

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(leadUpdates()).toContainEqual(expect.objectContaining({ deposit_paid: true, deposit_amount: 150, payout_status: "deposit_collected" }));
  });

  it("processes payment_intent.succeeded final_payment event", async () => {
    const event = makePaymentIntentEvent({ paymentType: "final_payment" });
    mockConstructEvent.mockReturnValue(event);

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(leadUpdates()).toContainEqual(expect.objectContaining({ status: "paid", payout_status: "paid", operational_status: "completed" }));
  });

  // ── DB failure on booking ─────────────────────────────────────────────

  it("returns 500 when DB update fails on booking", async () => {
    const event = makeCheckoutEvent({});
    mockConstructEvent.mockReturnValue(event);
    db.writeResult = { data: null, error: { message: "DB error" } };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
    // From the failed update (Stripe retries), not from the handler crashing
    expect(logged).toHaveBeenCalledWith("[Webhook] CRITICAL: DB update failed!", expect.any(String));
    expect(logged).not.toHaveBeenCalledWith("[Webhook] CRITICAL: DB update threw!", expect.anything());
    logged.mockRestore();
  });
});

// ── Bounty Calculation Tests (pure logic) ─────────────────────────────────

describe("Bounty calculation logic", () => {
  const BOUNTY_RATE = 0.30;
  const BOUNTY_FLOOR_CENTS = 1500;

  function calculateBounty(depositDollars: number): number {
    const depositCents = Math.round(depositDollars * 100);
    const calculatedBountyCents = Math.round(depositCents * BOUNTY_RATE);
    return Math.max(calculatedBountyCents, BOUNTY_FLOOR_CENTS);
  }

  it("calculates 30% of deposit for large deposits", () => {
    // $200 deposit → 30% = $60 (above $15 floor)
    expect(calculateBounty(200)).toBe(6000); // $60.00 in cents
  });

  it("applies $15 floor for small deposits", () => {
    // $30 deposit → 30% = $9 (below $15 floor → use $15)
    expect(calculateBounty(30)).toBe(1500); // $15.00 in cents
  });

  it("applies $15 floor for exact boundary", () => {
    // $50 deposit → 30% = $15 (exactly at floor)
    expect(calculateBounty(50)).toBe(1500); // $15.00
  });

  it("calculates correctly for $150 deposit", () => {
    // $150 → 30% = $45
    expect(calculateBounty(150)).toBe(4500);
  });

  it("calculates correctly for $1000 deposit", () => {
    // $1000 → 30% = $300
    expect(calculateBounty(1000)).toBe(30000);
  });

  it("applies floor for zero deposit", () => {
    // $0 → 30% = $0 → floor $15
    expect(calculateBounty(0)).toBe(1500);
  });
});

// ── Idempotency Set Pruning (pure logic) ──────────────────────────────────

describe("Idempotency set pruning", () => {
  it("prunes oldest entries when exceeding max", () => {
    const MAX = 5;
    const set = new Set<string>();

    // Add MAX + 3 entries
    for (let i = 0; i < MAX + 3; i++) {
      set.add(`evt_${i}`);
    }

    // Prune (same logic as the webhook)
    if (set.size > MAX) {
      const entries = Array.from(set);
      const toRemove = entries.slice(0, entries.length - MAX);
      toRemove.forEach((id) => set.delete(id));
    }

    expect(set.size).toBe(MAX);
    // Oldest entries should be gone
    expect(set.has("evt_0")).toBe(false);
    expect(set.has("evt_1")).toBe(false);
    expect(set.has("evt_2")).toBe(false);
    // Newest should remain
    expect(set.has(`evt_${MAX + 2}`)).toBe(true);
  });

  it("does not prune when under max", () => {
    const MAX = 1000;
    const set = new Set<string>();
    set.add("evt_1");
    set.add("evt_2");

    if (set.size > MAX) {
      // Should NOT enter this block
      throw new Error("Should not prune");
    }

    expect(set.size).toBe(2);
  });
});

describe("Meta Conversions API Purchase (plans)", () => {
  const planEvent = (type: string, metadata: Record<string, string> = {}, eventType = "checkout.session.completed"): Stripe.Event =>
    ({
      id: `evt_${Math.random().toString(36).slice(2)}`,
      type: eventType,
      data: { object: { id: "cs_plan_1", payment_status: "paid", amount_total: 1900, currency: "usd", metadata: { type, ...metadata } } },
    }) as unknown as Stripe.Event;

  beforeEach(() => mockSendPlanPurchase.mockClear());

  it("sends the Purchase for an ad buyer with no promoter (before the early return)", async () => {
    mockConstructEvent.mockReturnValue(planEvent("diy_plan"));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(mockSendPlanPurchase).toHaveBeenCalledTimes(1);
    expect((mockSendPlanPurchase.mock.calls[0][0] as { id: string }).id).toBe("cs_plan_1");
  });

  it("sends it for mini plans and promoter sales too, and never for other sessions", async () => {
    mockConstructEvent.mockReturnValue(planEvent("mini_plan"));
    await POST(makeRequest());
    mockConstructEvent.mockReturnValue(planEvent("diy_plan", { promoter_id: "p1" }));
    await POST(makeRequest());
    expect(mockSendPlanPurchase).toHaveBeenCalledTimes(2);
    mockConstructEvent.mockReturnValue(planEvent("diy_plan_gift"));
    await POST(makeRequest());
    expect(mockSendPlanPurchase).toHaveBeenCalledTimes(2);
  });

  it("a failing Meta call never fails the webhook", async () => {
    mockSendPlanPurchase.mockRejectedValueOnce(new Error("meta down"));
    mockConstructEvent.mockReturnValue(planEvent("diy_plan"));
    expect((await POST(makeRequest())).status).toBe(200);
  });
});
