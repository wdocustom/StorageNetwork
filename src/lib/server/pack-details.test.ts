import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DETAILS } from "@/lib/pack-details";

// One business row, updated the way the database would: only when every filter matches
let row: Record<string, unknown>;
let beforeUpdate: (() => void) | null = null;
const query = () => {
  let patch: Record<string, unknown> | null = null;
  const where: ((r: Record<string, unknown>) => boolean)[] = [];
  const run = () => {
    if (!patch) return { data: { ...row }, error: null };
    beforeUpdate?.();
    beforeUpdate = null;
    if (!where.every((f) => f(row))) return { data: [], error: null };
    row = { ...row, ...patch };
    return { data: [{ id: row.id }], error: null };
  };
  const q = {
    select: () => q,
    update: (p: Record<string, unknown>) => ((patch = p), q),
    eq: (k: string, v: unknown) => (where.push((r) => r[k] === v), q),
    is: (k: string, v: unknown) => (where.push((r) => (r[k] ?? null) === v), q),
    maybeSingle: async () => run(),
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
};
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from: query }) }));
const claimed: string[][] = [];
vi.mock("@/lib/server/tote-zip-claims", async (orig) => ({ ...(await orig<object>()), claimServiceZips: async (_: string, __: string, z: string[]) => claimed.push(z) }));
const { fillBusiness } = await import("./pack-details");

const details = { ...EMPTY_DETAILS, phone: "(555) 555-0142", zip: "85201", radiusMiles: 38, noticeDays: 3, instagram: "https://www.instagram.com/sampletoteco/" };
beforeEach(() => {
  claimed.length = 0;
  row = { id: "b1", slug: "sample", plan: "own_brand", city: "Mesa", state: "AZ", updated_at: "t1", contact_email: "me@x.example", min_notice_days: 2, home_zip: null, prefilled: null };
});

describe("filling in a business", () => {
  it("fills everything at signup and remembers what it filled", async () => {
    const filled = await fillBusiness("b1", details, { fresh: true, also: ["packages"] });
    expect(row).toMatchObject({ contact_phone: "(555) 555-0142", min_notice_days: 3, home_zip: "85201", service_radius_miles: 40, contact_email: "me@x.example" });
    expect(claimed[0][0]).toBe("85201");
    expect(row.prefilled).toEqual({ fields: filled, samplePrices: false, seen: false });
    expect(filled).toEqual(expect.arrayContaining(["packages", "contact_phone", "instagram_url", "home_zip"]));
  });
  it("leaves it all to the owner when they saved at the same moment", async () => {
    beforeUpdate = () => (row = { ...row, contact_phone: "(555) 555-0199", home_zip: "85202", updated_at: "t2" });
    expect(await fillBusiness("b1", details)).toEqual([]);
    expect(row).toMatchObject({ contact_phone: "(555) 555-0199", home_zip: "85202", prefilled: null });
    expect(claimed).toEqual([]);
  });
  it("doesn't touch a delivery area that's set, or when told not to", async () => {
    row.home_zip = "85204";
    await fillBusiness("b1", details);
    expect(row.home_zip).toBe("85204");
    row.home_zip = null;
    await fillBusiness("b1", details, { area: false });
    expect(row.home_zip).toBeNull();
  });
});
