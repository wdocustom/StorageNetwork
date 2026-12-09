import { beforeEach, describe, expect, it, vi } from "vitest";

let standing: Record<string, unknown> | null;
let profile: Record<string, unknown> | null;
const coupons = vi.fn(async () => ({ id: "co_1" }));
const sessions = vi.fn(async (_args: Record<string, unknown>) => ({ url: "https://checkout.stripe.test/s" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/designer-access", () => ({ designerStanding: vi.fn(async () => standing) }));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://storage-network.app" }));
vi.mock("@/lib/stripe/http", () => ({ stripeConfig: () => ({}) }));
vi.mock("stripe", () => ({
  default: class {
    coupons = { create: coupons };
    checkout = { sessions: { create: sessions } };
  },
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile }) }) }) }) }),
}));

process.env.STRIPE_SECRET_KEY = "sk_test_x";
const { startDesignerAddon } = await import("@/app/actions/designer-addon");

const me = (over: Record<string, unknown> = {}) => ({ access: false, via: null, status: "none", introEligible: true, customerId: null, userId: "u1", name: "B", ...over });

beforeEach(() => {
  coupons.mockClear();
  sessions.mockClear();
  standing = me();
  profile = { email: "b@example.com", slug: "b-builds", service_zip: "68137", is_suspended: false };
});

describe("adding the designer", () => {
  it("is only for Storage Network installers", async () => {
    profile = { email: "b@example.com", slug: null, service_zip: null };
    const r = await startDesignerAddon();
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && r.error).toContain("Join the installer network");
    expect(sessions).not.toHaveBeenCalled();
  });
  it("first subscription: $79/month with 50% off for 3 months", async () => {
    const r = await startDesignerAddon();
    expect(r).toEqual({ ok: true, url: "https://checkout.stripe.test/s" });
    expect(coupons).toHaveBeenCalledWith(expect.objectContaining({ percent_off: 50, duration: "repeating", duration_in_months: 3, max_redemptions: 1 }));
    const args = sessions.mock.calls[0][0] as { line_items: { price_data: { unit_amount: number } }[]; discounts: unknown; subscription_data: { metadata: Record<string, string> } };
    expect(args.line_items[0].price_data.unit_amount).toBe(7900);
    expect(args.discounts).toEqual([{ coupon: "co_1" }]);
    expect(args.subscription_data.metadata).toEqual({ designerInstallerId: "u1" });
  });
  it("coming back after canceling: full price, no intro", async () => {
    standing = me({ introEligible: false, customerId: "cus_1" });
    await startDesignerAddon();
    expect(coupons).not.toHaveBeenCalled();
    expect(sessions.mock.calls[0][0]).toMatchObject({ customer: "cus_1" });
    expect(sessions.mock.calls[0][0]).not.toHaveProperty("discounts");
  });
  it("refuses when it's already on, or signed out", async () => {
    standing = me({ access: true });
    expect(await startDesignerAddon()).toMatchObject({ ok: false });
    standing = null;
    expect(await startDesignerAddon()).toMatchObject({ ok: false });
  });
});
