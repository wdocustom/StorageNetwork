import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://x.test" }));
vi.mock("@/lib/emails/designSaleTemplates", () => ({ sendDesignSaleEmail: vi.fn() }));

import { DESIGN_SALE_CAMPAIGN, designSaleRecipients, processDesignLeadSale } from "./design-lead-sale";

// ── Minimal in-memory Supabase ───────────────────────────────────────────
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
function from(table: string) {
  const rows = (tables[table] ??= []);
  const filters: ((r: Row) => boolean)[] = [];
  let op: "select" | "delete" = "select";
  let sort: string | null = null;
  const run = () => {
    const hit = rows.filter((r) => filters.every((f) => f(r)));
    if (op === "delete") {
      tables[table] = rows.filter((r) => !hit.includes(r));
      return { data: null, error: null };
    }
    const out = sort ? [...hit].sort((a, b) => String(b[sort!]).localeCompare(String(a[sort!]))) : hit;
    return { data: out, error: null };
  };
  const api: Record<string, unknown> = {
    select: () => api,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), api),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), api),
    order: (c: string) => ((sort = c), api),
    limit: () => api,
    delete: () => ((op = "delete"), api),
    insert: async (row: Row) => {
      if (table === "plan_buyer_campaigns" && rows.some((r) => r.email === row.email && r.campaign === row.campaign)) {
        return { error: { code: "23505", message: "dup" } };
      }
      rows.push(row);
      return { error: null };
    },
    then: (resolve: (v: unknown) => unknown) => resolve(run()),
  };
  return api;
}
const db = { from } as unknown as SupabaseClient;

const DURING = Date.parse("2026-12-01T20:00:00Z");
const lead = (email: string, design: string, created_at: string) => ({ email, design, design_name: null, created_at });

beforeEach(() => {
  tables = {
    plan_design_leads: [
      lead("Amy@x.com", "H3x3wt", "2026-11-20T00:00:00Z"),
      lead("amy@x.com", "H5x4wt", "2026-11-28T00:00:00Z"), // newer: this one
      lead("bob@x.com", "not-a-design", "2026-11-29T00:00:00Z"),
      lead("bob@x.com", "H2x4t", "2026-11-21T00:00:00Z"),
      lead("cat@x.com", "H4x4wt", "2026-11-22T00:00:00Z"), // bought 27-gal
      lead("dan@x.com", "H4x4wt", "2026-11-23T00:00:00Z"), // bought Mini
    ],
    public_plan_purchases: [
      { email: "cat@x.com", plan_id: "tote-organizer" },
      { email: "dan@x.com", plan_id: "mini-tote-rack" },
    ],
    plan_buyer_campaigns: [{ email: "amy@x.com", campaign: "design_lead_comeback" }], // got the come-back email: still eligible
  };
});

describe("designSaleRecipients", () => {
  it("everyone who saved a design and hasn't bought either plan, with their newest design that opens", async () => {
    const r = await designSaleRecipients(db);
    expect(r.map((x) => x.email).sort()).toEqual(["amy@x.com", "bob@x.com"]);
    const amy = r.find((x) => x.email === "amy@x.com")!;
    expect(amy.email_data.design.units[0]).toMatchObject({ cols: 5, rows: 4 });
    expect(amy.email_data.link).toMatch(/^https:\/\/x\.test\/plans\/tote-racks\?design=.*utm_source=design_sale/);
    expect(r.find((x) => x.email === "bob@x.com")!.email_data.design.units[0]).toMatchObject({ cols: 2, rows: 4 });
  });
});

describe("processDesignLeadSale", () => {
  it("emails each once while the sale runs, and never twice across runs", async () => {
    const send = vi.fn(async () => ({ success: true }));
    expect(await processDesignLeadSale(db, send, DURING, 0)).toMatchObject({ saleOn: true, eligible: 2, sent: 2 });
    expect(tables.plan_buyer_campaigns.filter((c) => c.campaign === DESIGN_SALE_CAMPAIGN)).toHaveLength(2);
    expect(await processDesignLeadSale(db, send, DURING + 3600_000, 0)).toMatchObject({ eligible: 0, sent: 0 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("sends nothing outside the sale", async () => {
    const send = vi.fn(async () => ({ success: true }));
    expect(await processDesignLeadSale(db, send, Date.parse("2026-12-02T06:00:00Z"), 0)).toEqual({ saleOn: false, eligible: 0, sent: 0, errors: [] });
    expect(await processDesignLeadSale(db, send, Date.parse("2026-11-30T05:00:00Z"), 0)).toMatchObject({ saleOn: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("releases a failed send so the next run retries it", async () => {
    const send = vi.fn(async (to: string) => (to === "bob@x.com" ? { success: false, error: "bounce" } : { success: true }));
    const first = await processDesignLeadSale(db, send, DURING, 0);
    expect(first).toMatchObject({ sent: 1, errors: ["bob@x.com: bounce"] });
    send.mockImplementation(async () => ({ success: true }));
    expect(await processDesignLeadSale(db, send, DURING, 0)).toMatchObject({ eligible: 1, sent: 1 });
  });
});
