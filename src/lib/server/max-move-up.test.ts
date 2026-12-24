import { beforeEach, describe, expect, it, vi } from "vitest";
import { moveUpCharges, moveUpPrice } from "@/lib/max-move-up";

const s = vi.hoisted(() => ({
  updates: [] as { p: Record<string, unknown>; o: unknown }[],
  coupons: [] as Record<string, unknown>[],
  previewTotal: null as number | null,
  reverse: false,
  fail: null as Error | null,
  meta: {} as Record<string, string>,
  writes: [] as Record<string, unknown>[],
  row: {} as Record<string, unknown> | null,
}));
const DAY = 86_400;
const now = Math.floor(Date.now() / 1000);

vi.mock("@/lib/server/max-client-checkout", () => ({
  maxClientStripe: () => ({
    subscriptions: {
      retrieve: async () => ({ id: "sub_1", status: "active", customer: "cus_1", metadata: { toteBusinessId: "b1", ...s.meta }, latest_invoice: { amount_paid: 8950 }, items: { data: [{ id: "si_1", current_period_start: now, current_period_end: now + 30 * DAY }] } }),
      update: async (_: string, p: Record<string, unknown>, o: unknown) => {
        if (s.fail) throw s.fail;
        s.updates.push({ p, o });
      },
    },
    products: { retrieve: async () => ({ id: "sn-max-with-marketing" }) },
    coupons: { create: async (c: Record<string, unknown>) => (s.coupons.push(c), { id: `co_${s.coupons.length - 1}` }) },
    // Takes discounts in the order given, or the reverse (whichever Stripe does)
    invoices: {
      createPreview: async (p: { discounts: { coupon: string }[] }) => {
        const list = p.discounts.map((d) => s.coupons[Number(d.coupon.slice(3))]);
        const total = (s.reverse ? [...list].reverse() : list).reduce((t, c) => (c.percent_off ? t / 2 : t - (c.amount_off as number)), 24900);
        return { total: s.previewTotal ?? total };
      },
    },
  }),
}));
vi.mock("@/lib/server/lead-packs", () => ({ claimPackForBusiness: vi.fn(async () => true) }));
vi.mock("@/lib/server/rentals-funnel", () => ({ recordBusinessStep: async () => {} }));
vi.mock("@/lib/email", () => ({ sendTransactionalEmail: async () => ({ success: true }), emailShell: (_: string, h: string) => h }));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      let wrote: Record<string, unknown> | null = null;
      const eqs: Record<string, unknown> = {};
      const q: Record<string, unknown> = {};
      for (const m of ["select", "is", "not"]) q[m] = () => q;
      q.eq = (k: string, v: unknown) => ((eqs[k] = v), q);
      q.update = (v: Record<string, unknown>) => ((wrote = v), q);
      const hit = () => s.row && (eqs.max_only === undefined || eqs.max_only === s.row.max_only) && !("slug" in eqs);
      q.maybeSingle = async () => ({ data: hit() ? { ...s.row } : null });
      q.then = (done: (r: unknown) => void) => {
        const ok = hit();
        if (ok && wrote) {
          s.writes.push(wrote);
          Object.assign(s.row!, wrote);
        }
        done({ data: ok ? [{ id: "b1" }] : [], error: null });
      };
      return q;
    },
  }),
}));

import { moveUp, moveUpQuote } from "./max-move-up";
const TOKEN = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  s.updates.length = s.coupons.length = s.writes.length = 0;
  s.previewTotal = null;
  s.reverse = false;
  s.fail = null;
  s.meta = {};
  s.row = { id: "b1", max_only: true, name: "Sample Bin Co", contact_email: "a@example.test", external_url: "https://sample.example", max_marketing_status: "active", max_marketing_subscription_id: "sub_1", max_comped: false, max_radius_miles: 60, prefilled: { packToken: "x" } };
});

describe("what switching costs", () => {
  it("is the first month at half off, less what's unused", () => {
    expect(moveUpPrice(8950, 0, 30, 0)).toEqual({ creditCents: 8950, dueCents: 3500, halfCents: 12450, months: 1 });
    expect(moveUpPrice(8950, 0, 30, 15)).toMatchObject({ creditCents: 4475, dueCents: 7975 });
    expect(moveUpPrice(8950, 0, 30, 40)).toMatchObject({ creditCents: 0, dueCents: 12450 });
    // Never owed money back, never more credit than the first month
    expect(moveUpPrice(17900, 0, 30, 0)).toMatchObject({ creditCents: 12450, dueCents: 0 });
  });
});

