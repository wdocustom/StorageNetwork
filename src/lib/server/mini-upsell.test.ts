import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const opened = new Set<string>();
vi.mock("@/lib/server/plan-usage", () => ({
  plansOpenedBy: async (b: { email: string }[]) => new Map(b.map((x) => [x.email, { opened: opened.has(x.email), reason: "" }])),
}));

const { MINI_UPSELL_CAMPAIGN, MINI_UPSELL_QUOTE, pickMiniUpsellBuyers, processMiniUpsell } = await import("./mini-upsell");
type Purchase = Parameters<typeof pickMiniUpsellBuyers>[0][number];

const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * 86400_000).toISOString();
const buy = (email: string, days: number, over: Partial<Purchase> = {}): Purchase => ({
  email,
  plan_id: "tote-organizer",
  access_token: `tok-${email}-${days}`,
  customer_name: null,
  build_config: null,
  purchased_at: ago(days),
  stripe_session_id: "cs_1",
  included_from: null,
  ...over,
});
const emails = (p: Purchase[], skip: string[] = []) => pickMiniUpsellBuyers(p, new Set(skip), NOW).map((b) => b.email);

describe("who gets it", () => {
  it("waits until day 10", () => {
    expect(emails([buy("new@x.co", 9), buy("ready@x.co", 10)])).toEqual(["ready@x.co"]);
  });
  it("leaves out Mini owners, included plans and anyone skipped, whatever the letter case", () => {
    expect(
      emails(
        [
          buy("Mini@x.co", 20),
          buy("mini@x.co", 5, { plan_id: "mini-tote-rack", included_from: "lead" }),
          buy("free@x.co", 20, { included_from: "lead" }),
          buy("free2@x.co", 20, { stripe_session_id: "included_1" }),
          buy("Out@x.co", 20),
        ],
        ["out@x.co"],
      ),
    ).toEqual([]);
  });
  it("one per person, timed from the first purchase, using the newest link", () => {
    const got = pickMiniUpsellBuyers([buy("a@x.co", 2), buy("A@x.co", 30)], new Set(), NOW);
    expect(got).toHaveLength(1);
    expect(got[0].accessToken).toBe("tok-a@x.co-2");
  });
});

/** Just enough of Supabase: tables of rows, filters, and unique (email, campaign). */
function fakeDb(tables: Record<string, Record<string, unknown>[]>, failing?: string): SupabaseClient {
  let n = 0;
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const tests: ((r: Record<string, unknown>) => boolean)[] = [];
    let act: "select" | "delete" | "update" = "select";
    let patch: Record<string, unknown> = {};
    let inserted: Record<string, unknown> | null = null;
    let error: { message: string } | null = table === failing ? { message: "down" } : null;
    const run = () => {
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (act === "delete") tables[table] = rows.filter((r) => !hit.includes(r));
      if (act === "update") hit.forEach((r) => Object.assign(r, patch));
      return hit;
    };
    const q = {
      select: () => q,
      order: () => q,
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.slice(0, -1))), q),
      range: async () => ({ data: error ? null : run(), error }),
      insert: (r: Record<string, unknown>) => {
        if (rows.some((x) => x.email === r.email && x.campaign === r.campaign)) error = { message: "duplicate" };
        else rows.push((inserted = { id: `send-${++n}`, sent_at: new Date().toISOString(), ...r }));
        return q;
      },
      update: (p: Record<string, unknown>) => ((act = "update"), (patch = p), q),
      delete: () => ((act = "delete"), q),
      single: async () => ({ data: inserted, error }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: run(), error }).then(ok),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

const REVIEW = { id: "1b16983a-0ad0-460a-b55b-7d456d4761f9", email: "Author@x.co", status: "published", comment: `Happy. ${MINI_UPSELL_QUOTE}` };

