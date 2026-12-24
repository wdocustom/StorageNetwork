import { beforeEach, describe, expect, it, vi } from "vitest";

let biz: Record<string, unknown>;
let rows: Record<string, unknown>[];
let fail = false;
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (t: string) => {
      if (fail) throw new Error("down");
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "lte", "gte"]) q[k] = () => q;
      q.single = async () => ({ data: biz });
      q.maybeSingle = async () => ({ data: rows[0] });
      q.then = (ok: (v: unknown) => void) => ok({ data: t === "tote_businesses" ? biz : rows });
      return q;
    },
  }),
}));
import { gearToBuy } from "./tote-gear";

const row = (id: string, day: number) => ({ id, status: "requested", payment_status: "paid", delivery_date: "2027-01-05", pickup_date: "2027-01-12", dolly_count: 1, extras: [{ id: "hand-truck", name: "Hand truck", qty: 1 }], created_at: `2026-12-0${day}T00:00:00Z` });

beforeEach(() => {
  fail = false;
  biz = { rental_dolly_stock: 12, extras: [{ id: "hand-truck", name: "Hand truck", price_cents: 3000, stock: 1 }] };
  rows = [row("new", 2), row("old", 1)];
});

describe("gearToBuy", () => {
  it("says what to buy and by when", async () => {
    expect(await gearToBuy("b", "new")).toEqual({ note: "You need 1 more hand truck for this booking. Buy it by Tue, Jan 5 to complete it.", short: "Buy 1 more hand truck by Tue, Jan 5" });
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
