import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

// One offer per checkout, priced on the server: a retention offer (save3, or
// save5 on an old link) OR the FRIDAY code, which is once per email and locks
// that email at Stripe.

const { sessions, fridayUsers, hdr } = vi.hoisted(() => ({
  sessions: [] as Stripe.Checkout.SessionCreateParams[],
  fridayUsers: new Set<string>(),
  hdr: { fail: false },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => {
    if (hdr.fail) throw new Error("no request");
    return new Headers({ "user-agent": "Mozilla/5.0 (iPhone) FBAN/FBIOS", "cf-connecting-ip": "203.0.113.9" });
  },
}));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/app/actions/promoter-program", () => ({ resolvePromoterAttributionForCheckout: async () => null }));
vi.mock("@/config/site", () => ({ siteConfig: { baseUrl: "https://x.test" } }));
vi.mock("stripe", () => ({ default: class {} }));
vi.mock("@/lib/stripe/embedded-checkout", () => ({
  FINAL_SALE_TEXT: { submit: { message: "All sales are final." } },
  createEmbeddedCheckoutSession: async (_s: unknown, params: Stripe.Checkout.SessionCreateParams) => {
    sessions.push(params);
    return { id: `cs_${sessions.length}`, client_secret: "secret" };
  },
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const api = {
        select: () => api,
        eq: (k: string, v: unknown) => ((filters[k] = v), api),
        limit: async () => ({
          data:
            table === "public_plan_purchases" && filters.offer_code === "friday" && fridayUsers.has(filters.email as string)
              ? [{ access_token: "x" }]
              : [],
          error: null,
        }),
        maybeSingle: async () => ({ data: null, error: null }),
        insert: async () => ({ error: null }),
      };
      return api;
    },
  }),
}));

import { TOTE_PLAN_FRIDAY } from "@/lib/tote-plans";
import { checkPlanPromo, createDIYPlanCheckout, getMiniPlanPrice } from "./diy-plan-checkout";

const design = { units: [{ cols: 4, rows: 4, toteType: "HDX", hasWheels: true, hasTop: true }] };
const charged = () => sessions.at(-1)!.line_items![0].price_data!.unit_amount;

