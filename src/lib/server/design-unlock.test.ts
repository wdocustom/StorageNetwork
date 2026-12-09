import { beforeEach, describe, expect, it, vi } from "vitest";

let session: Record<string, unknown>;
let row: Record<string, unknown> | null;
let turned = true;
const receipts: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];
const inserts: Record<string, unknown>[] = [];
const sessionsCreate = vi.fn(async (_args: Record<string, unknown>) => ({ id: "cs_new", url: "https://checkout.stripe.test/s" }));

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
  },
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
const { startDesignUnlock } = await import("@/app/actions/design-unlock");
const { PRESETS } = await import("@/lib/structures/presets");

beforeEach(() => {
  updates.length = 0;
  inserts.length = 0;
  receipts.length = 0;
  turned = true;
  sessionsCreate.mockClear();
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
