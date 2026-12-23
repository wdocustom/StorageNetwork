import { describe, expect, it } from "vitest";
import {
  classifyPlansReferrer,
  plansPageKind,
  isDesignerView,
  PLANS_IS_DESIGNER_SINCE,
  PLANS_IS_HUB_SINCE,
  summarizeDeviceSharing,
  deviceKind,
  summarizePlansAnalytics,
  type PlansCheckoutStartRow,
  type PlansViewRow,
  excludeStaffTraffic,
  summarizeDesignerEvents,
} from "./plans-analytics";

const view = (page_path: string, visitor_id: string, created_at: string, referrer: string | null = null): PlansViewRow => ({
  page_path,
  visitor_id,
  session_id: `s-${visitor_id}`,
  referrer,
  created_at,
});

describe("plansPageKind", () => {
  it("splits the plans area into storefront, designer and buyer pages", () => {
    expect(plansPageKind("/plans")).toBe("storefront");
    expect(plansPageKind("/plans/adirondack-chair")).toBe("storefront");
    expect(plansPageKind("/plans/jig")).toBe("storefront");
    expect(plansPageKind("/plans/outdoor/adirondack-chair")).toBe("storefront");
    expect(plansPageKind("/plans/tote-racks/ladder-jig")).toBe("storefront");
    expect(plansPageKind("/plans/tote-racks/rolling-tote-rack")).toBe("storefront");
    expect(plansPageKind("/plans/checkout?design=H4x4")).toBe("designer");
    expect(plansPageKind("/plans/tote-racks?design=H4x4")).toBe("designer");
    expect(plansPageKind("/plans/build")).toBe("owner");
    expect(plansPageKind("/plans/library/")).toBe("owner");
  });
});

describe("isDesignerView", () => {
  it("counts /plans as the designer from the merge on, and /plans/checkout always", () => {
    expect(isDesignerView("/plans/checkout?design=H4x4", "2026-11-01T00:00:00Z")).toBe(true);
    expect(isDesignerView("/plans", "2026-11-30T00:00:00Z")).toBe(false);
    expect(isDesignerView("/plans", PLANS_IS_DESIGNER_SINCE)).toBe(true);
    expect(isDesignerView("/plans/?design=H4x4", "2026-12-05T00:00:00Z")).toBe(true);
    expect(isDesignerView("/plans/jig", "2026-12-05T00:00:00Z")).toBe(false);
    expect(plansPageKind("/plans", "2026-12-05T00:00:00Z")).toBe("designer");
    // Once the hub ships, /plans is a storefront again
    expect(isDesignerView("/plans", PLANS_IS_HUB_SINCE)).toBe(false);
    expect(plansPageKind("/plans", PLANS_IS_HUB_SINCE)).toBe("storefront");
  });
});

describe("classifyPlansReferrer", () => {
  it("names search engines and AI assistants", () => {
    expect(classifyPlansReferrer(null)).toBe("Direct");
    expect(classifyPlansReferrer("https://www.google.com/")).toBe("Google");
    expect(classifyPlansReferrer("https://chatgpt.com/")).toBe("ChatGPT");
    expect(classifyPlansReferrer("https://www.perplexity.ai/search")).toBe("Perplexity");
    expect(classifyPlansReferrer("https://storage-network.app/")).toBe("Storage Network (internal)");
  });
});