describe("switching", () => {
  it("changes the same subscription and makes them a full business", async () => {
    const due = (await moveUpQuote(TOKEN))!.dueCents;
    const r = await moveUp(TOKEN, due);
    expect(r).toMatchObject({ ok: true });
    expect((r as { url: string }).url).toMatch(/^\/rentals\/claim\//);
    expect(s.coupons).toMatchObject([{ percent_off: 50, duration: "once" }, { amount_off: 12450 - due, duration: "once" }]);
    expect(s.updates).toHaveLength(1);
    expect(s.updates[0].p).toMatchObject({ billing_cycle_anchor: "now", proration_behavior: "none", payment_behavior: "error_if_incomplete", metadata: { toteBusinessId: "b1", maxOnly: "", movedUp: "true" } });
    expect(s.writes[0]).toMatchObject({ max_only: false, slug: "sample-bin-co", subscription_status: "active", website_url: "https://sample.example" });
  });
  it("gives the half-off months agreed with them, whichever order Stripe takes discounts", async () => {
    for (const reverse of [false, true]) {
      s.reverse = reverse;
      s.coupons.length = s.updates.length = 0;
      Object.assign(s.row!, { max_only: true, max_intro_months: 3 });
      const q = (await moveUpQuote(TOKEN))!;
      expect(q.months).toBe(3);
      expect(await moveUp(TOKEN, q.dueCents)).toMatchObject({ ok: true });
      expect(s.coupons[0]).toMatchObject({ percent_off: 50, duration: "repeating", duration_in_months: 3 });
      expect(s.updates[0].p.discounts).toEqual(reverse ? [{ coupon: "co_1" }, { coupon: "co_0" }] : [{ coupon: "co_0" }, { coupon: "co_1" }]);
      expect(s.row!.max_intro_months).toBeNull();
    }
  });
  it("lists every charge up to the regular price", () => {
    const at = Date.UTC(2026, 11, 24, 18) / 1000;
    expect(moveUpCharges(moveUpPrice(8950, 0, 30, 0, 3), at)).toEqual([
      { label: "Today", cents: 3500 }, { label: "Jan 24, 2027", cents: 12450 }, { label: "Feb 24, 2027", cents: 12450 }, { label: "Mar 24, 2027", cents: 24900 },
    ]);
    expect(moveUpCharges(moveUpPrice(8950, 0, 30, 0), at)).toEqual([{ label: "Today", cents: 3500 }, { label: "Jan 24, 2027", cents: 24900 }]);
  });
  it("won't charge an amount Stripe doesn't agree with, or one they didn't see", async () => {
    s.previewTotal = 24900;
    expect((await moveUp(TOKEN, 3500)).ok).toBe(false);
    s.previewTotal = null;
    expect((await moveUp(TOKEN, 1000)).ok).toBe(false);
    expect((await moveUp(TOKEN, 9999)).ok).toBe(false);
    expect(s.updates).toHaveLength(0);
    expect(s.writes).toHaveLength(0);
  });
  it("changes nothing when the card is declined", async () => {
    s.fail = Object.assign(new Error("declined"), { type: "StripeCardError" });
    expect(await moveUp(TOKEN, 3500)).toMatchObject({ ok: false, error: expect.stringContaining("declined") });
    expect(s.writes).toHaveLength(0);
  });
  it("finishes without charging again if it stopped after the payment", async () => {
    s.meta = { movedUp: "true" };
    expect((await moveUp(TOKEN, 3500)).ok).toBe(true);
    expect(s.updates).toHaveLength(0);
    expect(s.row!.max_only).toBe(false);
  });
  it("isn't for free clients or ones behind on payment", async () => {
    s.row!.max_comped = true;
    expect(await moveUpQuote(TOKEN)).toBeNull();
    s.row!.max_comped = false;
    s.row!.max_marketing_status = "past_due";
    expect((await moveUp(TOKEN, 3500)).ok).toBe(false);
  });
});
