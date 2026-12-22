import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { purchaseEventId } from "@/lib/meta-events";
import { _resetMetaCapiWarning, buildCapiPayload, buildUserData, normalizePii, resolveFbc, sendMetaCapiEvent, sha256Hex } from "./meta-capi";
import { checkoutMeta, planPurchaseEvent, sendPlanPurchase } from "./meta-capi-plans";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function fakeFetch() {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

beforeEach(() => {
  process.env.META_PIXEL_ID = "1234567890";
  process.env.META_CAPI_ACCESS_TOKEN = "test-token";
  delete process.env.META_TEST_EVENT_CODE;
  _resetMetaCapiWarning();
});
afterEach(() => {
  delete process.env.META_PIXEL_ID;
  delete process.env.META_CAPI_ACCESS_TOKEN;
  delete process.env.META_TEST_EVENT_CODE;
  vi.restoreAllMocks();
});

describe("normalizing and hashing (Meta customer information parameters)", () => {
  it("normalizes each field the way Meta expects", () => {
    expect(normalizePii.em("  John.Doe@Example.COM ")).toBe("john.doe@example.com");
    expect(normalizePii.em("not an email")).toBe("");
    expect(normalizePii.ph("(402) 555-0148")).toBe("14025550148");
    expect(normalizePii.ph("+44 20 7946 0958")).toBe("442079460958");
    expect(normalizePii.ph("555")).toBe("");
    expect(normalizePii.name(" Mary-Ann ")).toBe("maryann");
    expect(normalizePii.name("José")).toBe("josé");
    expect(normalizePii.ct("Council Bluffs")).toBe("councilbluffs");
    expect(normalizePii.st("Nebraska")).toBe("ne");
    expect(normalizePii.st("NE")).toBe("ne");
    expect(normalizePii.zp("68154-1234", "US")).toBe("68154");
    expect(normalizePii.zp("SW1A 1AA", "GB")).toBe("sw1a1aa");
    expect(normalizePii.country("US")).toBe("us");
  });

  it("hashes with lowercase hex SHA-256, and sends browser ids, IP and user agent unhashed", async () => {
    expect(await sha256Hex("john.doe@example.com")).toBe("836f82db99121b3481011f16b49dfa5fbc714a0d1b1b9f784a1ebbbf5b39577f");
    const u = await buildUserData({
      fbp: "fb.1.1766400000000.1234567890",
      fbc: "fb.1.1766400000000.IwAR0abc",
      clientIp: "203.0.113.9",
      userAgent: "UA",
      pii: { email: " John.Doe@Example.com", phone: "402-555-0148", firstName: "John", lastName: "Doe", zip: "68154", country: "US", state: "Nebraska", city: "Omaha", externalId: "vid_abc" },
    });
    expect(u).toEqual({
      em: [sha("john.doe@example.com")],
      ph: [sha("14025550148")],
      fn: [sha("john")],
      ln: [sha("doe")],
      ct: [sha("omaha")],
      st: [sha("ne")],
      zp: [sha("68154")],
      country: [sha("us")],
      external_id: [sha("vid_abc")],
      fbp: "fb.1.1766400000000.1234567890",
      fbc: "fb.1.1766400000000.IwAR0abc",
      client_ip_address: "203.0.113.9",
      client_user_agent: "UA",
    });
    // No plain PII anywhere
    expect(JSON.stringify(u)).not.toMatch(/john|example|68154|vid_abc/i);
  });

  it("builds _fbc from ?fbclid= when the cookie is missing", () => {
    expect(resolveFbc(null, "https://storage-network.app/plans?fbclid=IwAR0abcdefghij", 1766400000123)).toBe("fb.1.1766400000123.IwAR0abcdefghij");
    expect(resolveFbc("fb.1.1766400000000.KEEP", "https://x.test/?fbclid=IwAR0abcdefghij")).toBe("fb.1.1766400000000.KEEP");
    expect(resolveFbc(null, "https://x.test/plans")).toBeNull();
  });
});

describe("the same event_id from browser and server", () => {
  it("InitiateCheckout: the server event uses the id the browser fires its pixel with", () => {
    const m = checkoutMeta({ eventId: "ic_browser_123456", fbp: null, fbc: null, url: "https://storage-network.app/plans/tote-racks" }, "vid", new Headers(), 1600);
    expect(m.eventId).toBe("ic_browser_123456");
    expect(m.event.eventId).toBe("ic_browser_123456");
    expect(m.event.customData).toMatchObject({ currency: "USD", value: 16 });
  });

  it("Purchase: the webhook's id is purchase_<session id>, the one the thank-you page fires", async () => {
    const session = {
      id: "cs_test_abc",
      payment_status: "paid",
      amount_total: 1600,
      currency: "usd",
      customer_details: { email: "Buyer@Example.com", name: "Pat Q Buyer", phone: null, address: { postal_code: "68154", country: "US", city: "Omaha", state: "NE" } },
      metadata: { type: "diy_plan", plan_id: "tote-rack", meta_fbp: "fb.1.1766400000000.1234567890", meta_ip: "203.0.113.9", meta_ua: "UA", meta_vid: "vid_abc" },
    } as unknown as Stripe.Checkout.Session;
    const e = planPurchaseEvent(session);
    expect(e.eventId).toBe(purchaseEventId("cs_test_abc"));
    expect(e.eventId).toBe("purchase_cs_test_abc");
    expect(e.customData).toMatchObject({ currency: "USD", value: 16, content_ids: ["tote-rack"] });
    expect(e.pii).toMatchObject({ firstName: "Pat", lastName: "Buyer", zip: "68154", externalId: "vid_abc" });

    const f = fakeFetch();
    expect(await sendPlanPurchase(session, f.impl)).toEqual({ sent: true });
    const sent = (f.calls[0].body.data as Record<string, unknown>[])[0];
    expect(sent).toMatchObject({ event_name: "Purchase", event_id: "purchase_cs_test_abc", action_source: "website" });
    expect(f.calls[0].url).toBe("https://graph.facebook.com/v21.0/1234567890/events?access_token=test-token");
    // A Stripe retry sends the same id again: Meta keeps one
    await sendPlanPurchase(session, f.impl);
    expect((f.calls[1].body.data as Record<string, unknown>[])[0].event_id).toBe("purchase_cs_test_abc");
  });

  it("an unpaid session sends nothing", async () => {
    const f = fakeFetch();
    const r = await sendPlanPurchase({ id: "cs_x", payment_status: "unpaid", metadata: {} } as unknown as Stripe.Checkout.Session, f.impl);
    expect(r).toEqual({ sent: false, reason: "not_paid" });
    expect(f.calls).toHaveLength(0);
  });
});

describe("fail-open", () => {
  const event = { eventName: "AddToCart" as const, eventId: "atc_123456789", customData: { currency: "USD", value: 19 } };

  it("without META_CAPI_ACCESS_TOKEN it calls nothing and resolves", async () => {
    delete process.env.META_CAPI_ACCESS_TOKEN;
    const f = fakeFetch();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendMetaCapiEvent(event, f.impl)).toEqual({ sent: false, reason: "not_configured" });
    expect(f.calls).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("Meta errors and network failures are logged, never thrown", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = (async () => new Response('{"error":"bad"}', { status: 400 })) as unknown as typeof fetch;
    expect(await sendMetaCapiEvent(event, bad)).toEqual({ sent: false, reason: "error" });
    const down = (async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;
    expect(await sendMetaCapiEvent(event, down)).toEqual({ sent: false, reason: "error" });
    expect(err).toHaveBeenCalledTimes(2);
    expect(JSON.parse(err.mock.calls[0][0] as string)).toMatchObject({ tag: "MetaCAPI", event: "AddToCart", status: 400 });
  });

  it("META_TEST_EVENT_CODE sends everything to Test Events", async () => {
    process.env.META_TEST_EVENT_CODE = "TEST12345";
    expect(await buildCapiPayload(event, "TEST12345")).toMatchObject({ test_event_code: "TEST12345" });
    const f = fakeFetch();
    await sendMetaCapiEvent(event, f.impl);
    expect(f.calls[0].body.test_event_code).toBe("TEST12345");
  });
});

describe("the mini tote rack", () => {
  it("InitiateCheckout and Purchase name the mini and use its price", () => {
    const ic = checkoutMeta({ eventId: "ic_mini_1234567" }, null, new Headers(), 900, Date.now(), true);
    expect(ic.event.customData).toMatchObject({ content_name: "Mini tote rack plans", value: 9 });
    const p = planPurchaseEvent({ id: "cs_mini", amount_total: 1200, currency: "usd", metadata: { type: "mini_plan", plan_id: "tote-rack-mini" } } as unknown as Stripe.Checkout.Session);
    expect(p.eventId).toBe("purchase_cs_mini");
    expect(p.customData).toMatchObject({ content_name: "Mini tote rack plans", value: 12, content_ids: ["tote-rack-mini"] });
  });
});

describe("bundle", () => {
  it("the Purchase lists both products and the order total", () => {
    const p = planPurchaseEvent({ id: "cs_bundle", amount_total: 2800, currency: "usd", metadata: { type: "diy_plan", plan_id: "tote-organizer", bundle_mini: "1" } } as unknown as Stripe.Checkout.Session);
    expect(p.customData).toMatchObject({ value: 28, content_ids: ["tote-organizer", "mini-tote-rack"] });
  });
});