describe("summarizePlansAnalytics", () => {
  it("counts visitors (not views) through the funnel and prices sales at list", () => {
    const views = [
      view("/plans", "a", "2026-10-20T10:00:00Z", "https://www.google.com/"),
      view("/plans/checkout", "a", "2026-10-20T10:01:00Z"),
      ...Array.from({ length: 30 }, (_, i) => view("/plans/checkout", "a", `2026-10-20T10:${String(i + 2).padStart(2, "0")}:00Z`)),
      view("/plans", "b", "2026-10-21T09:00:00Z", "https://chatgpt.com/"),
      view("/plans/adirondack-chair", "c", "2026-10-21T11:00:00Z"),
    ];
    const purchases = [
      { plan_id: "tote-organizer", tier: "pdf", email: "a@x.com", purchased_at: "2026-10-20T10:40:00Z", upgraded_at: null },
      { plan_id: "tote-organizer", tier: "interactive", email: "d@x.com", purchased_at: "2026-10-21T12:00:00Z", upgraded_at: "2026-10-22T08:00:00Z" },
      { plan_id: "adirondack-chair", tier: null, email: "c@x.com", purchased_at: "2026-10-21T11:30:00Z", upgraded_at: null },
      { plan_id: "ladder-jig", tier: null, email: "A@x.com", purchased_at: "2026-10-21T13:00:00Z", upgraded_at: null },
    ];
    const upgrades = [purchases[1]];
    const splits = [
      { amount_cents: 500, status: "paid", reason: "referral", recipient_name: "Elite", created_at: "2026-10-20T10:41:00Z" },
      { amount_cents: 250, status: "failed", reason: "bestseller", recipient_name: "Gass", created_at: "2026-10-21T12:01:00Z" },
    ];
    const r = summarizePlansAnalytics(views, purchases, upgrades, splits, new Set(["a@x.com"]));

    expect(r.kpis).toMatchObject({ visitors: 3, storefrontVisitors: 3, designerVisitors: 1, purchases: 4, splitsPaid: 500 });
    // $19 PDF + $19 (bought as PDF, then upgraded) + $18 chair + $5 jig (tote owner) + $10 upgrade
    expect(r.kpis.revenue).toBe(1900 + 1900 + 1800 + 500 + 1000);
    expect(r.funnel.map((f) => f.count)).toEqual([3, 1, 0, 2]);
    expect(r.kpis.designerConversion).toBe(200);
    expect(r.pages.find((p) => p.page === "/plans/checkout")).toMatchObject({ visitors: 1, views: 31, kind: "designer" });
    expect(r.sources).toEqual(
      expect.arrayContaining([
        { source: "Google", visitors: 1 },
        { source: "ChatGPT", visitors: 1 },
        { source: "Direct", visitors: 1 },
      ]),
    );
    expect(r.byDay.find((d) => d.date === "2026-10-21")).toEqual({ date: "2026-10-21", visitors: 2, purchases: 3 });
    expect(r.byPlan.find((p) => p.plan === "PDF → 3D guide upgrade")).toEqual({ plan: "PDF → 3D guide upgrade", purchases: 1, revenue: 1000 });
    expect(r.recentPurchases[0].plan).toBe("Ladder jig plan");
    expect(r.recentPurchases.find((p) => p.email === "d@x.com")?.plan).toBe("Tote plan — Interactive Build Guide (upgraded)");
  });

  it("returns an empty, zeroed summary with no activity", () => {
    const r = summarizePlansAnalytics([], [], [], []);
    expect(r.kpis).toEqual({
      visitors: 0,
      storefrontVisitors: 0,
      designerVisitors: 0,
      purchases: 0,
      revenue: 0,
      designerConversion: 0,
      splitsPaid: 0,
      checkoutVisitors: 0,
      checkoutSessions: 0,
      abandonedCheckouts: 0,
      abandonedValue: 0,
      openCheckouts: 0,
    });
    expect(r.byDay).toEqual([]);
  });

  it("tracks the Stripe step: clicked buy, paid, left without paying, still open", () => {
    const now = Date.parse("2026-11-10T12:00:00Z");
    const start = (id: string, visitor: string | null, at: string, cents = 1400): PlansCheckoutStartRow => ({
      stripe_session_id: id,
      plan_id: "tote-organizer",
      tier: "pdf",
      amount_cents: cents,
      visitor_id: visitor,
      created_at: at,
    });
    const starts = [
      start("cs_paid", "v1", "2026-11-08T10:00:00Z"),
      start("cs_gone_a", "v2", "2026-11-08T11:00:00Z", 2400),
      start("cs_gone_b", "v2", "2026-11-08T11:05:00Z"), // same person, second try
      start("cs_open", null, "2026-11-10T09:00:00Z"), // < 24h — might still pay
      { ...start("cs_jig", "v4", "2026-11-08T10:00:00Z"), plan_id: "ladder-jig" }, // not the tote funnel
    ];
    const purchases = [
      { plan_id: "tote-organizer", tier: "pdf", email: "a@x.com", purchased_at: "2026-11-08T10:05:00Z", upgraded_at: null, stripe_session_id: "cs_paid" },
    ];
    const r = summarizePlansAnalytics([], purchases, [], [], new Set(), starts, now);
    expect(r.funnel.find((f) => f.step.startsWith("Clicked buy"))?.count).toBe(3); // v1, v2, anonymous
    expect(r.funnel.at(-1)?.count).toBe(1);
    expect(r.kpis.checkoutSessions).toBe(4);
    expect(r.kpis.abandonedCheckouts).toBe(2);
    expect(r.kpis.abandonedValue).toBe(2400 + 1400);
    expect(r.kpis.openCheckouts).toBe(1);
  });

  it("splits a gift order's volume price across its recipients, and counts the checkout as paid", () => {
    const now = Date.parse("2026-11-20T12:00:00Z");
    const starts: PlansCheckoutStartRow[] = [
      { stripe_session_id: "cs_gift", plan_id: "tote-organizer", tier: "interactive", amount_cents: 8500, visitor_id: "v9", created_at: "2026-11-17T10:00:00Z" },
    ];
    const purchases = Array.from({ length: 7 }, (_, i) => ({
      plan_id: "tote-organizer",
      tier: "interactive",
      email: `p${i}@x.com`,
      purchased_at: "2026-11-17T10:02:00Z",
      upgraded_at: null,
      stripe_session_id: `cs_gift__gift_${i + 1}`,
    }));
    const r = summarizePlansAnalytics([], purchases, [], [], new Set(), starts, now);
    expect(r.kpis.revenue).toBe(8500);
    const row = r.byPlan.find((p) => p.plan.endsWith("(gift)"));
    expect(row).toMatchObject({ purchases: 7, revenue: 8500 });
    expect(r.kpis.abandonedCheckouts).toBe(0);
  });
});

