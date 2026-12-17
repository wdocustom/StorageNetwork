import { describe, expect, it } from "vitest";
import { edgeCachePlan, isCacheableResponse, rateLimitTier } from "./edge-policy";

const req = (url: string, headers: Record<string, string> = {}, method = "GET") => ({ method, url, headers: new Headers(headers) });

describe("rateLimitTier", () => {
  it("counts pages and API calls", () => {
    expect(rateLimitTier("/t/acme", new Headers())).toBe("page");
    expect(rateLimitTier("/api/inventory/scan", new Headers())).toBe("api");
  });
  it("skips files, prefetches, webhooks and cron", () => {
    expect(rateLimitTier("/favicon.ico", new Headers())).toBeNull();
    expect(rateLimitTier("/t/acme", new Headers({ "next-router-prefetch": "1" }))).toBeNull();
    expect(rateLimitTier("/t/acme", new Headers({ purpose: "prefetch" }))).toBeNull();
    expect(rateLimitTier("/api/webhooks/stripe", new Headers())).toBeNull();
    expect(rateLimitTier("/api/cron/reminders", new Headers())).toBeNull();
  });
});

describe("edgeCachePlan", () => {
  it("caches public tote pages on the main host", () => {
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes"))).toEqual({ key: "https://storage-network.app/t/acme-totes", ttlSeconds: 60 });
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes/agreement"))?.ttlSeconds).toBe(60);
    expect(edgeCachePlan(req("https://storage-network.app/tote-rentals"))?.ttlSeconds).toBe(300);
    expect(edgeCachePlan(req("https://storage-network.app/tote-rentals/omaha-ne"))?.ttlSeconds).toBe(300);
    expect(edgeCachePlan(req("https://storage-network.app/providers/acme-totes"))?.ttlSeconds).toBe(300);
    expect(edgeCachePlan(req("https://storage-network.app/rentals"))?.ttlSeconds).toBe(300);
  });

  it("caches a business subdomain's home and agreement", () => {
    expect(edgeCachePlan(req("https://acme-totes.storage-network.app/"))?.key).toBe("https://acme-totes.storage-network.app/");
    expect(edgeCachePlan(req("https://acme-totes.storage-network.app/agreement"))).not.toBeNull();
    expect(edgeCachePlan(req("https://acme-totes.storage-network.app/booking/abc"))).toBeNull();
  });

  it("never caches personal or app pages", () => {
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes/booking/0f0e"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes/review/0f0e"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/dashboard"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/"))).toBeNull();
  });

  it("drops tracking parameters from the key, refuses any other parameter", () => {
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes?utm_source=fb&fbclid=x"))?.key).toBe("https://storage-network.app/t/acme-totes");
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes?preview=k"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes?_rsc=1"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/rentals?installer_id=x"))).toBeNull();
  });

  it("skips signed-in visitors, admin view mode, RSC requests and non-GETs", () => {
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", { cookie: "a=1; sb-dpun-auth-token=xyz" }))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", { cookie: "sn_view=customer" }))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", { cookie: "_ga=1" }))).not.toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", { rsc: "1" }))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", { "next-action": "abc" }, "POST"))).toBeNull();
    expect(edgeCachePlan(req("https://storage-network.app/t/acme-totes", {}, "HEAD"))).toBeNull();
  });
});

describe("isCacheableResponse", () => {
  const res = (status: number, headers: Record<string, string>) => ({ status, headers: new Headers(headers) });
  it("stores full HTML pages only", () => {
    expect(isCacheableResponse(res(200, { "content-type": "text/html; charset=utf-8" }))).toBe(true);
    expect(isCacheableResponse(res(404, { "content-type": "text/html" }))).toBe(false);
    expect(isCacheableResponse(res(200, { "content-type": "text/x-component" }))).toBe(false);
    expect(isCacheableResponse(res(200, { "content-type": "text/html", "set-cookie": "a=1" }))).toBe(false);
    expect(isCacheableResponse(res(200, { "content-type": "text/html", vary: "Cookie" }))).toBe(false);
  });
});
