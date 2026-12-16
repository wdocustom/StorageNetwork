import { describe, it, expect } from "vitest";
import { classifySource, readTouch } from "./booking-source";

const opts = { networkSite: "https://blackcrateco.com", ownHosts: ["houston.storage-network.app"] };

describe("booking source", () => {
  it("trusts UTM tags first", () => {
    expect(classifySource({ utm_source: "IG", utm_campaign: "Houston" }, opts)).toEqual({ source: "instagram", detail: "houston" });
    expect(classifySource({ utm_source: "facebook" }, opts).source).toBe("facebook");
    expect(classifySource({ utm_source: "blackcrateco" }, opts).source).toBe("network");
    expect(classifySource({ ref: "realtor" }, opts).source).toBe("realtor");
    expect(classifySource({ utm_source: "billboard" }, opts)).toEqual({ source: "other", detail: "billboard" });
  });

  it("reads in-app browsers, click IDs and referrers", () => {
    expect(classifySource({ app: "instagram", fbclid: true }, opts).source).toBe("instagram");
    expect(classifySource({ referrer: "https://l.instagram.com/?u=x" }, opts).source).toBe("instagram");
    expect(classifySource({ fbclid: true }, opts).source).toBe("facebook");
    expect(classifySource({ gclid: true }, opts).source).toBe("google");
    expect(classifySource({ referrer: "https://www.google.com/" }, opts).source).toBe("google");
    expect(classifySource({ referrer: "https://www.blackcrateco.com/houston" }, opts)).toEqual({ source: "network", detail: "blackcrateco.com" });
    expect(classifySource({ referrer: "https://nextdoor.com/p/1" }, opts)).toEqual({ source: "referral", detail: "nextdoor.com" });
    expect(classifySource({ referrer: "https://houston.storage-network.app/help" }, opts).source).toBe("direct");
    expect(classifySource(null, opts)).toEqual({ source: "direct", detail: null });
  });

  it("survives junk from the browser", () => {
    expect(classifySource({ referrer: "not a url", utm_source: 42 as unknown as string }, opts).source).toBe("direct");
  });

  it("detects the Instagram app", () => {
    const t = readTouch({ search: "?utm_campaign=x" }, "", "Mozilla/5.0 (iPhone) Instagram 300.0");
    expect(t.app).toBe("instagram");
    expect(t.utm_campaign).toBe("x");
  });
});