describe("deviceKind", () => {
  it("names OS + browser, ignoring versions", () => {
    const android = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
    expect(deviceKind(android)).toBe("android-chrome");
    expect(deviceKind(android.replace("158", "159"))).toBe("android-chrome");
    expect(deviceKind("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.0.0 Mobile Safari/537.36")).toBe("android-webview");
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1")).toBe("iphone-safari");
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23G90")).toBe("iphone-app");
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/156.0.4314.43 Version/27.0 Mobile/15E148 Safari/604.1")).toBe("iphone-edge");
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23G83 Safari/604.1 [FBAN/FBIOS;FBAV/587.0.0.31.71]")).toBe("iphone-app-facebook");
    expect(deviceKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:160.0) Gecko/20100101 Firefox/160.0")).toBe("windows-firefox");
    expect(deviceKind(null)).toBe("unknown");
  });
});

describe("recent purchases", () => {
  it("shows the design and tote brand for tote plans", () => {
    const r = summarizePlansAnalytics(
      [],
      [
        {
          plan_id: "tote-organizer",
          tier: "interactive",
          email: "a@x.com",
          purchased_at: "2026-12-01T01:16:18Z",
          upgraded_at: null,
          build_config: { units: [{ cols: 2, rows: 3, hasTop: true, sideways: true, toteType: "HDX", hasWheels: true }] },
        },
        { plan_id: "ladder-jig", tier: null, email: "b@x.com", purchased_at: "2026-11-30T01:00:00Z", upgraded_at: null },
      ],
      [],
      [],
    );
    expect(r.recentPurchases.map((p) => p.design)).toEqual(["2×3 Sideways Tote Organizer · HDX · 6 totes", null]);
  });
});

