import { beforeEach, describe, expect, it, vi } from "vitest";

// A tiny in-memory stand-in for the few Supabase calls tote-networks makes.
type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  transfers: [] as Record<string, unknown>[],
  reversals: [] as string[],
  eligible: true,
}));

vi.mock("stripe", () => ({
  default: class {
    transfers = {
      create: async (p: Record<string, unknown>) => {
        state.transfers.push(p);
        return { id: `tr_${state.transfers.length}` };
      },
      createReversal: async (id: string) => {
        state.reversals.push(id);
        return { id: "trr_1" };
      },
    };
  },
}));
vi.mock("@/lib/stripe/cross-border", () => ({
  checkTransferEligibility: async () => (state.eligible ? { ok: true } : { ok: false, detail: "cross-border" }),
}));
vi.mock("@/lib/supabase-server", () => {
  function query(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let insert: Row | null = null;
    const rows = () => (state.tables[table] ??= []);
    const matching = () => rows().filter((r) => filters.every((f) => f(r)));
    const run = () => {
      if (insert) {
        const dup = rows().some((r) => r.booking_id === insert!.booking_id && r.kind === insert!.kind);
        if (!dup) rows().push({ id: `e${rows().length + 1}`, ...insert });
        return [];
      }
      const hit = matching();
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return hit;
    };
    const q = {
      select: () => q,
      update: (p: Row) => ((patch = p), q),
      upsert: (p: Row) => ((insert = p), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      lte: (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), q),
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok),
    };
    return q;
  }
  return { getServiceClient: () => ({ from: query }) };
});

import { processDueNetworkPayouts, recordCollectedCut, recordOwedCut, voidBookingCuts } from "./tote-networks";

const past = new Date(Date.now() - 86_400_000).toISOString();

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  state.transfers = [];
  state.reversals = [];
  state.eligible = true;
  state.tables = {
    tote_networks: [{ id: "n1", owner_id: "u1", name: "Acme Totes" }],
    profiles: [{ id: "u1", stripe_account_id: "acct_parent" }],
    tote_business_bookings: [
      { id: "bk1", business_id: "b1", network_id: "n1", network_cut_cents: 1500, network_collected_cents: 1500, price_cents: 15000, status: "confirmed", payment_status: "paid" },
      { id: "bk2", business_id: "b1", network_id: "n1", network_cut_cents: 1000, network_collected_cents: 0, price_cents: 10000, status: "confirmed", payment_status: "unpaid" },
      { id: "bk3", business_id: "b2", network_id: null, network_cut_cents: 0, network_collected_cents: 0, price_cents: 9000, status: "confirmed", payment_status: "paid" },
    ],
    tote_network_earnings: [],
  };
});

describe("recording the cut", () => {
  it("holds a collected cut once per booking", async () => {
    await recordCollectedCut("bk1", "pi_1");
    await recordCollectedCut("bk1", "pi_1");
    const rows = state.tables.tote_network_earnings;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "collected", amount_cents: 1500, status: "held", booking_cents: 15000 });
  });
  it("records nothing for a booking outside a network", async () => {
    await recordCollectedCut("bk3", "pi_3");
    await recordOwedCut("bk3");
    expect(state.tables.tote_network_earnings).toHaveLength(0);
  });
  it("records what wasn't taken by card as owed", async () => {
    await recordOwedCut("bk2");
    expect(state.tables.tote_network_earnings[0]).toMatchObject({ kind: "owed", amount_cents: 1000, status: "owed" });
  });
  it("owes nothing when the whole cut rode on the card payment", async () => {
    await recordOwedCut("bk1");
    expect(state.tables.tote_network_earnings).toHaveLength(0);
  });
});

describe("processDueNetworkPayouts", () => {
  it("pays a due cut to the parent's Stripe once", async () => {
    await recordCollectedCut("bk1", "pi_1");
    state.tables.tote_network_earnings[0].due_at = past;
    expect(await processDueNetworkPayouts()).toEqual({ paid: 1, held: 0, voided: 0 });
    expect(await processDueNetworkPayouts()).toEqual({ paid: 0, held: 0, voided: 0 });
    expect(state.transfers).toHaveLength(1);
    expect(state.transfers[0]).toMatchObject({ amount: 1500, destination: "acct_parent", transfer_group: "pi_1" });
    expect(state.tables.tote_network_earnings[0]).toMatchObject({ status: "paid", stripe_transfer_id: "tr_1" });
  });
  it("waits out the hold", async () => {
    await recordCollectedCut("bk1", "pi_1");
    expect(await processDueNetworkPayouts()).toEqual({ paid: 0, held: 0, voided: 0 });
  });
  it("holds it while the parent hasn't connected Stripe", async () => {
    state.tables.profiles[0].stripe_account_id = null;
    await recordCollectedCut("bk1", "pi_1");
    state.tables.tote_network_earnings[0].due_at = past;
    expect(await processDueNetworkPayouts()).toEqual({ paid: 0, held: 1, voided: 0 });
    expect(state.tables.tote_network_earnings[0]).toMatchObject({ status: "held" });
    expect(String(state.tables.tote_network_earnings[0].last_error)).toMatch(/Stripe/);
  });
  it("voids the cut on a booking cancelled before payout", async () => {
    await recordCollectedCut("bk1", "pi_1");
    state.tables.tote_network_earnings[0].due_at = past;
    state.tables.tote_business_bookings[0].status = "cancelled";
    expect(await processDueNetworkPayouts()).toEqual({ paid: 0, held: 0, voided: 1 });
    expect(state.transfers).toHaveLength(0);
  });
});

describe("voidBookingCuts", () => {
  it("voids a held cut and owed amount", async () => {
    await recordCollectedCut("bk1", "pi_1");
    await voidBookingCuts("bk1");
    expect(state.tables.tote_network_earnings[0].status).toBe("void");
    expect(state.reversals).toHaveLength(0);
  });
  it("reverses a cut already paid to the parent", async () => {
    await recordCollectedCut("bk1", "pi_1");
    state.tables.tote_network_earnings[0].due_at = past;
    await processDueNetworkPayouts();
    await voidBookingCuts("bk1");
    expect(state.reversals).toEqual(["tr_1"]);
    expect(state.tables.tote_network_earnings[0].status).toBe("void");
  });
});