describe("sending", () => {
  beforeEach(() => {
    opened.clear();
    ["a@x.co", "author@x.co"].forEach((e) => opened.add(e));
    vi.stubEnv("MARKETING_CAMPAIGNS_ON", `other, ${MINI_UPSELL_CAMPAIGN}`);
    vi.stubEnv("MARKETING_SENDER_NAME", "Alex");
  });
  afterEach(() => vi.unstubAllEnvs());

  const setup = () => ({
    public_plan_purchases: [buy("a@x.co", 20), buy("author@x.co", 20), buy("unopened@x.co", 20)] as unknown as Record<string, unknown>[],
    plan_reviews: [{ ...REVIEW }] as Record<string, unknown>[],
    customer_marketing_optouts: [] as Record<string, unknown>[],
    plan_buyer_campaigns: [] as Record<string, unknown>[],
  });
  const ok = () => vi.fn(async () => ({ success: true, messageId: "m1" }));

  it("only counts while switched off", async () => {
    vi.stubEnv("MARKETING_CAMPAIGNS_ON", "");
    const t = setup();
    const send = ok();
    expect(await processMiniUpsell(fakeDb(t), send, 0)).toMatchObject({ on: false, eligible: 2, sent: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(t.plan_buyer_campaigns).toEqual([]);
  });

  it("sends nothing without a name to sign with", async () => {
    vi.stubEnv("MARKETING_SENDER_NAME", "");
    const send = ok();
    await expect(processMiniUpsell(fakeDb(setup()), send, 0)).rejects.toThrow("MARKETING_SENDER_NAME");
    expect(send).not.toHaveBeenCalled();
  });

  it("emails people who opened their plans, once, without quoting the author to themselves", async () => {
    const db = fakeDb(setup());
    const send = ok();
    expect((await processMiniUpsell(db, send, 0)).sent).toBe(2);
    const by = Object.fromEntries((send.mock.calls as unknown as [string, { quote: string | null; sendId: string }][]).map(([to, d]) => [to, d]));
    expect(by["a@x.co"].quote).toBe(MINI_UPSELL_QUOTE);
    expect(by["author@x.co"].quote).toBeNull();
    expect(by["a@x.co"].sendId).toMatch(/^send-/);
    expect((await processMiniUpsell(db, send, 0)).sent).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("drops the quote if its review is no longer published", async () => {
    const t = setup();
    t.plan_reviews[0].status = "hidden";
    const send = ok();
    await processMiniUpsell(fakeDb(t), send, 0);
    for (const [, d] of send.mock.calls as unknown as [string, { quote: string | null }][]) expect(d.quote).toBeNull();
  });

  it("skips opt-outs and anyone with another offer this week; service emails don't count", async () => {
    const t = setup();
    t.customer_marketing_optouts = [{ email: "a@x.co" }];
    t.plan_buyer_campaigns = [{ email: "author@x.co", campaign: "upsell_other", sent_at: ago(3) }];
    expect((await processMiniUpsell(fakeDb(t), ok(), 0)).eligible).toBe(0);
    t.customer_marketing_optouts = [];
    t.plan_buyer_campaigns = [
      { email: "author@x.co", campaign: "upsell_other", sent_at: ago(8) },
      { email: "a@x.co", campaign: "smart_inventory_nov2026", sent_at: ago(1) },
    ];
    expect((await processMiniUpsell(fakeDb(t), ok(), 0)).eligible).toBe(2);
  });

  it("frees a failed send to try again, and sends nothing when a lookup fails", async () => {
    const t = setup();
    const db = fakeDb(t);
    const bad = vi.fn(async () => ({ success: false, error: "down" }));
    expect((await processMiniUpsell(db, bad, 0)).errors).toHaveLength(2);
    expect((await processMiniUpsell(db, ok(), 0)).sent).toBe(2);
    const send = ok();
    await expect(processMiniUpsell(fakeDb(setup(), "customer_marketing_optouts"), send, 0)).rejects.toThrow("down");
    expect(send).not.toHaveBeenCalled();
  });
});
