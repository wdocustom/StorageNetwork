/**
 * Move a whole tote: label, color, photo, notes and items go to the new spot;
 * an occupied spot trades places. Customers had to delete and retype.
 */
import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let nextId = 0;

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let inserted: Row | null = null;
      const rows = () => (tables[table] ||= []).filter((r) => filters.every((f) => f(r)));
      const run = () => {
        if (inserted) return { data: inserted, error: null };
        if (patch) {
          const hit = rows();
          for (const r of hit) Object.assign(r, patch);
          return { data: hit, error: null };
        }
        return { data: rows(), error: null };
      };
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return chain; },
        ilike: (k: string, v: string) => { filters.push((r) => String(r[k]).toLowerCase() === v.toLowerCase()); return chain; },
        in: (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return chain; },
        order: () => chain,
        update: (p: Row) => { patch = p; return chain; },
        insert: (r: Row) => { inserted = { id: `new-${++nextId}`, label: "", color: "", photo_url: null, notes: "", ...r }; (tables[table] ||= []).push(inserted); return chain; },
        single: () => Promise.resolve({ data: inserted ?? rows()[0] ?? null, error: null }),
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve(run()),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/server/request-link", () => ({ requestQuoteUrl: () => null }));

const { moveTote, getMoveTargets } = await import("./tote-inventory");

const T1 = "token-1-xxxxxxxxxxxxxxxx";
const rack = (n: number, extra: Row = {}): Row => ({
  id: `rack-${n}`, access_token: `token-${n}-xxxxxxxxxxxxxxxx`, label: `Rack ${n}`, cols: 3, rows: 2,
  lead_id: "lead-a", customer_email: null, created_at: `2026-10-0${n}T00:00:00Z`, ...extra,
});
const slot = (id: string, rackId: string, col: number, row: number, extra: Row = {}): Row => ({
  id, rack_id: rackId, col, row, label: "", color: "", photo_url: null, notes: "", ...extra,
});
const itemsIn = (slotId: string) => tables.inventory_items.filter((i) => i.slot_id === slotId).map((i) => i.name).sort();

beforeEach(() => {
  tables = {
    inventory_racks: [rack(1), rack(2), rack(3, { lead_id: "lead-other", customer_email: "x@y.com" })],
    inventory_slots: [
      slot("xmas", "rack-1", 0, 0, { label: "Christmas", color: "red", photo_url: "p.jpg", notes: "fragile" }),
      slot("tools", "rack-1", 1, 0, { label: "Tools", color: "blue" }),
      slot("stranger", "rack-3", 0, 0, { label: "Not yours" }),
    ],
    inventory_items: [
      { id: "i1", slot_id: "xmas", name: "Lights" },
      { id: "i2", slot_id: "xmas", name: "Ornaments" },
      { id: "i3", slot_id: "tools", name: "Drill" },
    ],
    profiles: [],
  };
});

describe("moveTote", () => {
  it("moves everything into an empty spot and leaves the old one empty", async () => {
    const res = await moveTote(T1, "xmas", { rackId: "rack-1", col: 2, row: 1 });
    expect(res).toEqual({ ok: true, swapped: false });
    const moved = tables.inventory_slots.find((s) => s.col === 2 && s.row === 1 && s.rack_id === "rack-1")!;
    expect(moved).toMatchObject({ label: "Christmas", color: "red", photo_url: "p.jpg", notes: "fragile" });
    expect(itemsIn(moved.id as string)).toEqual(["Lights", "Ornaments"]);
    expect(tables.inventory_slots.find((s) => s.id === "xmas")).toMatchObject({ label: "", color: "", photo_url: null, notes: "" });
    expect(itemsIn("xmas")).toEqual([]);
  });

  it("trades places with the tote already in the spot", async () => {
    const res = await moveTote(T1, "xmas", { rackId: "rack-1", col: 1, row: 0 });
    expect(res).toEqual({ ok: true, swapped: true });
    expect(tables.inventory_slots.find((s) => s.id === "tools")).toMatchObject({ label: "Christmas", color: "red" });
    expect(tables.inventory_slots.find((s) => s.id === "xmas")).toMatchObject({ label: "Tools", color: "blue" });
    expect(itemsIn("tools")).toEqual(["Lights", "Ornaments"]);
    expect(itemsIn("xmas")).toEqual(["Drill"]);
  });

  it("moves to another of the customer's racks", async () => {
    const res = await moveTote(T1, "xmas", { rackId: "rack-2", col: 0, row: 0 });
    expect(res.ok).toBe(true);
    const moved = tables.inventory_slots.find((s) => s.rack_id === "rack-2")!;
    expect(itemsIn(moved.id as string)).toEqual(["Lights", "Ornaments"]);
  });

  it("refuses someone else's rack, a spot off the rack, and a tote on another rack", async () => {
    expect((await moveTote(T1, "xmas", { rackId: "rack-3", col: 1, row: 0 })).ok).toBe(false);
    expect((await moveTote(T1, "xmas", { rackId: "rack-1", col: 3, row: 0 })).ok).toBe(false);
    expect((await moveTote(T1, "stranger", { rackId: "rack-1", col: 2, row: 1 })).ok).toBe(false);
    expect(itemsIn("xmas")).toEqual(["Lights", "Ornaments"]);
  });

  it("does nothing when dropped on its own spot", async () => {
    expect(await moveTote(T1, "xmas", { rackId: "rack-1", col: 0, row: 0 })).toEqual({ ok: true, swapped: false });
    expect(itemsIn("xmas")).toEqual(["Lights", "Ornaments"]);
  });
});

describe("getMoveTargets", () => {
  it("lists this rack first, then the customer's others, never a stranger's", async () => {
    const res = await getMoveTargets(T1);
    expect(res.racks.map((r) => [r.id, r.current])).toEqual([["rack-1", true], ["rack-2", false]]);
    expect(res.racks[0].slots.map((s) => s.label).sort()).toEqual(["Christmas", "Tools"]);
  });
});
