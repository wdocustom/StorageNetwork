import { describe, expect, it } from "vitest";
import { MAX_CLIENT_MONTHLY_CENTS, MAX_CLIENT_ZIP_CAP, clientBillingState, maxClientSlug, parsePrice, zipsWithin } from "./max-clients";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

describe("maxClientSlug", () => {
  it("fits the storefront slug rule", () => {
    for (const name of ["Totes 4 U, LLC", "A", "!!!", "The Very Long Name Moving Tote Rental Company of Greater Omaha"]) {
      const s = maxClientSlug(name);
      expect(s, name).toMatch(SLUG);
      expect(s).not.toContain("--");
      expect(maxClientSlug(name, "x1y2")).toMatch(SLUG);
    }
    expect(maxClientSlug("Totes 4 U, LLC")).toBe("max-totes-4-u-llc");
  });
});

describe("zipsWithin", () => {
  it("starts at home, nearest first, capped", () => {
    const z = zipsWithin("68105", 10);
    expect(z[0]).toBe("68105");
    expect(z.length).toBeGreaterThan(10);
    expect(zipsWithin("10001", 100).length).toBe(MAX_CLIENT_ZIP_CAP);
    expect(zipsWithin("00000", 10)).toEqual([]);
  });
});

describe("parsePrice", () => {
  it("reads dollars", () => {
    expect(parsePrice("$99")).toBe(9900);
    expect(parsePrice("1,299.50")).toBe(129950);
    expect(parsePrice("ninety")).toBeNull();
    expect(parsePrice("0")).toBeNull();
  });
});

describe("clientBillingState", () => {
  it("is $179 a month", () => {
    expect(MAX_CLIENT_MONTHLY_CENTS).toBe(17900);
  });
  it("paid clients are on only while their subscription is", () => {
    expect(clientBillingState("none", false)).toEqual({ on: false, label: "Waiting for payment", needsPayment: true });
    expect(clientBillingState("active", false)).toEqual({ on: true, label: "Paid $179/month", needsPayment: false });
    expect(clientBillingState("trialing", false).on).toBe(true);
    expect(clientBillingState("past_due", false)).toMatchObject({ on: false, label: "Payment failed" });
    expect(clientBillingState("canceled", false)).toMatchObject({ on: false, needsPayment: true });
  });
  it("free clients never need to pay", () => {
    expect(clientBillingState("active", true)).toEqual({ on: true, label: "Free, on", needsPayment: false });
    expect(clientBillingState("canceled", true)).toEqual({ on: false, label: "Free, paused", needsPayment: false });
  });
});
