import { beforeEach, describe, expect, it, vi } from "vitest";

let session: Record<string, unknown>;
let row: Record<string, unknown> | null;
let turned = true;
const receipts: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];
const inserts: Record<string, unknown>[] = [];
const sessionsCreate = vi.fn(async (_args: Record<string, unknown>) => ({ id: "cs_new", url: "https://checkout.stripe.test/s" }));
// Stripe's promotion codes, by code (Stripe matches them case-insensitively)
let promoCodes: Record<string, unknown>[] = [];
const promoList = vi.fn(async ({ code }: { code: string }) => ({
  data: promoCodes.filter((p) => String(p.code).toLowerCase() === code.toLowerCase()),
}));
const promo = (over: Record<string, unknown> = {}, coupon: Record<string, unknown> = {}) => ({
  id: "promo_1",
  code: "SPRING10",
  active: true,
  expires_at: null,
  max_redemptions: null,
  times_redeemed: 0,
  metadata: { plans: "sheds-coops" },
  restrictions: { first_time_transaction: false, minimum_amount: null },
  promotion: { type: "coupon", coupon: { valid: true, percent_off: null, amount_off: 1000, currency: "usd", metadata: {}, ...coupon } },
  ...over,
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/emails/structureTemplates", () => ({
  sendDesignUnlockedEmail: async (to: string, data: Record<string, unknown>) => {
    receipts.push({ to, ...data });
    return { success: true };
  },
}));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://storage-network.app" }));
vi.mock("@/lib/stripe/http", () => ({ stripeConfig: () => ({}) }));
vi.mock("stripe", () => ({
  default: class {
    checkout = { sessions: { retrieve: async () => session, create: sessionsCreate } };
    promotionCodes = { list: promoList };
  },
}));
vi.mock("@/lib/server/action-rate-limit", () => ({
  enforceActionRateLimit: async () => {},
  RateLimitError: class extends Error {},
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }),
      insert: (v: Record<string, unknown>) => {
        inserts.push(v);
        return { select: () => ({ single: async () => ({ data: { id: "d1", token: "tok-1" }, error: null }) }) };
      },
      update: (v: Record<string, unknown>) => {
        updates.push(v);
        const chain = {
          eq: () => chain,
          select: async () => ({ data: turned ? [{ id: "d1" }] : [], error: null }),
          then: (done: (r: { error: null }) => unknown) => done({ error: null }),
        };
        return chain;
      },
    }),
  }),
}));

process.env.STRIPE_SECRET_KEY = "sk_test_x";
const { fulfilDesignCheckout } = await import("@/lib/server/design-unlock");
const { startDesignUnlock, checkDesignPromo } = await import("@/app/actions/design-unlock");
const { PRESETS } = await import("@/lib/structures/presets");

beforeEach(() => {
  updates.length = 0;
  inserts.length = 0;
  receipts.length = 0;
  turned = true;
  sessionsCreate.mockClear();
  promoList.mockClear();
  promoCodes = [promo()];
  session = { id: "cs_1", payment_status: "paid", amount_total: 2900, metadata: { type: "structure_design", designId: "d1" }, customer_details: { email: "Ann@Example.com" } };
  row = { id: "d1", token: "tok-1", status: "pending", name: "Backyard coop", spec: PRESETS["coop-4x8"], email: null };
});

