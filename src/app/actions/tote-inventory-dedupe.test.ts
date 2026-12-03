/**
 * One set of inventory racks per job, however many times it's set up.
 *
 * Bug: job #630057b6 (4 racks) got 8. Two job-ticket loads at the same
 * moment both saw "no racks yet" and both created a full set. The database
 * now refuses a second rack at the same job position (migration 175); this
 * stand-in enforces that unique key the same way.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let racks: Row[];
let seq = 0;

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      const filters: Array<(r: Row) => boolean> = [];
      const rows = () => racks.filter((r) => filters.every((f) => f(r)));
      let inserted: Row | null = null;
      let conflict = false;
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => {
          filters.push((r) => r[k] === v);
          return chain;
        },
        order: () => chain,
        insert: (row: Row) => {
          // unique (lead_id, job_rack_number); NULLs never clash
          conflict =
            row.lead_id != null &&
            row.job_rack_number != null &&
            racks.some((r) => r.lead_id === row.lead_id && r.job_rack_number === row.job_rack_number);
          if (!conflict) {
            inserted = { ...row, id: `rack-${++seq}`, created_at: new Date(seq).toISOString() };
            racks.push(inserted);
          }
          return chain;
        },
        // Yield between the insert and its result, as a real round trip does
        single: async () => {
          await new Promise((r) => setTimeout(r, 0));
          return conflict ? { data: null, error: { code: "23505", message: "duplicate key" } } : { data: inserted, error: null };
        },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
      };
      return chain;
    },
  }),
}));

vi.mock("@/lib/server/request-link", () => ({ requestQuoteUrl: () => null }));

const { createRacksForJob } = await import("./tote-inventory");

const job = {
  leadId: "lead-630057b6",
  installerId: "installer-1",
  customerName: "Sami",
  customerEmail: "",
  shelfConfigs: [
    { cols: 4, rows: 4 },
    { cols: 4, rows: 4 },
    { cols: 2, rows: 6 },
    { cols: 2, rows: 6 },
  ],
};

beforeEach(() => {
  racks = [];
  seq = 0;
});

describe("createRacksForJob", () => {
  it("makes one set when two setups run at the same moment", async () => {
    const [a, b] = await Promise.all([createRacksForJob(job), createRacksForJob(job)]);

    expect(racks).toHaveLength(4);
    expect(racks.map((r) => r.job_rack_number)).toEqual([1, 2, 3, 4]);
    expect(a.error).toBeUndefined();
    expect(b.error).toBeUndefined();
    expect(b.racks.map((r) => r.id)).toEqual(a.racks.map((r) => r.id));
  });

  it("returns the existing racks when set up again later", async () => {
    await createRacksForJob(job);
    const again = await createRacksForJob(job);

    expect(racks).toHaveLength(4);
    expect(again.error).toBeUndefined();
    expect(again.racks.map((r) => r.label)).toEqual(["Rack 1", "Rack 2", "Rack 3", "Rack 4"]);
  });
});