beforeEach(() => {
  sessions.length = 0;
  fridayUsers.clear();
  // Outside the flash sale unless a test says otherwise
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const TOTE_PLAN_FRIDAY_SWITCH = TOTE_PLAN_FRIDAY as { active: boolean };

describe("retention offer", () => {
  it("is $3 off now, $5 off on old links, $19 otherwise", async () => {
    await createDIYPlanCheckout(design, "t", null, null, "save3");
    expect(charged()).toBe(1600);
    expect(sessions.at(-1)!.metadata).toMatchObject({ offer: "save3" });
    await createDIYPlanCheckout(design, "t", null, null, "save5");
    expect(charged()).toBe(1400);
    await createDIYPlanCheckout(design, "t", null, null, "save3inv");
    expect(charged()).toBe(1600);
    expect(sessions.at(-1)!.metadata).toMatchObject({ offer: "save3inv" });
    await createDIYPlanCheckout(design, "t", null, null, "bogus");
    expect(charged()).toBe(1900);
    expect(sessions.at(-1)!.metadata?.offer).toBeUndefined();
  });
});

describe("Stripe payment description", () => {
  it("names the design and tote brand", async () => {
    await createDIYPlanCheckout({ units: [{ cols: 2, rows: 3, toteType: "HDX", hasWheels: true, hasTop: true, sideways: true }] }, "t");
    expect(sessions.at(-1)!.payment_intent_data?.description).toBe("All-Access Build Plans: 2×3 Sideways Tote Organizer · HDX · 6 totes");
    await createDIYPlanCheckout({ units: [{ cols: 3, rows: 3, toteType: "MINI", hasWheels: false, hasTop: true }] }, "t");
    expect(sessions.at(-1)!.payment_intent_data?.description).toBe("Mini Tote Rack Plans: 3×3 Mini Tote Rack · HDX 6.5 qt · 9 totes");
  });
});

describe("FRIDAY, ended", () => {
  it("is turned down, and never quietly charges the regular price", async () => {
    expect(await checkPlanPromo("friday", "jo@example.com")).toMatchObject({ ok: false, field: "code" });
    const res = await createDIYPlanCheckout(design, "t", null, null, "friday", "jo@example.com");
    expect(res).toMatchObject({ success: false, error: expect.stringContaining("has ended") });
    expect(sessions).toHaveLength(0);
  });
});

describe("FRIDAY, if it's turned back on", () => {
  beforeEach(() => {
    TOTE_PLAN_FRIDAY_SWITCH.active = true;
  });
  afterEach(() => {
    TOTE_PLAN_FRIDAY_SWITCH.active = false;
  });

  it("checks the code (any case) and the email", async () => {
    expect(await checkPlanPromo(" Friday ", "Jo@Example.com")).toMatchObject({ ok: true, code: "friday", price: 1400, email: "jo@example.com" });
    expect(await checkPlanPromo("SATURDAY", "jo@example.com")).toMatchObject({ ok: false, field: "code" });
    expect(await checkPlanPromo("friday", "not-an-email")).toMatchObject({ ok: false, field: "email" });
    expect(await checkPlanPromo("", "jo@example.com")).toMatchObject({ ok: false, field: "code" });
  });

  it("takes $5 off and locks the email it was checked for", async () => {
    const res = await createDIYPlanCheckout(design, "t", null, null, "FRIDAY", "Jo@Example.com");
    expect(res.success).toBe(true);
    expect(charged()).toBe(1400);
    const params = sessions.at(-1)!;
    expect(params.customer_email).toBe("jo@example.com");
    expect(params.metadata).toMatchObject({ offer: "friday" });
    expect(JSON.stringify(params.custom_text)).toContain("FRIDAY applied");
  });

  it("is once per email", async () => {
    fridayUsers.add("jo@example.com");
    expect(await checkPlanPromo("friday", "jo@example.com")).toMatchObject({ ok: false, field: "code" });
    const res = await createDIYPlanCheckout(design, "t", null, null, "friday", "JO@example.com");
    expect(res).toMatchObject({ success: false });
    expect(sessions).toHaveLength(0);
    // Someone else can still use it.
    expect((await createDIYPlanCheckout(design, "t", null, null, "friday", "sam@example.com")).success).toBe(true);
  });

  it("needs the email: no email, no discount and no checkout", async () => {
    const res = await createDIYPlanCheckout(design, "t", null, null, "friday");
    expect(res).toMatchObject({ success: false });
    expect(sessions).toHaveLength(0);
  });

  it("is never combined with the retention offer (one offer per checkout)", async () => {
    await createDIYPlanCheckout(design, "t", null, null, "friday", "jo@example.com");
    expect(charged()).toBe(1400); // $19 - $5, not $19 - $5 - $3
    expect(sessions.at(-1)!.metadata?.offer).toBe("friday");
    expect(sessions.at(-1)!.allow_promotion_codes).toBeUndefined();
    expect(sessions.at(-1)!.discounts).toBeUndefined();
  });
});

describe("Cyber Monday flash sale", () => {
  const mini = { units: [{ cols: 3, rows: 3, toteType: "MINI", hasWheels: false, hasTop: true }] };
  const during = () => vi.setSystemTime(new Date("2026-12-01T20:00:00Z"));

  it("charges $9 for All-Access and Mini while it runs", async () => {
    during();
    await createDIYPlanCheckout(design, "t");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata).toMatchObject({ offer: "cyber", flash_sale: "cyber", product: "all_access" });
    expect(JSON.stringify(sessions.at(-1)!.custom_text)).toContain("Cyber Monday Sale: $9 instead of $19");

    await createDIYPlanCheckout(mini, "t");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata).toMatchObject({ offer: "cyber", product: "mini" });
    expect(await getMiniPlanPrice(null)).toMatchObject({ price: 900, regularPrice: 1200 });
  });

  it("beats every other offer, and a used FRIDAY code doesn't block it", async () => {
    during();
    fridayUsers.add("jo@example.com");
    await createDIYPlanCheckout(design, "t", null, null, "friday", "jo@example.com");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata?.offer).toBe("cyber");
    expect(sessions.at(-1)!.customer_email).toBeUndefined();
    await createDIYPlanCheckout(design, "t", null, null, "save3");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata?.offer).toBe("cyber");
  });

  it("keeps a come-back or last-chance link's free extras at the sale price", async () => {
    during();
    await createDIYPlanCheckout(design, "t", null, null, "save5jig");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata?.offer).toBe("save5jig");
    expect(sessions.at(-1)!.metadata?.flash_sale).toBe("cyber");
    await createDIYPlanCheckout(design, "t", null, null, "save3inv");
    expect(charged()).toBe(900);
    expect(sessions.at(-1)!.metadata?.offer).toBe("save3inv");
  });

  it("is over at Tue 11:59 pm Central, and hadn't started before Monday", async () => {
    vi.setSystemTime(new Date("2026-12-02T05:59:59Z"));
    await createDIYPlanCheckout(design, "t");
    expect(charged()).toBe(900);
    vi.setSystemTime(new Date("2026-12-02T06:00:00Z"));
    await createDIYPlanCheckout(design, "t");
    expect(charged()).toBe(1900);
    expect(sessions.at(-1)!.metadata?.flash_sale).toBeUndefined();
    await createDIYPlanCheckout(mini, "t");
    expect(charged()).toBe(1200);
    vi.setSystemTime(new Date("2026-11-30T05:59:59Z"));
    await createDIYPlanCheckout(design, "t");
    expect(charged()).toBe(1900);
  });
});