describe("unlocking a design", () => {
  it("saves the design, then opens a $29 checkout that comes back to its page", async () => {
    const r = await startDesignUnlock({ spec: PRESETS["shed-10x12"], email: "ann@example.com" });
    expect(r).toEqual({ ok: true, url: "https://checkout.stripe.test/s" });
    expect(inserts[0]).toMatchObject({ email: "ann@example.com" });
    const args = sessionsCreate.mock.calls[0][0] as { mode: string; line_items: { price_data: { unit_amount: number } }[]; metadata: Record<string, string>; success_url: string };
    expect(args.mode).toBe("payment");
    expect(args.line_items[0].price_data.unit_amount).toBe(2900);
    expect(args.metadata).toEqual({ type: "structure_design", designId: "d1" });
    expect(args.success_url).toBe("https://storage-network.app/designs/tok-1?session_id={CHECKOUT_SESSION_ID}");
    expect(updates[0]).toEqual({ stripe_session_id: "cs_new" });
  });
  it("refuses a design it can't read, or a bad email", async () => {
    expect(await startDesignUnlock({ spec: { nope: true } })).toMatchObject({ ok: false });
    expect(await startDesignUnlock({ spec: PRESETS["shed-10x12"], email: "not an email" })).toMatchObject({ ok: false });
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
});

describe("fulfilling the checkout", () => {
  it("marks the design paid when Stripe says it was", async () => {
    expect(await fulfilDesignCheckout("cs_1", "tok-1")).toBe(true);
    expect(updates[0]).toMatchObject({ status: "paid", amount_cents: 2900, stripe_session_id: "cs_1", email: "ann@example.com" });
  });
  it("emails one receipt, from the call that turned it paid", async () => {
    await fulfilDesignCheckout("cs_1");
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({ to: "ann@example.com", token: "tok-1", kind: "coop", amountCents: 2900, name: "Backyard coop" });
    // The webhook and the return from checkout racing: the second one finds it already paid
    turned = false;
    await fulfilDesignCheckout("cs_1");
    expect(receipts).toHaveLength(1);
  });
  it("doesn't mark it paid when the payment isn't done", async () => {
    session.payment_status = "unpaid";
    expect(await fulfilDesignCheckout("cs_1")).toBe(false);
    expect(updates).toHaveLength(0);
  });
  it("won't unlock a different design with someone else's session", async () => {
    expect(await fulfilDesignCheckout("cs_1", "another-token")).toBe(false);
    expect(updates).toHaveLength(0);
  });
  it("ignores other checkouts and junk ids; paid twice is still paid", async () => {
    session.metadata = { type: "tote_rental", designId: "d1" };
    expect(await fulfilDesignCheckout("cs_1")).toBe(false);
    expect(await fulfilDesignCheckout("not-a-session")).toBe(false);
    session.metadata = { type: "structure_design", designId: "d1" };
    row = { id: "d1", token: "tok-1", status: "paid" };
    expect(await fulfilDesignCheckout("cs_1")).toBe(true);
    expect(updates).toHaveLength(0);
  });
});

describe("discount codes", () => {
  it("prices a tagged code, dollars or percent off, any letter case", async () => {
    expect(await checkDesignPromo("spring10")).toEqual({ ok: true, code: "SPRING10", priceCents: 1900, off: "$10 off" });
    promoCodes = [promo({}, { amount_off: null, percent_off: 25 })];
    expect(await checkDesignPromo("SPRING10")).toEqual({ ok: true, code: "SPRING10", priceCents: 2175, off: "25% off" });
    // Tagged on the coupon instead of the code also counts
    promoCodes = [promo({ metadata: {} }, { metadata: { plans: "sheds-coops" } })];
    expect(await checkDesignPromo("SPRING10")).toMatchObject({ ok: true, priceCents: 1900 });
  });
  it("refuses codes made for anything else, used up, expired or unknown", async () => {
    promoCodes = [promo({ metadata: {} })];
    expect(await checkDesignPromo("SPRING10")).toEqual({ ok: false, error: "That code isn't valid." });
    promoCodes = [promo({ max_redemptions: 5, times_redeemed: 5 })];
    expect(await checkDesignPromo("SPRING10")).toEqual({ ok: false, error: "That code has been used up." });
    promoCodes = [promo({ expires_at: Math.floor(Date.now() / 1000) - 60 })];
    expect(await checkDesignPromo("SPRING10")).toEqual({ ok: false, error: "That code has expired." });
    promoCodes = [promo({}, { valid: false })];
    expect(await checkDesignPromo("SPRING10")).toMatchObject({ ok: false });
    expect(await checkDesignPromo("NOPE")).toEqual({ ok: false, error: "That code isn't valid." });
    expect(await checkDesignPromo("  ")).toEqual({ ok: false, error: "Enter a code." });
  });
  it("puts the code on the checkout, priced by Stripe, and refuses a bad one", async () => {
    const r = await startDesignUnlock({ spec: PRESETS["shed-10x12"], promo: "spring10" });
    expect(r).toMatchObject({ ok: true });
    const args = sessionsCreate.mock.calls[0][0] as { discounts: unknown; metadata: Record<string, string>; line_items: { price_data: { unit_amount: number } }[] };
    expect(args.discounts).toEqual([{ promotion_code: "promo_1" }]);
    expect(args.metadata).toEqual({ type: "structure_design", designId: "d1", promo_code: "SPRING10" });
    // The full price goes to Stripe; the discount is Stripe's to take off
    expect(args.line_items[0].price_data.unit_amount).toBe(2900);
    sessionsCreate.mockClear();
    expect(await startDesignUnlock({ spec: PRESETS["shed-10x12"], promo: "NOPE" })).toMatchObject({ ok: false });
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
  it("a 100%-off code unlocks the design with nothing collected", async () => {
    session = { ...session, payment_status: "no_payment_required", status: "complete", amount_total: 0 };
    expect(await fulfilDesignCheckout("cs_1")).toBe(true);
    expect(updates[0]).toMatchObject({ status: "paid", amount_cents: 0 });
    // Not before the checkout is finished
    session = { ...session, status: "open" };
    updates.length = 0;
    row = { id: "d1", token: "tok-1", status: "pending", name: "Backyard coop", spec: PRESETS["coop-4x8"], email: null };
    expect(await fulfilDesignCheckout("cs_1")).toBe(false);
  });
});
