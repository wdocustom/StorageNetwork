/**
 * Changing a confirmed rental: nothing moves until the business says yes;
 * money is added to an unpaid total or paid on its own, once; one question
 * at a time; and only that business can answer.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/tote-move-details";
import { usToday } from "@/lib/tote-changes";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
const sent: string[] = [];
const expired: string[] = [];
const refunds: string[] = [];
let sessions: Record<string, Row>;
let user: { id: string } | null;
let inUse = 0;

/** Just enough of supabase-js over in-memory tables. */
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let run: (() => { data: Row[]; error: null | { code: string } }) | null = null;
  const all = () => (tables[table] ??= []);
  const rows = () => all().filter((r) => filters.every((f) => f(r)));
  const out = () => (run ? run() : { data: rows().map((r) => ({ ...r })), error: null });
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), chain),
    in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), chain),
    gte: () => chain,
    or: () => (filters.push((r) => r.status === "open" || r.payment === "due"), chain),
    order: () => chain,
    limit: () => chain,
    update: (p: Row) => ((run = () => ({ data: rows().map((r) => Object.assign(r, p)), error: null })), chain),
    insert: (r: Row) => (
      (run = () => {
        if (table === "tote_booking_changes" && all().some((x) => x.booking_id === r.booking_id && x.status === "open")) return { data: [], error: { code: "23505" } };
        const row = { id: `00000000-0000-4000-8000-${String(all().length + 1).padStart(12, "0")}`, status: "open", payment: "none", reply: null, answered_at: null, stripe_checkout_session_id: null, ...r };
        all().push(row);
        return { data: [row], error: null };
      }),
      chain
    ),
    maybeSingle: async () => ({ data: out().data[0] ?? null, error: null }),
    single: async () => {
      const r = out();
      return { data: r.data[0] ?? null, error: r.error };
    },
    then: (resolve: (v: unknown) => unknown) => resolve(out()),
  };
  return chain;
}
const rpc = async (fn: string) => ({ data: fn === "tote_rental_capacity" ? 60 : [{ day: "x", totes: inUse }] });

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from, rpc }) }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => user }));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/server/push", () => ({ pushToToteOwner: async () => {} }));
vi.mock("@/lib/server/storefront-base", () => ({ storefrontReturnBase: async () => "https://demo.example" }));
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailChangeRequested: async (_b: Row, _k: Row, c: Row) => void sent.push(`asked: ${c.what}`),
  emailChangeAnswered: async (_b: Row, _k: Row, c: Row) => void sent.push(`${c.outcome}: ${c.what}`),
}));
vi.mock("@/lib/server/tote-booking-payments", () => ({
  businessStripeAccount: async () => "acct_1",
  bookingStripe: () => ({
    checkout: {
      sessions: {
        create: async (o: Row) => {
          const id = `cs_${Object.keys(sessions).length + 1}`;
          sessions[id] = { id, status: "open", payment_status: "unpaid", url: `https://pay/${id}`, payment_intent: `pi_${id}`, ...o };
          return sessions[id];
        },
        retrieve: async (id: string) => sessions[id],
        expire: async (id: string) => (expired.push(id), Object.assign(sessions[id], { status: "expired" })),
      },
    },
    refunds: { create: async (o: Row) => void refunds.push(o.payment_intent as string) },
  }),
}));

const { askForChange, withdrawChange, answerChange, startChangePayment, confirmChangePayment, markChangePaid } = await import("./tote-changes");
const { endChanges, finalizeChangePayment } = await import("@/lib/server/tote-changes");

const TOKEN = "11111111-2222-4333-8444-555555555555";
const today = usToday();
const booking = () => tables.tote_business_bookings[0];
const change = (i = 0) => tables.tote_booking_changes[i];
const ask = async (input: Parameters<typeof askForChange>[2]) => {
  const r = await askForChange("demo", TOKEN, input);
  if (!r.ok) throw new Error(r.error);
  return r.change.id;
};

beforeEach(() => {
  [sent, expired, refunds].forEach((x) => (x.length = 0));
  sessions = {};
  inUse = 0;
  user = { id: "owner-1" };
  tables = {
    tote_businesses: [
      { id: "biz-1", owner_id: "owner-1", plan: "own_brand", name: "Demo Totes", slug: "demo", city: null, contact_email: "owner@example.com", payments_enabled: true, extras: [], agreement_terms: { extra_week_cents: 4900 }, min_notice_days: 1, closed_weekdays: [], time_windows: [], service_zips: [] },
      { id: "biz-2", owner_id: "owner-2", plan: "own_brand", name: "Other", slug: "other" },
    ],
    tote_business_bookings: [
      {
        id: "bk-1", business_id: "biz-1", access_token: TOKEN, status: "confirmed", payment_status: "paid", package_name: "Home", tote_count: 30, duration_days: 14, price_cents: 20000, extras: [],
        customer_name: "Pat Doe", customer_email: "pat@example.com", delivery_address: "1 Main St", delivery_zip: "68102", delivery_date: addDays(today, 5), pickup_date: addDays(today, 19),
        delivery_window: null, pickup_window: null, pickup_address: null, pickup_zip: null, pickup_requested_at: null, stripe_checkout_session_id: null,
      },
    ],
    tote_booking_changes: [],
    tote_business_blocked_dates: [],
  };
});