describe("summarizeDeviceSharing", () => {
  const UA = {
    android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36",
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1",
    windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36",
    mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15",
  };
  const dev = (email: string, user_agent: string, revoked = false, seen = "2026-10-01T00:00:00Z") => ({
    email,
    verified_by: "code",
    revoked_at: revoked ? "2026-10-02T00:00:00Z" : null,
    last_seen_at: seen,
    user_agent,
  });
  const code = (email: string, used = true) => ({ email, used_at: used ? "2026-10-01T00:00:00Z" : null });

  it("counts kinds of device, not rows: one phone that drops its cookie isn't a sharer", () => {
    // The reported case: 47 rows, one Android phone, no codes.
    const rows = Array.from({ length: 47 }, (_, i) => dev("jesse@x.com", UA.android, i < 44));
    expect(summarizeDeviceSharing(rows, [], 3)).toEqual([]);
  });

  it("one iPhone that kept needing codes (IP-hiding relay) isn't flagged when every code was used", () => {
    const rows = [dev("d@x.com", UA.iphone, true), ...Array.from({ length: 4 }, () => dev("d@x.com", UA.iphone))];
    expect(summarizeDeviceSharing(rows, [code("d@x.com"), code("d@x.com"), code("d@x.com"), code("d@x.com")], 3)).toEqual([]);
  });

  it("flags more kinds of device than the limit, or unused codes again and again", () => {
    const flags = summarizeDeviceSharing(
      [
        dev("a@x.com", UA.android),
        dev("a@x.com", UA.iphone),
        dev("a@x.com", UA.windows),
        dev("A@x.com", UA.mac, true, "2026-10-05T00:00:00Z"),
        dev("b@x.com", UA.iphone),
        dev("c@x.com", UA.iphone),
      ],
      [code("c@x.com", false), code("c@x.com", false), code("c@x.com", false), code("b@x.com")],
      3,
    );
    expect(flags).toEqual([
      { email: "a@x.com", devices: 4, active: 3, codes: 0, unusedCodes: 0, lastSeen: "2026-10-05T00:00:00Z" },
      { email: "c@x.com", devices: 1, active: 1, codes: 3, unusedCodes: 3, lastSeen: "2026-10-01T00:00:00Z" },
    ]);
  });

  it("is empty for normal buyers", () => {
    expect(summarizeDeviceSharing([dev("a@x.com", UA.iphone), dev("a@x.com", UA.windows)], [code("a@x.com")], 3)).toEqual([]);
  });
});

describe("excludeStaffTraffic", () => {
  it("drops dashboard users and everyone on their networks, keeps customers", () => {
    const views = [
      { visitor_id: "owner-pwa", ip: "1.1.1.1" },
      { visitor_id: "owner-android", ip: "1.1.1.1" },
      { visitor_id: "owner-android", ip: "9.9.9.9" },
      { visitor_id: "customer", ip: "2.2.2.2" },
      { visitor_id: null, ip: "1.1.1.1" },
    ];
    const r = excludeStaffTraffic(views, new Set(["owner-pwa"]), new Set(["1.1.1.1"]));
    expect([...r.excluded].sort()).toEqual(["owner-android", "owner-pwa"]);
    expect(r.views.map((v) => v.visitor_id)).toEqual(["customer", null]);
  });
});

describe("summarizeDesignerEvents", () => {
  it("counts each visitor once per event, in funnel order, ignoring unknown events", () => {
    const rows = [
      { event: "edit_size", visitor_id: "a", session_id: null },
      { event: "edit_size", visitor_id: "a", session_id: null },
      { event: "edit_size", visitor_id: "b", session_id: null },
      { event: "buy_click", visitor_id: "b", session_id: null },
      { event: "nope", visitor_id: "c", session_id: null },
    ];
    const out = summarizeDesignerEvents(rows);
    // The hub comes before the designer
    expect(out[0]).toMatchObject({ event: "hub_choice", visitors: 0 });
    expect(out.find((d) => d.event === "edit_size")?.visitors).toBe(2);
    expect(out.find((d) => d.event === "buy_click")?.visitors).toBe(1);
    expect(out.some((d) => d.event === ("nope" as never))).toBe(false);
  });
});
