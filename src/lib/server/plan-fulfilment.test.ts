import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("server-only", () => ({}));

const state: { rows: Record<string, unknown>[]; emails: string[] } = { rows: [], emails: [] };

const { grants, queued } = vi.hoisted(() => ({ grants: [] as [string, string | null, number][], queued: [] as string[] }));
vi.mock("@/lib/server/smart-inventory-follow-up", () => ({
  queueSmartInventoryFollowUp: async (email: string) => {
    queued.push(email);
  },
}));
vi.mock("@/lib/server/diy-inventory", () => ({
  grantDiyInventory: async (email: string, sessionId: string | null, cents: number) => {
    grants.push([email, sessionId, cents]);
  },
}));
vi.mock("@/lib/emails/plansTemplates", () => ({
  sendTotePlanAccessEmail: async (email: string, d: { units: { toteType: string }[] }, _t: unknown, _tok: unknown, included?: boolean) => (
    state.emails.push(`${d.units[0].toteType === "MINI" ? "mini" : "tote"}:${email}${included ? ":inventory" : ""}`), { success: true }
  ),
  sendLadderJigAccessEmail: async (email: string) => (state.emails.push(`jig:${email}`), { success: true }),
  sendPlanAccessEmail: async (email: string, plan: { id: string }) => (state.emails.push(`${plan.id}:${email}`), { success: true }),
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      const filters: [string, unknown][] = [];
      let pending: Record<string, unknown> | null = null;
      const match = (r: Record<string, unknown>) =>
        filters.every(([k, v]) => (typeof v === "string" && k.startsWith("~") ? String(r[k.slice(1)]).toLowerCase() === v.toLowerCase() : r[k] === v));
      const find = () => state.rows.find(match) ?? null;
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        ilike: (k: string, v: string) => (filters.push([`~${k}`, v]), q),
        limit: async () => ({ data: state.rows.filter(match) }),
        maybeSingle: async () => ({ data: find() }),
        insert: (row: Record<string, unknown>) => {
          pending = row;
          return q;
        },
        single: async () => {
          if (pending) {
            if (state.rows.some((r) => r.stripe_session_id === pending!.stripe_session_id)) return { data: null, error: { code: "23505" } };
            const row = { ...pending, access_token: `tok-${state.rows.length}`, purchased_at: new Date().toISOString(), tier: pending.tier ?? null, included_from: null };
            state.rows.push(row);
            return { data: row, error: null };
          }
          return { data: find(), error: null };
        },
        update: () => q,
      };
      return q;
    },
  }),
}));

import { fulfilPlanSession } from "./plan-fulfilment";

const session = (over: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: "cs_1",
    payment_status: "paid",
    customer_details: { email: "Buyer@Example.com", name: "Pat Lee" },
    metadata: { type: "diy_plan", design: "H4x4wt", tier: "interactive" },
    ...over,
  }) as unknown as Stripe.Checkout.Session;

beforeEach(() => {
  state.rows = [];
  state.emails = [];
});

