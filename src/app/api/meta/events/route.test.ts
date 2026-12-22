import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/server/meta-capi", async (orig) => ({
  ...(await orig<typeof import("@/lib/server/meta-capi")>()),
  sendMetaCapiEvent: async (e: Record<string, unknown>) => (sent.push(e), { sent: true }),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

const post = (body: unknown, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)") =>
  POST(new NextRequest("https://storage-network.app/api/meta/events", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": ua, "cf-connecting-ip": "203.0.113.9" } }));

beforeEach(() => void (sent.length = 0));

describe("POST /api/meta/events", () => {
  it("sends AddToCart to Meta with the browser's event id, IP, user agent and hashed-later visitor id", async () => {
    const res = await post({ event: "AddToCart", eventId: "atc_abcdef123456", fbp: "fb.1.1766400000000.1234567890", fbc: null, url: "https://storage-network.app/plans/tote-racks?fbclid=IwAR0abcdefghij", visitorId: "vid_abc" });
    expect(res.status).toBe(200);
    expect(sent[0]).toMatchObject({ eventName: "AddToCart", eventId: "atc_abcdef123456", clientIp: "203.0.113.9", pii: { externalId: "vid_abc" }, customData: { currency: "USD", value: 19, content_type: "product" } });
    expect(sent[0].fbc).toMatch(/^fb\.1\.\d+\.IwAR0abcdefghij$/);
  });

  it("refuses other events, bad ids, pages outside /plans, and drops bots", async () => {
    expect((await post({ event: "Purchase", eventId: "purchase_cs_1234" })).status).toBe(400);
    expect((await post({ event: "AddToCart", eventId: "bad id" })).status).toBe(400);
    expect((await post({ event: "AddToCart", eventId: "atc_abcdef123456", url: "https://storage-network.app/rentals" })).status).toBe(400);
    expect((await post({ event: "AddToCart", eventId: "atc_abcdef123456" }, "Googlebot/2.1")).status).toBe(200);
    expect(sent).toHaveLength(0);
  });
});
