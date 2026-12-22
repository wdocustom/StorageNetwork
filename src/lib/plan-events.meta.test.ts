import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The browser half of deduplication: the pixel's eventID and the id sent to
// the server are the same string.

const g = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_META_PIXEL_ID = "1234567890";
  const pixel: { event: string; params: unknown; opts: unknown }[] = [];
  const posts: { url: string; body: Record<string, unknown> }[] = [];
  const store = new Map<string, string>();
  const w = {
    fbq: (_cmd: string, event: string, params?: unknown, opts?: unknown) => pixel.push({ event, params, opts }),
    location: { search: "?fbclid=IwAR0abcdefghij", href: "https://storage-network.app/plans/tote-racks?design=x" },
  };
  Object.assign(globalThis, {
    window: w,
    location: w.location,
    document: { cookie: "_fbp=fb.1.1766400000000.1234567890" },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    sessionStorage: { getItem: () => null },
  });
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Mozilla/5.0", webdriver: false }, configurable: true });
  return { pixel, posts, store };
});

beforeAll(() => {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    g.posts.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response("{}");
  }) as unknown as typeof fetch;
});

import { trackPlanEvent } from "./plan-events";

beforeEach(() => {
  g.pixel.length = 0;
  g.posts.length = 0;
});

describe("plan events → Meta with one event id", () => {
  it("AddToCart: the pixel's eventID is the id posted to /api/meta/events, with _fbp, _fbc from the saved fbclid and the visitor id", () => {
    g.store.set("sn_vid", "vid_abc");
    trackPlanEvent("size_done");
    const px = g.pixel.find((p) => p.event === "AddToCart")!;
    const eventID = (px.opts as { eventID: string }).eventID;
    expect(eventID).toMatch(/^atc_/);
    const server = g.posts.find((p) => p.url === "/api/meta/events")!;
    expect(server.body).toMatchObject({ event: "AddToCart", eventId: eventID, fbp: "fb.1.1766400000000.1234567890", visitorId: "vid_abc" });
    expect(server.body.fbc).toMatch(/^fb\.1\.\d+\.IwAR0abcdefghij$/);
    // Once per page load: a second size_done sends nothing more
    trackPlanEvent("size_done");
    expect(g.pixel.filter((p) => p.event === "AddToCart")).toHaveLength(1);
  });

  it("InitiateCheckout: the pixel fires with the id the checkout server sent, and nothing is posted (the server already has it)", () => {
    trackPlanEvent("checkout_open", "offer", { metaEventId: "ic_server_123456" });
    const px = g.pixel.find((p) => p.event === "InitiateCheckout")!;
    expect(px.opts).toEqual({ eventID: "ic_server_123456" });
    expect(g.posts.some((p) => p.url === "/api/meta/events")).toBe(false);
  });
});

describe("the mini tote rack", () => {
  it("AddToCart carries the mini's name and the visitor's price, to the pixel and the server copy", async () => {
    vi.resetModules();
    const { trackPlanEvent: fresh } = await import("./plan-events");
    g.pixel.length = 0;
    g.posts.length = 0;
    fresh("size_done", undefined, { product: { value: 9, contentName: "Mini tote rack plans" } });
    const px = g.pixel.find((p) => p.event === "AddToCart")!;
    expect(px.params).toMatchObject({ content_name: "Mini tote rack plans", value: 9, currency: "USD" });
    const server = g.posts.find((p) => p.url === "/api/meta/events")!;
    expect(server.body).toMatchObject({ value: 9, contentName: "Mini tote rack plans", eventId: (px.opts as { eventID: string }).eventID });
  });
});