describe("fulfilPlanSession", () => {
  it("records a paid tote plan once and emails the link once", async () => {
    const first = await fulfilPlanSession(session());
    expect(first).toMatchObject({ ok: true, created: true, email: "buyer@example.com" });
    expect(state.rows[0]).toMatchObject({ plan_id: "tote-organizer", stripe_session_id: "cs_1", customer_name: "Pat Lee" });
    // The buyer's return (or the reconcile job) after the webhook: same row, no second email
    const again = await fulfilPlanSession(session());
    expect(again).toMatchObject({ ok: true, created: false });
    expect(state.rows).toHaveLength(1);
    expect(state.emails).toEqual(["tote:buyer@example.com"]);
  });

  it("records the offer a plan was bought with (FRIDAY is checked against it)", async () => {
    await fulfilPlanSession(session({ id: "cs_f", metadata: { type: "diy_plan", design: "H4x4wt", tier: "interactive", offer: "friday" } }));
    await fulfilPlanSession(session({ id: "cs_r" }));
    expect(state.rows.find((r) => r.stripe_session_id === "cs_f")?.offer_code).toBe("friday");
    expect(state.rows.find((r) => r.stripe_session_id === "cs_r")?.offer_code).toBeNull();
  });

  it("queues the Smart Inventory follow-up for a regular tote purchase, once", async () => {
    queued.length = 0;
    await fulfilPlanSession(session({ id: "cs_q" }));
    await fulfilPlanSession(session({ id: "cs_q" })); // webhook + return page
    expect(queued).toHaveLength(1);
  });

  it("last-chance offer: Smart Inventory included free, once, and the email says so", async () => {
    grants.length = 0;
    queued.length = 0;
    const meta = { type: "diy_plan", design: "H4x4wt", tier: "interactive", offer: "save3inv" };
    await fulfilPlanSession(session({ id: "cs_lc", metadata: meta }));
    await fulfilPlanSession(session({ id: "cs_lc", metadata: meta })); // webhook + return page
    expect(grants).toEqual([[expect.any(String), "cs_lc", 0]]);
    expect(state.emails.filter((e) => e.endsWith(":inventory"))).toHaveLength(1);
    expect(queued).toHaveLength(0); // they own it: no follow-up
    // A regular $3-off purchase doesn't include it.
    await fulfilPlanSession(session({ id: "cs_3", metadata: { ...meta, offer: "save3" } }));
    expect(grants).toHaveLength(1);
  });

  it("records a ladder jig", async () => {
    const r = await fulfilPlanSession(session({ id: "cs_j", metadata: { type: "ladder_jig" } }));
    expect(r).toMatchObject({ ok: true, created: true });
    expect(state.emails).toEqual(["jig:buyer@example.com"]);
  });

  it("records a fixed plan (the chair) like any other plan, once", async () => {
    const meta = { type: "public_plan", plan_id: "adirondack-chair", promoter_id: "p1", promoter_referral_code: "SAM" };
    const r = await fulfilPlanSession(session({ id: "cs_c", metadata: meta }));
    expect(r).toMatchObject({ ok: true, created: true });
    await fulfilPlanSession(session({ id: "cs_c", metadata: meta })); // webhook + return page
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      email: "buyer@example.com",
      plan_id: "adirondack-chair",
      customer_name: "Pat Lee",
      referred_by_promoter_id: "p1",
      promoter_referral_code_snapshot: "SAM",
    });
    expect(state.emails).toEqual(["adirondack-chair:buyer@example.com"]);
  });

  it("won't record a fixed plan that doesn't exist", async () => {
    const r = await fulfilPlanSession(session({ id: "cs_x", metadata: { type: "public_plan", plan_id: "nope" } }));
    expect(r.ok).toBe(false);
    expect(state.rows).toHaveLength(0);
  });

  it("refuses unpaid sessions and other purchase types", async () => {
    expect((await fulfilPlanSession(session({ payment_status: "unpaid" }))).ok).toBe(false);
    expect((await fulfilPlanSession(session({ metadata: { type: "booking" } }))).ok).toBe(false);
    expect(state.rows).toHaveLength(0);
    expect(state.emails).toHaveLength(0);
  });
});

describe("bundle: the Mini Tote Rack Plans bought with the 27-gallon plans", () => {
  const bundle = (id = "cs_b") =>
    session({ id, metadata: { type: "diy_plan", design: "H4x4wt", tier: "interactive", bundle_mini: "1", promoter_id: "p1" } });

  it("grants the mini once, as its own paid row with its own email", async () => {
    await fulfilPlanSession(bundle());
    await fulfilPlanSession(bundle()); // webhook + return page + reconcile
    await fulfilPlanSession(bundle());
    const mini = state.rows.filter((r) => r.plan_id === "mini-tote-rack");
    expect(mini).toHaveLength(1);
    expect(mini[0]).toMatchObject({
      email: "buyer@example.com",
      stripe_session_id: "bundle_mini_cs_b",
      offer_code: "bundle",
      tier: "interactive",
      customer_name: "Pat Lee",
      referred_by_promoter_id: "p1",
    });
    expect(mini[0].included_from ?? null).toBeNull(); // a paid product: reviews and check-ins apply
    expect(state.emails).toEqual(["tote:buyer@example.com", "mini:buyer@example.com"]);
  });

  it("retries a failed grant on the next call", async () => {
    await fulfilPlanSession(session({ id: "cs_x" })); // the 27-gallon row exists, no bundle flag yet
    await fulfilPlanSession(bundle("cs_x")); // same session seen again with the bundle
    expect(state.rows.filter((r) => r.stripe_session_id === "bundle_mini_cs_x")).toHaveLength(1);
  });

  it("a buyer who already owns the mini gets no second copy (logged for a refund)", async () => {
    state.rows.push({ email: "BUYER@example.com", plan_id: "mini-tote-rack", stripe_session_id: "cs_old", access_token: "old" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await fulfilPlanSession(bundle("cs_o"));
    expect(state.rows.filter((r) => r.plan_id === "mini-tote-rack")).toHaveLength(1);
    expect(warn.mock.calls.some((c) => String(c[0]).includes("bundleOwnedMini"))).toBe(true);
    warn.mockRestore();
  });

  it("no bundle flag, no mini", async () => {
    await fulfilPlanSession(session({ id: "cs_n" }));
    expect(state.rows.some((r) => r.plan_id === "mini-tote-rack")).toBe(false);
  });
});
