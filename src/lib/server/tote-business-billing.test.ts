import { describe, expect, it, vi } from "vitest";

const updates: { values: Record<string, unknown>; id: unknown }[] = [];
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => ({ update: (values: Record<string, unknown>) => ({ eq: async (_c: string, id: unknown) => (updates.push({ values, id }), { error: null }) }) }),
  }),
}));

import { mapSubscriptionStatus, syncToteBusinessSubscription } from "./tote-business-billing";
import type Stripe from "stripe";

const sub = (status: string, metadata: Record<string, string>) => ({ id: "sub_1", status, customer: "cus_1", metadata }) as unknown as Stripe.Subscription;

describe("tote business billing", () => {
  it("maps Stripe statuses", () => {
    expect(mapSubscriptionStatus("active")).toBe("active");
    expect(mapSubscriptionStatus("unpaid")).toBe("past_due");
    expect(mapSubscriptionStatus("incomplete")).toBe("none");
    expect(mapSubscriptionStatus("canceled")).toBe("canceled");
  });
  it("records an active subscription and takes a canceled one offline", async () => {
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "b1" }));
    expect(updates.at(-1)).toMatchObject({ id: "b1", values: { subscription_status: "active", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" } });
    expect(updates.at(-1)!.values.status).toBeUndefined();
    await syncToteBusinessSubscription(sub("canceled", { toteBusinessId: "b1" }));
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "canceled", status: "draft" });
  });
  it("ignores subscriptions that aren't a tote business's (e.g. Pro)", async () => {
    const n = updates.length;
    await syncToteBusinessSubscription(sub("active", { userId: "u1" }));
    expect(updates.length).toBe(n);
  });
});

describe("tote manager add-on", () => {
  it("syncs only the add-on status, never the plan or go-live", async () => {
    await syncToteBusinessSubscription(sub("canceled", { toteBusinessId: "b2", addon: "totes" }));
    expect(updates.at(-1)).toMatchObject({ id: "b2", values: { totes_addon_status: "canceled", totes_subscription_id: "sub_1" } });
    expect(updates.at(-1)!.values.status).toBeUndefined();
    expect(updates.at(-1)!.values.subscription_status).toBeUndefined();
  });
});
