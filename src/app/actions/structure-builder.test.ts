import { beforeEach, describe, expect, it, vi } from "vitest";

// Records profile writes; answers reads from `profile`
const writes: { op: string; row: Record<string, unknown> }[] = [];
let profile: Record<string, unknown> | null = null;
let clusterOk = true;
const created: string[] = [];

const table = () => {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.eq = () => chain;
  chain.maybeSingle = async () => ({ data: profile });
  chain.upsert = async (row: Record<string, unknown>) => (writes.push({ op: "upsert", row }), { error: null });
  chain.update = (row: Record<string, unknown>) => (writes.push({ op: "update", row }), { eq: async () => ({ error: null }) });
  return chain;
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: table,
    auth: { admin: { createUser: async ({ email }: { email: string }) => (created.push(email), { data: { user: { id: "u1" } }, error: null }), deleteUser: async () => ({}) } },
  }),
}));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => ({ id: "u1", email: "dana@example.com" }) }));
vi.mock("@/lib/email", () => ({ sendInstallerOnboardingEmail: async () => ({ success: true }) }));
vi.mock("@/app/actions/territory", () => ({ assignTerritoryCluster: async () => (clusterOk ? { success: true } : { success: false, error: "No territory" }) }));

const { onboardStructureBuilder, joinToteRackNetwork } = await import("./structure-builder");

beforeEach(() => {
  writes.length = 0;
  created.length = 0;
  profile = null;
  clusterOk = true;
});

describe("signing up as a shed and coop builder", () => {
  it("makes a builder account outside the tote rack network", async () => {
    const res = await onboardStructureBuilder({ name: "Dana Hill", businessName: "Coops by Dana", email: "Dana@Example.com", password: "secret1", zipCode: "68102" });
    expect(res).toEqual({ ok: true });
    expect(created).toEqual(["dana@example.com"]);
    const row = writes[0].row;
    expect(row).toMatchObject({ structure_only: true, structure_zip: "68102", business_name: "Coops by Dana", first_name: "Dana", last_name: "Hill" });
    expect(row.service_zip).toBeUndefined();
    expect(row.service_zips).toBeUndefined();
    expect((row.structure_zips as string[]).includes("68102")).toBe(true);
  });

  it("refuses a short password or an unknown ZIP before making anything", async () => {
    expect((await onboardStructureBuilder({ name: "D", businessName: "", email: "d@example.com", password: "123", zipCode: "68102" })).ok).toBe(false);
    expect((await onboardStructureBuilder({ name: "D", businessName: "", email: "d@example.com", password: "secret1", zipCode: "00000" })).ok).toBe(false);
    expect(created).toEqual([]);
  });
});

describe("opting into tote racks", () => {
  it("turns the builder into an installer with their home ZIP", async () => {
    profile = { slug: null, service_zip: null, structure_only: true, structure_zip: "68102", business_name: "Coops by Dana", email: "dana@example.com" };
    expect(await joinToteRackNetwork()).toEqual({ ok: true, redirectUrl: "/dashboard?racks=1" });
    expect(writes[0].row).toMatchObject({ service_zip: "68102", service_zips: ["68102"], structure_only: false });
  });

  it("puts them back to builder only if the territory can't be set up", async () => {
    profile = { slug: null, service_zip: null, structure_only: true, structure_zip: "68102" };
    clusterOk = false;
    const res = await joinToteRackNetwork();
    expect(res.ok).toBe(false);
    expect(writes.at(-1)?.row).toMatchObject({ service_zip: null, structure_only: true });
  });
});
