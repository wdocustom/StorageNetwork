import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("server-only", () => ({}));
let profile: Record<string, unknown> | null;
let updates: Record<string, unknown>[];
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {};
      let op = "select";
      chain.select = () => chain;
      chain.update = (row: Record<string, unknown>) => ((op = "update"), updates.push(row), chain);
      chain.eq = () => (op === "update" ? Promise.resolve({ error: null }) : chain);
      chain.maybeSingle = async () => ({ data: profile, error: null });
      return chain;
    },
  }),
}));

const { syncDesignerSubscription } = await import("@/lib/server/designer-billing");
const { standingOf } = await import("@/lib/server/designer-access");

const sub = (status: Stripe.Subscription.Status, id = "sub_1", meta: Record<string, string> = { designerInstallerId: "u1" }) =>
  ({ id, status, customer: "cus_1", metadata: meta }) as unknown as Stripe.Subscription;

beforeEach(() => {
  profile = { designer_subscription_id: null, designer_subscribed_at: null };
  updates = [];
});

describe("designer subscription sync", () => {
  it("records a new subscription and starts the clock that ends the intro offer", async () => {
    await syncDesignerSubscription(sub("active"));
    expect(updates[0]).toMatchObject({ designer_subscription_status: "active", designer_subscription_id: "sub_1", designer_stripe_customer_id: "cus_1" });
    expect(updates[0].designer_subscribed_at).toBeTruthy();
  });
  it("ignores subscriptions that aren't the designer's (Pro, tote add-on)", async () => {
    await syncDesignerSubscription(sub("active", "sub_9", { userId: "u1" }));
    expect(updates).toHaveLength(0);
  });
  it("a cancellation closes it; an old subscription's late event doesn't overwrite a newer one", async () => {
    profile = { designer_subscription_id: "sub_1", designer_subscribed_at: "2026-01-01" };
    await syncDesignerSubscription(sub("canceled"));
    expect(updates[0]).toMatchObject({ designer_subscription_status: "canceled" });
    expect(updates[0].designer_subscribed_at).toBeUndefined();
    updates = [];
    profile = { designer_subscription_id: "sub_2", designer_subscribed_at: "2026-01-01" };
    await syncDesignerSubscription(sub("canceled", "sub_1"));
    expect(updates).toHaveLength(0);
  });
});

describe("who has the designer", () => {
  const base = { is_admin: false, business_name: "B", first_name: null };
  it("an open subscription, the admin's switch, or an admin", () => {
    expect(standingOf({ ...base, designer_subscription_status: "active" })).toMatchObject({ access: true, via: "subscription" });
    expect(standingOf({ ...base, designer_subscription_status: "past_due" }).access).toBe(true);
    expect(standingOf({ ...base, designer_access: true })).toMatchObject({ access: true, via: "comp" });
    expect(standingOf({ ...base, is_admin: true })).toMatchObject({ access: true, via: "admin" });
    expect(standingOf({ ...base, designer_subscription_status: "canceled" }).access).toBe(false);
  });
  it("the intro discount is for a first subscription only", () => {
    expect(standingOf(base).introEligible).toBe(true);
    expect(standingOf({ ...base, designer_subscribed_at: "2026-01-01", designer_subscription_status: "canceled" }).introEligible).toBe(false);
  });
});
