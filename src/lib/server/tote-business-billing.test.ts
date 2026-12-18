import { describe, expect, it, vi } from "vitest";

const updates: { values: Record<string, unknown>; id: unknown }[] = [];
/** Each business's current billing choice, as the sync reads it */
const billing: Record<string, string> = {};
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => ({
      update: (values: Record<string, unknown>) => ({ eq: async (_c: string, id: unknown) => (updates.push({ values, id }), { error: null }) }),
      select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: { billing: billing[id] ?? "monthly" } }) }) }),
    }),
  }),
}));

const maxEmails: unknown[][] = [];
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailMaxMarketingUnlock: async (...a: unknown[]) => void maxEmails.push(a),
}));

import { mapSubscriptionStatus, syncToteBusinessSubscription } from "./tote-business-billing";
import type Stripe from "stripe";

const sub = (status: string, metadata: Record<string, string>, extra: Record<string, unknown> = {}) =>
  ({ id: "sub_1", status, customer: "cus_1", metadata, ...extra }) as unknown as Stripe.Subscription;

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
  it("puts a business that starts a monthly plan on monthly billing", async () => {
    billing.b3 = "per_booking";
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "b3" }));
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "active", billing: "monthly" });
  });
  it("keeps a per-booking business live when an old monthly plan ends", async () => {
    billing.b4 = "per_booking";
    await syncToteBusinessSubscription(sub("canceled", { toteBusinessId: "b4" }));
    expect(updates.at(-1)!.values.subscription_status).toBe("canceled");
    expect(updates.at(-1)!.values.status).toBeUndefined();
  });
  it("starts the 3-month switch clock when monthly billing starts", async () => {
    billing.b5 = "per_booking";
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "b5" }));
    expect(updates.at(-1)!.values.billing_changed_at).toBeTruthy();
  });
  it("leaves a business that's switching to per booking on per booking while its paid month runs out", async () => {
    billing.b6 = "per_booking";
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "b6" }, { cancel_at_period_end: true }));
    expect(updates.at(-1)!.values.billing).toBeUndefined();
    expect(updates.at(-1)!.values.billing_changed_at).toBeUndefined();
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

describe("MAX Marketing subscription", () => {
  const item = (interval: string) => ({ items: { data: [{ price: { recurring: { interval } } }] } });
  it("records status and plan, never touching the storefront plan, and emails the team once paid", async () => {
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "b7", addon: "max_marketing" }, item("year")));
    expect(updates.at(-1)).toMatchObject({
      id: "b7",
      values: { max_marketing_status: "active", max_marketing_subscription_id: "sub_1", max_marketing_plan: "annual" },
    });
    expect(updates.at(-1)!.values.subscription_status).toBeUndefined();
    expect(updates.at(-1)!.values.status).toBeUndefined();
    expect(maxEmails.at(-1)?.[1]).toBe("annual");
  });
  it("records a lapsed subscription without emailing", async () => {
    const n = maxEmails.length;
    await syncToteBusinessSubscription(sub("past_due", { toteBusinessId: "b8", addon: "max_marketing" }, item("month")));
    expect(updates.at(-1)!.values).toMatchObject({ max_marketing_status: "past_due", max_marketing_plan: "monthly" });
    expect(maxEmails.length).toBe(n);
  });
});
