import { describe, expect, it } from "vitest";
import { funnelSource, readFunnelEvent } from "./rentals-funnel";

describe("funnelSource", () => {
  it("tells packs and the fit check from everyone else", () => {
    expect(funnelSource("?pack=abc&plan=own_brand", "")).toBe("leads");
    expect(funnelSource("?from=leads", "")).toBe("leads");
    expect(funnelSource("?from=fit", "")).toBe("fit");
    expect(funnelSource("", "https://storage-network.app/rentals/fit?stage=2")).toBe("fit");
    expect(funnelSource("", "not a url")).toBe("cold");
  });
});

describe("readFunnelEvent", () => {
  const visitorId = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("keeps ours, cleaned", () => {
    expect(readFunnelEvent({ event: "rentals_cta_click", detail: "he<ro>", source: "nope", visitorId })).toEqual({ event: "rentals_cta_click", detail: "hero", source: "cold", visitor_id: visitorId });
  });
  it("refuses server steps, unknown events and bad ids", () => {
    expect(readFunnelEvent({ event: "went_live", visitorId })).toBeNull();
    expect(readFunnelEvent({ event: "x", visitorId })).toBeNull();
    expect(readFunnelEvent({ event: "rentals_view", visitorId: "me@example.com" })).toBeNull();
    expect(readFunnelEvent(null)).toBeNull();
  });
});
