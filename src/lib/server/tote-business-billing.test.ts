import { describe, expect, it, vi } from "vitest";

const updates: { values: Record<string, unknown>; id: unknown }[] = [];
/** Each business's current billing choice, as the sync reads it */
const billing: Record<string, string> = {};
/** Extra columns a business row has, by id */
const rows: Record<string, Record<string, unknown>> = {};
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => ({
      update: (values: Record<string, unknown>) => ({ eq: async (_c: string, id: unknown) => (updates.push({ values, id }), { error: null }) }),
      select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: { billing: billing[id] ?? "monthly", ...rows[id] } }) }) }),
    }),
  }),
}));

const maxEmails: unknown[][] = [];
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailMaxMarketingUnlock: async (...a: unknown[]) => void maxEmails.push(a),
}));

import { mapSubscriptionStatus, maxPlanHandover, syncToteBusinessSubscription } from "./tote-business-billing";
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
  it("an outside MAX-only client: records status and plan, never touching a plan, and emails the team once paid", async () => {
    rows.b7 = { max_only: true };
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
    rows.b8 = { max_only: true };
    const n = maxEmails.length;
    await syncToteBusinessSubscription(sub("past_due", { toteBusinessId: "b8", addon: "max_marketing" }, item("month")));
    expect(updates.at(-1)!.values).toMatchObject({ max_marketing_status: "past_due", max_marketing_plan: "monthly" });
    expect(maxEmails.length).toBe(n);
  });
});

describe("MAX with Marketing includes the plan", () => {
  const item = (interval: string) => ({ items: { data: [{ price: { recurring: { interval } } }] } });
  const fakeStripe = () => {
    const cancelled: [string, unknown][] = [];
    return { cancelled, stripe: { subscriptions: { cancel: async (id: string, o: unknown) => void cancelled.push([id, o]) } } as unknown as Stripe };
  };
  it("takes the plan over when it starts: plan follows MAX, the old monthly plan is cancelled once, prorated", async () => {
    const { cancelled, stripe } = fakeStripe();
    const cur = { max_marketing_status: "none", subscription_status: "active", stripe_subscription_id: "sub_core", billing: "monthly" };
    await maxPlanHandover("m1", "sub_max", cur, "active", stripe);
    expect(cancelled).toEqual([["sub_core", { prorate: true, invoice_now: true }]]);
    expect(updates.at(-1)).toMatchObject({ id: "m1", values: { subscription_status: "active", billing: "monthly" } });
    // Already on (a renewal or a card retry): keeps following MAX, cancels nothing more
    await maxPlanHandover("m1", "sub_max", { ...cur, max_marketing_status: "active" }, "past_due", stripe);
    expect(cancelled).toHaveLength(1);
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "past_due" });
  });
  it("a per-booking business moves to MAX: no fee taken any more (billing monthly, plan active)", async () => {
    const { cancelled, stripe } = fakeStripe();
    await maxPlanHandover("m2", "sub_max", { max_marketing_status: "none", subscription_status: "none", billing: "per_booking" }, "active", stripe);
    expect(cancelled).toHaveLength(0);
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "active", billing: "monthly" });
    expect(updates.at(-1)!.values.billing_changed_at).toBeTruthy();
  });
  it("hands the plan back when MAX ends: per booking if it takes cards, else offline", async () => {
    await maxPlanHandover("m3", "sub_max", { max_marketing_status: "active", payments_enabled: true, status: "live" }, "canceled", null);
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "canceled", billing: "per_booking" });
    expect(updates.at(-1)!.values.status).toBeUndefined();
    await maxPlanHandover("m4", "sub_max", { max_marketing_status: "active", payments_enabled: false, status: "live" }, "canceled", null);
    expect(updates.at(-1)!.values).toMatchObject({ subscription_status: "canceled", status: "draft" });
  });
  it("leaves MAX-only clients and network locations alone", async () => {
    const n = updates.length;
    await maxPlanHandover("m5", "sub_max", { max_only: true }, "active", null);
    await maxPlanHandover("m6", "sub_max", { network_covers_plan: true, subscription_status: "active", stripe_subscription_id: "x" }, "active", null);
    await maxPlanHandover("m7", "sub_max", { max_marketing_status: "none" }, "canceled", null); // never had it: nothing to hand back
    expect(updates.length).toBe(n);
  });
  it("ignores the old plan's own events while MAX includes it (its cancellation never takes the site offline)", async () => {
    rows.m8 = { max_marketing_status: "active" };
    const n = updates.length;
    await syncToteBusinessSubscription(sub("canceled", { toteBusinessId: "m8" }));
    expect(updates.length).toBe(n);
  });
  it("through the webhook: a business turning MAX on gets its plan included", async () => {
    rows.m9 = { max_marketing_status: "none", subscription_status: "none", billing: "per_booking" };
    await syncToteBusinessSubscription(sub("active", { toteBusinessId: "m9", addon: "max_marketing" }, item("month")));
    expect(updates.at(-1)).toMatchObject({ id: "m9", values: { subscription_status: "active", billing: "monthly" } });
  });
});
