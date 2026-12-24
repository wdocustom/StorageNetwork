import { beforeEach, describe, expect, it, vi } from "vitest";

let biz: Record<string, unknown>;
let rows: Record<string, unknown>[];
let fail = false;
let updates: Record<string, unknown>[] = [];
const emails: { id?: string }[] = [];
let emailFails = false;
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailEarlyPickup: async (_: unknown, b: { id: string }) => {
    if (emailFails) throw new Error("no");
    emails.push(b);
  },
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (t: string) => {
      if (fail) throw new Error("down");
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "lte", "gte", "is", "limit"]) q[k] = () => q;
      let id: unknown;
      q.eq = (c: string, v: unknown) => ((id = c === "id" ? v : id), q);
      q.update = (u: Record<string, unknown>) => (updates.push(u), q);
      q.single = async () => ({ data: biz });
      q.maybeSingle = async () => ({ data: rows.find((r) => r.id === id) ?? null });
      q.then = (ok: (v: unknown) => void) => ok({ data: t === "tote_businesses" ? [biz] : rows });
      return q;
    },
  }),
}));
import { askEarlyPickup, askEarlyPickups, gearToBuy } from "./tote-gear";

const row = (id: string, day: number) => ({ id, status: "requested", payment_status: "paid", delivery_date: "2027-01-05", pickup_date: "2027-01-12", dolly_count: 1, extras: [{ id: "hand-truck", name: "Hand truck", qty: 1 }], created_at: `2026-12-0${day}T00:00:00Z` });

beforeEach(() => {
  fail = false;
  emailFails = false;
  updates = [];
  emails.length = 0;
  biz = { rental_dolly_stock: 12, extras: [{ id: "hand-truck", name: "Hand truck", price_cents: 3000, stock: 1 }] };
  rows = [row("new", 2), row("old", 1)];
});

describe("gearToBuy", () => {
  it("says what to buy and by when", async () => {
    expect(await gearToBuy("b", "new")).toEqual({ note: "You need 1 more hand truck for this booking. Buy it by Tue, Jan 5 to complete it.", short: "Buy 1 more hand truck by Tue, Jan 5", early: "" });
  });
  it("is quiet when there's enough or nothing's counted, and never throws", async () => {
    rows = [row("new", 2)];
    expect(await gearToBuy("b", "new")).toBeNull();
    biz = { rental_dolly_stock: null, extras: [] };
    expect(await gearToBuy("b", "new")).toBeNull();
    fail = true;
    expect(await gearToBuy("b", "new")).toBeNull();
  });
});

describe("early pickups", () => {
  const out = { ...row("old", 1), customer_name: "Ava Walsh", status: "delivered", delivery_date: "2026-12-29", pickup_date: "2027-01-06" };
  beforeEach(() => {
    rows = [row("new", 2), out];
  });

  it("tells the owner who could bring it back in time", async () => {
    expect((await gearToBuy("b", "new"))?.early).toBe("Ava Walsh has 1 hand truck due back Wed, Jan 6. Get that back before this drop-off and you have enough.");
  });
  it("asks the customer who has it, close to the drop-off only", async () => {
    expect(await askEarlyPickups("2027-01-01")).toMatchObject({ asked: 0 });
    expect(await askEarlyPickups("2027-01-02")).toMatchObject({ asked: 1, errors: [] });
    expect(emails.map((e) => e.id)).toEqual(["old"]);
  });
  it("doesn't ask twice, someone who's packed, or someone without their totes", async () => {
    for (const o of [{ early_pickup_asked_at: "x" }, { pickup_requested_at: "x" }, { status: "confirmed" }]) {
      rows = [row("new", 2), { ...out, ...o }];
      expect(await askEarlyPickups("2027-01-02")).toMatchObject({ asked: 0 });
    }
  });
  it("can be tried again when the email fails", async () => {
    emailFails = true;
    expect((await askEarlyPickup("b", "old")).ok).toBe(false);
    expect(updates.at(-1)).toEqual({ early_pickup_asked_at: null });
  });
});