describe("Meta Conversions API match data", () => {
  const ctx = {
    eventId: "ic_1234567890abcdef",
    fbp: "fb.1.1766400000000.1234567890",
    fbc: null,
    url: `https://storage-network.app/plans/tote-racks?fbclid=IwAR0abcdefghij&utm_campaign=${"x".repeat(600)}`,
  };
  afterEach(() => {
    hdr.fail = false;
    delete process.env.META_CAPI_ACCESS_TOKEN;
  });

  it("uses the browser's InitiateCheckout id and stores match data on the session (each value ≤ 500 chars)", async () => {
    const r = await createDIYPlanCheckout(design, "t", null, "vid_abc", undefined, undefined, undefined, undefined, ctx);
    expect(r).toMatchObject({ success: true, metaEventId: ctx.eventId });
    const m = sessions.at(-1)!.metadata as Record<string, string>;
    expect(m).toMatchObject({ meta_fbp: ctx.fbp, meta_ip: "203.0.113.9", meta_ua: "Mozilla/5.0 (iPhone) FBAN/FBIOS", meta_vid: "vid_abc" });
    expect(m.meta_fbc).toMatch(/^fb\.1\.\d+\.IwAR0abcdefghij$/);
    expect(m.meta_url.length).toBe(500);
    for (const v of Object.values(m)) expect(String(v).length).toBeLessThanOrEqual(500);
  });

  it("checkout still opens when Meta isn't configured or the request has no headers", async () => {
    delete process.env.META_CAPI_ACCESS_TOKEN;
    expect(await createDIYPlanCheckout(design, "t", null, null, undefined, undefined, undefined, undefined, ctx)).toMatchObject({ success: true });
    hdr.fail = true;
    const r = await createDIYPlanCheckout(design, "t", null, null, undefined, undefined, undefined, undefined, ctx);
    expect(r).toMatchObject({ success: true, clientSecret: "secret" });
    expect(Object.keys(sessions.at(-1)!.metadata ?? {}).some((k) => k.startsWith("meta_"))).toBe(false);
  });
});

describe("Meta match data on mini checkouts", () => {
  it("the mini checkout saves the same match data and returns the browser's id", async () => {
    const mini = { units: [{ cols: 3, rows: 3, toteType: "MINI", hasWheels: false, hasTop: true }] };
    const r = await createDIYPlanCheckout(mini, "t", null, "vid_mini", undefined, undefined, undefined, undefined, { eventId: "ic_mini_1234567", fbp: null, fbc: null, url: "https://storage-network.app/plans/tote-racks" });
    expect(r).toMatchObject({ success: true });
    expect(sessions.at(-1)!.metadata).toMatchObject({ type: "mini_plan", meta_vid: "vid_mini" });
    expect(r.metaEventId).toBe("ic_mini_1234567");
  });
});

describe("bundle: add the Mini Tote Rack Plans for $3 off", () => {
  it("adds the mini at $9 as a second line, on top of the 27-gallon price, and marks the session", async () => {
    await createDIYPlanCheckout(design, "t", null, null, undefined, undefined, undefined, undefined, undefined, true);
    const items = sessions.at(-1)!.line_items!;
    expect(items.map((i) => i.price_data!.unit_amount)).toEqual([1900, 900]);
    expect(items[1].price_data!.product_data!.name).toContain("Mini Tote Rack Plans");
    expect(sessions.at(-1)!.metadata).toMatchObject({ type: "diy_plan", bundle_mini: "1" });
  });

  it("stacks with the 27-gallon offer ($16 + $9)", async () => {
    await createDIYPlanCheckout(design, "t", null, null, "save3", undefined, undefined, undefined, undefined, true);
    expect(sessions.at(-1)!.line_items!.map((i) => i.price_data!.unit_amount)).toEqual([1600, 900]);
  });

  it("only when asked, and never on a mini design", async () => {
    await createDIYPlanCheckout(design, "t", null, null, undefined, undefined, undefined, undefined, undefined, "yes");
    expect(sessions.at(-1)!.line_items).toHaveLength(1);
    expect(sessions.at(-1)!.metadata?.bundle_mini).toBeUndefined();
    const mini = { units: [{ cols: 3, rows: 3, toteType: "MINI", hasWheels: false, hasTop: true }] };
    await createDIYPlanCheckout(mini, "t", null, null, undefined, undefined, undefined, undefined, undefined, true);
    expect(sessions.at(-1)!.line_items).toHaveLength(1);
    expect(sessions.at(-1)!.metadata).toMatchObject({ type: "mini_plan" });
  });
});