describe("asking", () => {
  it("changes nothing by itself, and one question at a time", async () => {
    const id = await ask({ kind: "longer", weeks: 1 });
    expect(booking().pickup_date).toBe(addDays(today, 19));
    expect(change()).toMatchObject({ price_cents: 4900, status: "open" });
    expect((await askForChange("demo", TOKEN, { kind: "longer", weeks: 2 })).ok).toBe(false);
    expect((await withdrawChange("demo", TOKEN, id)).ok).toBe(true);
    expect((await askForChange("demo", TOKEN, { kind: "longer", weeks: 2 })).ok).toBe(true);
  });
  it("needs the private link on the business's own site", async () => {
    expect((await askForChange("other", TOKEN, { kind: "longer", weeks: 1 })).ok).toBe(false);
    expect((await askForChange("demo", "nope", { kind: "longer", weeks: 1 })).ok).toBe(false);
  });
});

describe("answering", () => {
  it("a no leaves the rental alone and tells them", async () => {
    const before = { ...booking() };
    expect((await answerChange(await ask({ kind: "longer", weeks: 1 }), false)).ok).toBe(true);
    expect(booking()).toEqual(before);
    expect(sent.at(-1)).toMatch(/^declined/);
  });
  it("is only for that business's owner, and only once", async () => {
    const id = await ask({ kind: "longer", weeks: 1 });
    for (const u of [{ id: "owner-2" }, null]) {
      user = u;
      expect((await answerChange(id, true)).ok).toBe(false);
    }
    user = { id: "owner-1" };
    const both = await Promise.all([answerChange(id, true), answerChange(id, true)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(booking().duration_days).toBe(21);
  });
  it("adds the price to a rental that isn't paid, and closes the old payment page", async () => {
    Object.assign(booking(), { payment_status: "unpaid", stripe_checkout_session_id: "cs_old" });
    sessions.cs_old = { id: "cs_old", status: "open" };
    const r = await answerChange(await ask({ kind: "longer", weeks: 2 }), true);
    expect(r.ok && r.due).toBe(false);
    expect(booking()).toMatchObject({ price_cents: 29800, pickup_date: addDays(today, 33), extras: [{ name: "Extra week", qty: 2, unit_cents: 4900 }] });
    expect(expired).toEqual(["cs_old"]);
  });
  it("warns once before leaving them short on totes", async () => {
    inUse = 40;
    const id = await ask({ kind: "dates", deliveryDate: addDays(today, 8) });
    expect(await answerChange(id, true)).toMatchObject({ ok: false, short: 10 });
    expect(booking().delivery_date).toBe(addDays(today, 5));
    expect((await answerChange(id, true, { anyway: true })).ok).toBe(true);
    expect(booking()).toMatchObject({ delivery_date: addDays(today, 8), pickup_date: addDays(today, 22), duration_days: 14 });
  });
  it("won't apply to a rental that moved on", async () => {
    const id = await ask({ kind: "longer", weeks: 1 });
    booking().pickup_date = addDays(today, 25);
    expect((await answerChange(id, true)).ok).toBe(false);
    expect(change().status).toBe("open");
  });
});

describe("paying for it", () => {
  const due = async () => {
    const id = await ask({ kind: "longer", weeks: 1 });
    expect(await answerChange(id, true)).toMatchObject({ ok: true, due: true });
    return id;
  };
  it("is separate when the rental was already paid, and counts once", async () => {
    const id = await due();
    expect(booking().price_cents).toBe(20000);
    expect((await startChangePayment("demo", TOKEN, id)).ok).toBe(true);
    expect((await confirmChangePayment("demo", TOKEN, "cs_1")).status).toBe("pending");
    sessions.cs_1.payment_status = "paid";
    expect((await confirmChangePayment("demo", TOKEN, "cs_1")).status).toBe("paid");
    await finalizeChangePayment("cs_1", "acct_1"); // the webhook, after
    expect(booking().price_cents).toBe(24900);
    expect(sent.filter((x) => x.startsWith("paid"))).toHaveLength(1);
  });
  it("opens one payment page at a time", async () => {
    const id = await due();
    await startChangePayment("demo", TOKEN, id);
    await startChangePayment("demo", TOKEN, id);
    expect(expired).toEqual(["cs_1"]);
  });
  it("can be marked paid another way", async () => {
    const id = await due();
    await startChangePayment("demo", TOKEN, id);
    await markChangePaid(id);
    await markChangePaid(id);
    expect(booking().price_cents).toBe(24900);
    expect(expired).toEqual(["cs_1"]);
    expect((await startChangePayment("demo", TOKEN, id)).ok).toBe(false);
  });
  it("goes back when the rental is cancelled", async () => {
    const id = await due();
    await startChangePayment("demo", TOKEN, id);
    sessions.cs_1.payment_status = "paid";
    await confirmChangePayment("demo", TOKEN, "cs_1");
    await endChanges("bk-1", true);
    await endChanges("bk-1", true);
    expect(refunds).toEqual(["pi_cs_1"]);
  });
});
