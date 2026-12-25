import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let down = "";
const from = (table: string) => {
  const tests: ((r: Row) => boolean)[] = [];
  const hits = () => (tables[table] ?? []).filter((r) => tests.every((t) => t(r)));
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    in: (k: string, vs: unknown[]) => (tests.push((r) => vs.includes(r[k])), q),
    maybeSingle: async () => ({ data: hits()[0] ?? null, error: null }),
    upsert: async (r: Row) => ((tables[table] ??= []).push(r), { error: null }),
    then: (ok: (v: unknown) => unknown) => ok(table === down ? { data: null, error: { message: "down" } } : { data: hits(), error: null }),
  };
  return q;
};
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from }) }));

const { optedOutEmails } = await import("./marketing-optouts");
const { GET, POST } = await import("@/app/api/unsubscribe-marketing/route");
const { marketingUnsubscribeUrl } = await import("@/lib/emails/marketingLayout");
const { NextRequest } = await import("next/server");

const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const req = (url: string, method = "GET") => new NextRequest(url.replace(/^(https?:\/\/[^/]+)?/, "https://x.test"), { method });
const optouts = () => (tables.customer_marketing_optouts ?? []).map((r) => r.email);

beforeEach(() => {
  down = "";
  tables = {
    customer_marketing_optouts: [],
    leads: [{ id: id(1), customer_email: "Lead@x.co" }],
    public_plan_purchases: [{ id: id(2), email: "buyer@x.co" }],
    demand_signals: [{ id: id(3), customer_email: "wait@x.co" }],
    referral_partner_emails: [{ id: id(4), recipient_email: "friend@x.co" }],
    structure_build_requests: [{ id: id(6), builder_email: "Builder@x.co" }],
    plan_buyer_campaigns: [{ id: id(5), email: "design@x.co" }],
  };
});

describe("unsubscribe links", () => {
  it.each([
    ["lead", 1, "lead@x.co"],
    ["purchase", 2, "buyer@x.co"],
    ["waitlist", 3, "wait@x.co"],
    ["partner", 4, "friend@x.co"],
    ["invite", 6, "builder@x.co"],
    [undefined, 5, "design@x.co"],
  ] as const)("%s: opening it changes nothing, the button unsubscribes", async (source, n, email) => {
    const url = marketingUnsubscribeUrl(id(n), source);
    const page = await (await GET(req(url))).text();
    expect(optouts()).toEqual([]);
    const action = page.match(/action="([^"]+)"/)![1].replace(/&amp;/g, "&");
    expect((await POST(req(action, "POST"))).status).toBe(200);
    expect(optouts()).toEqual([email]);
  });

  it("refuses an id from the wrong place", async () => {
    for (const from of ["purchase", "profiles", "constructor"]) {
      expect((await POST(req(`/api/unsubscribe-marketing?token=${id(1)}&from=${from}`, "POST"))).status).toBe(400);
    }
    expect((await POST(req(`/api/unsubscribe-marketing?token=${id(1)}`, "POST"))).status).toBe(400);
    expect(optouts()).toEqual([]);
  });
});

describe("optedOutEmails", () => {
  it("matches whatever the letter case, and never guesses when the lookup fails", async () => {
    tables.customer_marketing_optouts = [{ email: "a@x.co" }];
    const db = { from } as never;
    expect([...(await optedOutEmails(db, ["A@x.co ", "b@x.co", null]))]).toEqual(["a@x.co"]);
    down = "customer_marketing_optouts";
    await expect(optedOutEmails(db, ["b@x.co"])).rejects.toThrow("down");
  });
});
