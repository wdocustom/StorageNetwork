import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("server-only", () => ({}));
let profile: Record<string, unknown> | null;
let updates: Record<string, unknown>[];
let sent: string[];
/** The guarded write loses: another event moved the status first */
let raced = false;
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "b@example.com" } } }) } },
    from: () => {
      const chain: Record<string, unknown> = {};
      let op = "select";
      let guarded = false;
      chain.select = () => (op === "update" ? Promise.resolve({ data: raced && guarded ? [] : [{ id: "u1" }], error: null }) : chain);
      chain.update = (row: Record<string, unknown>) => ((op = "update"), updates.push(row), chain);
      chain.eq = (col: string) => ((guarded ||= col === "designer_subscription_status"), chain);
      chain.is = () => ((guarded = true), chain);
      chain.or = async () => ({ data: [{ id: "r1" }] });
      chain.then = (done: (r: unknown) => unknown) => done({ error: null, count: 2 });
      chain.maybeSingle = async () => ({ data: profile, error: null });
      return chain;
    },
  }),
}));
vi.mock("@/lib/emails/structureTemplates", () => ({
  sendDesignerWelcomeEmail: async (_to: string, d: { waiting: number }) => (sent.push(`welcome:${d.waiting}`), { success: true }),
  sendDesignerCanceledEmail: async () => (sent.push("canceled"), { success: true }),
}));

const { syncDesignerSubscription, designerEmailFor } = await import("@/lib/server/designer-billing");
const { standingOf } = await import("@/lib/server/designer-access");

const sub = (status: Stripe.Subscription.Status, id = "sub_1", meta: Record<string, string> = { designerInstallerId: "u1" }) =>
  ({ id, status, customer: "cus_1", metadata: meta }) as unknown as Stripe.Subscription;

beforeEach(() => {
  profile = { designer_subscription_id: null, designer_subscribed_at: null, designer_subscription_status: null };
  updates = [];
  sent = [];
  raced = false;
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

describe("designer billing emails", () => {
  it("welcome when it turns on, canceled when it ends; nothing for a retry or a renewal", () => {
    expect(designerEmailFor("none", "active")).toBe("welcome");
    expect(designerEmailFor("none", "trialing")).toBe("welcome");
    expect(designerEmailFor("canceled", "active")).toBe("welcome");
    expect(designerEmailFor("active", "active")).toBeNull();
    expect(designerEmailFor("past_due", "active")).toBeNull();
    expect(designerEmailFor("active", "past_due")).toBeNull();
    expect(designerEmailFor("active", "canceled")).toBe("canceled");
    expect(designerEmailFor("canceled", "canceled")).toBeNull();
    expect(designerEmailFor("none", "none")).toBeNull();
  });
  it("sends the welcome with the designs waiting for them", async () => {
    await syncDesignerSubscription(sub("active"));
    expect(sent).toEqual(["welcome:1"]);
  });
  it("two events racing send one welcome", async () => {
    raced = true;
    await syncDesignerSubscription(sub("active"));
    expect(sent).toEqual([]);
    // The state is still written
    expect(updates.at(-1)).toMatchObject({ designer_subscription_status: "active" });
  });
  it("sends the canceled email when an open one ends", async () => {
    profile = { designer_subscription_id: "sub_1", designer_subscribed_at: "2026-01-01", designer_subscription_status: "active" };
    await syncDesignerSubscription(sub("canceled"));
    expect(sent).toEqual(["canceled"]);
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
