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
    limit: () => q,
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
let site: Record<string, string> = {};
const read: string[] = [];
vi.mock("@/lib/server/gemini", () => ({
  getPage: async (u: string) => (read.push(u), site[u] ? { url: u, status: 200, html: site[u] } : null),
  gemini: async (prompt: string) => ({ text: JSON.stringify(prompt.includes('"faqs"') ? { phone: "(555) 555-0142", faqs: [{ q: "Are the totes clean?", a: "Yes, washed between every rental." }] } : { phone: "(555) 555-0142", tagline: "Skip the boxes, rent the totes." }) }),
  geminiImage: async () => "{}",
}));
const { ensurePackDetails, fillBusiness } = await import("./pack-details");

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

describe("reading a pack's website", () => {
  const home = "https://sampletote.example/";
  const words = "<p>Skip the boxes, rent the totes. Call (555) 555-0142.</p><p>Are the totes clean?</p><p>Yes, washed between every rental.</p>" + "<p>Clean totes delivered to your door.</p>".repeat(30);
  beforeEach(() => {
    read.length = 0;
    site = { [home]: words + ["pricing", "contact", "book", "faq", "about", "terms"].map((p) => `<a href="/${p}">${p}</a>`).join("") };
    for (const p of ["pricing", "contact", "book", "faq", "about", "terms"]) site[home + p] = words;
    row = { id: "p1", token: "t", business_name: "Sample", website: home, area: "Mesa, AZ", details: null, details_at: null, details_tries: 0, pack: {} };
  });
  it("reads three pages for the pack, the rest at signup, and keeps both", async () => {
    await ensurePackDetails("t");
    expect(read).toHaveLength(3);
    expect(row.details).toMatchObject({ depth: "quick", tagline: "Skip the boxes, rent the totes.", faqs: [] });
    await ensurePackDetails("t");
    expect(read).toHaveLength(3);
    await ensurePackDetails("t", "full");
    expect(read).toHaveLength(10);
    expect(row.details).toMatchObject({ depth: "full", tagline: "Skip the boxes, rent the totes.", faqs: [{ q: "Are the totes clean?" }] });
    await ensurePackDetails("t", "full");
    expect(read).toHaveLength(10);
  });
  it("keeps the quick read when the site is down at signup", async () => {
    await ensurePackDetails("t");
    const before = row.details;
    site = {};
    expect(await ensurePackDetails("t", "full")).toMatchObject({ phone: "(555) 555-0142" });
    expect(row.details).toEqual(before);
    expect(row.details_tries).toBe(2);
  });
});
