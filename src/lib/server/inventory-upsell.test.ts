import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./campaign-fake-db";

const opened = new Set<string>();
vi.mock("@/lib/server/plan-usage", () => ({
  plansOpenedBy: async (b: { email: string }[]) => new Map(b.map((x) => [x.email, { opened: opened.has(x.email), reason: "" }])),
}));

const { INVENTORY_UPSELL_CAMPAIGN, inventoryUpsellAudience, processInventoryUpsell } = await import("./inventory-upsell");

type Rows = Record<string, unknown>[];
const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
const buy = (email: string, days: number, over: Record<string, unknown> = {}) => ({
  email,
  plan_id: "tote-organizer",
  access_token: `tok-${email}`,
  customer_name: null,
  build_config: null,
  purchased_at: ago(days),
  stripe_session_id: "cs_1",
  included_from: null,
  ...over,
});
const tables = (purchases: Rows, over: Record<string, Rows> = {}): Record<string, Rows> => ({
  public_plan_purchases: purchases,
  plan_reviews: [],
  diy_inventory_access: [],
  customer_marketing_optouts: [],
  plan_buyer_campaigns: [],
  ...over,
});
const who = async (t: Record<string, Rows>) => (await inventoryUpsellAudience(fakeDb(t))).map((b) => b.email);

beforeEach(() => {
  opened.clear();
  ["a@x.co", "b@x.co", "c@x.co"].forEach((e) => opened.add(e));
  vi.stubEnv("MARKETING_CAMPAIGNS_ON", INVENTORY_UPSELL_CAMPAIGN);
  vi.stubEnv("MARKETING_SENDER_NAME", "Alex");
});
afterEach(() => vi.unstubAllEnvs());

describe("who gets it", () => {
  it("waits three weeks, or the day after a review", async () => {
    const buys = [buy("a@x.co", 21), buy("b@x.co", 20), buy("c@x.co", 5)];
    expect(await who(tables(buys))).toEqual(["a@x.co"]);
    expect(await who(tables(buys, { plan_reviews: [{ email: "C@x.co", created_at: ago(1.1) }, { email: "b@x.co", created_at: ago(0.5) }] }))).toEqual(["a@x.co", "c@x.co"]);
  });

  it("skips owners, unopened plans, free plans, Mini-only buyers and opt-outs", async () => {
    const buys = [
      buy("a@x.co", 30),
      buy("b@x.co", 30),
      buy("c@x.co", 30, { included_from: "lead" }),
      buy("unopened@x.co", 30),
      buy("mini@x.co", 30, { plan_id: "mini-tote-rack" }),
    ];
    opened.add("mini@x.co");
    expect(await who(tables(buys, { diy_inventory_access: [{ email: "A@x.co" }], customer_marketing_optouts: [{ email: "b@x.co" }] }))).toEqual([]);
  });

  it("skips admins and paying Pro installers, who get it free, but not trials", async () => {
    const pro = { is_pro: true, is_admin: false, stripe_subscription_id: "sub_1", pro_trial_ends_at: null };
    const profiles = [{ email: "A@x.co", ...pro }, { email: "b@x.co", ...pro, pro_trial_ends_at: ago(-5) }, { email: "c@x.co", is_pro: false, is_admin: true }];
    expect(await who(tables([buy("a@x.co", 30), buy("b@x.co", 30), buy("c@x.co", 30)], { profiles }))).toEqual(["b@x.co"]);
  });

  it("leaves 30 days after the old Smart Inventory email and 7 after any offer", async () => {
    const buys = [buy("a@x.co", 60), buy("b@x.co", 60), buy("c@x.co", 60)];
    const sent = (email: string, campaign: string, days: number) => ({ email, campaign, sent_at: ago(days) });
    expect(await who(tables(buys, { plan_buyer_campaigns: [sent("a@x.co", "smart_inventory_nov2026", 29), sent("b@x.co", "smart_inventory_nov2026", 31), sent("c@x.co", "upsell_mini", 3)] }))).toEqual(["b@x.co"]);
  });
});

describe("sending", () => {
  it("only counts while switched off", async () => {
    vi.stubEnv("MARKETING_CAMPAIGNS_ON", "upsell_mini");
    const send = vi.fn(async () => ({ success: true }));
    expect(await processInventoryUpsell(fakeDb(tables([buy("a@x.co", 30)])), send, 0)).toMatchObject({ on: false, eligible: 1, sent: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("emails each person once, and retries a failed send", async () => {
    const db = fakeDb(tables([buy("a@x.co", 30)]));
    expect((await processInventoryUpsell(db, async () => ({ success: false, error: "down" }), 0)).errors).toEqual(["down"]);
    const send = vi.fn(async () => ({ success: true, messageId: "m1" }));
    expect((await processInventoryUpsell(db, send, 0)).sent).toBe(1);
    expect((await processInventoryUpsell(db, send, 0)).sent).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("claims nobody new after 20 seconds", async () => {
    const db = fakeDb(tables([buy("a@x.co", 30), buy("b@x.co", 30)]));
    const now = Date.now();
    let late = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now + late);
    const send = vi.fn(async () => ((late = 21_000), { success: true }));
    expect((await processInventoryUpsell(db, send, 0)).sent).toBe(1);
    late = 0;
    expect((await processInventoryUpsell(db, send, 0)).sent).toBe(1);
    clock.mockRestore();
  });
});
