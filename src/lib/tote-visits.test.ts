import { describe, expect, it } from "vitest";
import { isBotAgent, isVisitorId, visitSource } from "./tote-visits";

describe("visitSource", () => {
  it("classifies social and search referrers", () => {
    expect(visitSource("https://l.instagram.com/?u=x", null, null).source).toBe("instagram");
    expect(visitSource("https://lm.facebook.com/l.php", null, null).source).toBe("facebook");
    expect(visitSource("https://www.google.com/", null, null).source).toBe("google");
    expect(visitSource("https://www.tiktok.com/@x", null, null).source).toBe("tiktok");
  });
  it("counts webmail as email, not search", () => {
    expect(visitSource("https://mail.google.com/mail/u/0", null, null).source).toBe("email");
  });
  it("lets utm_source win", () => {
    expect(visitSource("https://www.google.com/", "ig", null).source).toBe("instagram");
  });
  it("treats no referrer and the business's own site as direct", () => {
    expect(visitSource(null, null, null)).toEqual({ source: "direct", host: null });
    expect(visitSource("https://totes4u.storage-network.app/book", null, "totes4u.storage-network.app")).toEqual({ source: "direct", host: null });
  });
  it("keeps the host for other sites and survives junk", () => {
    expect(visitSource("https://www.totes4u.com/", null, null)).toEqual({ source: "other_site", host: "totes4u.com" });
    expect(visitSource("not a url", null, null).source).toBe("direct");
  });
});

describe("isBotAgent", () => {
  it("skips crawlers, previews and missing agents", () => {
    expect(isBotAgent("facebookexternalhit/1.1")).toBe(true);
    expect(isBotAgent("Googlebot/2.1")).toBe(true);
    expect(isBotAgent(null)).toBe(true);
    expect(isBotAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Instagram 350.0")).toBe(false);
  });
});

it("isVisitorId accepts UUIDs only-ish", () => {
  expect(isVisitorId("3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f")).toBe(true);
  expect(isVisitorId("x")).toBe(false);
  expect(isVisitorId("<script>alert(1)</script>xxxxxxxx")).toBe(false);
});
