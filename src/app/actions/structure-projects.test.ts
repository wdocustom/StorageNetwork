/**
 * Shed and coop projects: who may save, and booking from the customer's
 * link uses the price and deposit on the server, never the browser's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESETS } from "@/lib/structures/presets";

let account: { id: string; admin: boolean; name: string } | null;
let user: { id: string } | null;
let tables: Record<string, Record<string, unknown> | null>;
let writes: { table: string; op: string; row?: Record<string, unknown>; filters: [string, unknown][] }[];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/designer-access", () => ({ designerAccount: vi.fn(async () => account) }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: vi.fn(async () => user) }));
vi.mock("@/app/actions/fee-engine", () => ({ getDepositAmount: vi.fn(async (total: number) => Math.round(total * 0.25 * 100) / 100) }));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const w: (typeof writes)[number] = { table, op: "select", filters: [] };
      const chain: Record<string, unknown> = {};
      const done = () => {
        if (w.op !== "select") writes.push(w);
        if (w.op === "insert" && table === "leads") return { data: { id: "11111111-1111-4111-8111-111111111111" }, error: null };
        return { data: tables[table] ?? null, error: null };
      };
      for (const m of ["select", "order", "limit", "is"]) chain[m] = vi.fn(() => chain);
      chain.eq = vi.fn((k: string, v: unknown) => (w.filters.push([k, v]), chain));
      chain.insert = vi.fn((row: Record<string, unknown>) => ((w.op = "insert"), (w.row = row), chain));
      chain.update = vi.fn((row: Record<string, unknown>) => ((w.op = "update"), (w.row = row), chain));
      chain.maybeSingle = vi.fn(async () => done());
      chain.single = vi.fn(async () => done());
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve(done()).then(res);
      return chain;
    },
  }),
}));

const { listStructureProjects, saveStructureProject, setDesignerAccess, setProjectStepDone, startStructureBooking } = await import("@/app/actions/structure-projects");

const TOKEN = "22222222-2222-4222-8222-222222222222";
const projectRow = (over: Record<string, unknown> = {}) => ({
  id: "33333333-3333-4333-8333-333333333333",
  share_token: TOKEN,
  name: "Smith coop",
  spec: PRESETS["coop-8x8"],
  customer_name: "Pat Smith",
  customer_email: null,
  customer_phone: null,
  site_address: null,
  site_zip: null,
  price: "4200.00",
  customer_note: null,
  notes: "private",
  lead_id: null,
  shared_at: null,
  updated_at: "2026-12-09T00:00:00Z",
  installer_id: "44444444-4444-4444-8444-444444444444",
  leads: null,
  ...over,
});
const customer = { name: "Pat Smith", email: "pat@example.com", phone: "555-0100" };

beforeEach(() => {
  account = null;
  user = null;
  tables = {};
  writes = [];
});

describe("saving", () => {
  it("is refused without designer access", async () => {
    const r = await saveStructureProject({ spec: PRESETS["coop-8x8"], fields: { name: "x" } });
    expect(r).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });
  it("refuses a design that doesn't parse", async () => {
    account = { id: "44444444-4444-4444-8444-444444444444", admin: false, name: "Pat's Builds" };
    const r = await saveStructureProject({ spec: { nope: true }, fields: { name: "x" } });
    expect(r).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });
  it("updates only the installer's own project", async () => {
    account = { id: "44444444-4444-4444-8444-444444444444", admin: false, name: "Pat's Builds" };
    tables.structure_projects = projectRow();
    const r = await saveStructureProject({ id: "33333333-3333-4333-8333-333333333333", spec: PRESETS["coop-8x8"], fields: { name: "Smith coop", price: 4200 } });
    expect(r.ok).toBe(true);
    expect(writes[0].filters).toContainEqual(["installer_id", account.id]);
  });
});

describe("designer access switch", () => {
  it("is admin only", async () => {
    user = { id: "55555555-5555-4555-8555-555555555555" };
    tables.profiles = { is_admin: false };
    expect(await setDesignerAccess("44444444-4444-4444-8444-444444444444", true)).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });
});

describe("booking from the customer's link", () => {
  it("makes a lead at the project's own price and the installer's deposit", async () => {
    tables.structure_projects = projectRow();
    const r = await startStructureBooking(TOKEN, customer);
    expect(r).toEqual({ ok: true, leadId: "11111111-1111-4111-8111-111111111111", totalPrice: 4200, depositAmount: 1050 });
    const lead = writes.find((w) => w.table === "leads" && w.op === "insert")!.row!;
    expect(lead).toMatchObject({ installer_id: "44444444-4444-4444-8444-444444444444", estimated_price: 4200, deposit_amount: 1050, deposit_paid: false, customer_email: "pat@example.com" });
    expect(String(lead.notes)).not.toContain("private");
    expect(writes.find((w) => w.table === "structure_projects")?.row).toEqual({ lead_id: "11111111-1111-4111-8111-111111111111" });
  });
  it("won't book without a price, a valid link, or once the deposit is paid", async () => {
    tables.structure_projects = projectRow({ price: null });
    expect(await startStructureBooking(TOKEN, customer)).toMatchObject({ ok: false });
    expect(await startStructureBooking("not-a-token", customer)).toMatchObject({ ok: false });
    tables.structure_projects = projectRow({ lead_id: "11111111-1111-4111-8111-111111111111", leads: { deposit_paid: true } });
    expect(await startStructureBooking(TOKEN, customer)).toMatchObject({ ok: false, error: "This project is already booked." });
    expect(writes).toHaveLength(0);
  });
  it("needs the customer's name, email and phone", async () => {
    tables.structure_projects = projectRow();
    expect(await startStructureBooking(TOKEN, { ...customer, phone: " " })).toMatchObject({ ok: false });
    expect(await startStructureBooking(TOKEN, { ...customer, email: "nope" })).toMatchObject({ ok: false });
  });
});

describe("setProjectStepDone", () => {
  const ID = "33333333-3333-4333-8333-333333333333";
  const me = { id: "44444444-4444-4444-8444-444444444444", admin: false, name: "Sam" };

  it("needs designer access", async () => {
    expect(await setProjectStepDone(ID, "skids", true)).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });

  it("marks a step of the installer's own project, keeping the first time", async () => {
    account = me;
    tables.structure_projects = projectRow({ build_done: { skids: "2026-12-01T10:00:00.000Z" } });
    const r = await setProjectStepDone(ID, "floor-frame", true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.buildDone.skids).toBe("2026-12-01T10:00:00.000Z");
    expect(typeof r.buildDone["floor-frame"]).toBe("string");
    const w = writes.find((x) => x.table === "structure_projects" && x.op === "update")!;
    expect(w.filters).toEqual(expect.arrayContaining([["id", ID], ["installer_id", me.id]]));
    expect(w.row?.build_done).toEqual(r.buildDone);
  });

  it("unmarks, and refuses a step the design doesn't have", async () => {
    account = me;
    tables.structure_projects = projectRow({ build_done: { skids: "2026-12-01T10:00:00.000Z" } });
    const r = await setProjectStepDone(ID, "skids", false);
    expect(r.ok && r.buildDone).toEqual({});
    writes = [];
    expect(await setProjectStepDone(ID, "fly-to-the-moon", true)).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });

  it("doesn't find another installer's project", async () => {
    account = me;
    tables.structure_projects = null;
    expect(await setProjectStepDone(ID, "skids", true)).toMatchObject({ ok: false });
  });
});

describe("listStructureProjects", () => {
  it("says how far each started build is, and nothing for the rest", async () => {
    account = { id: "44444444-4444-4444-8444-444444444444", admin: false, name: "Sam" };
    tables.structure_projects = [
      projectRow({ build_done: { skids: "2026-12-01T10:00:00.000Z", "floor-frame": "2026-12-02T10:00:00.000Z", gone: "2026-12-03T10:00:00.000Z" } }),
      projectRow({ id: "55555555-5555-4555-8555-555555555555" }),
    ] as unknown as Record<string, unknown>;
    const r = await listStructureProjects();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.projects[0].progress).toMatchObject({ done: 2 });
    expect(r.projects[0].progress!.total).toBeGreaterThan(5);
    expect(r.projects[1].progress).toBeNull();
  });
});

