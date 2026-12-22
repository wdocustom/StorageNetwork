import { describe, expect, it } from "vitest";
import { MAX_CLIENT_MONTHLY_CENTS, MAX_CLIENT_ZIP_CAP, clientBillingState, maxClientFields, maxClientSlug, parsePrice, zipsWithin } from "./max-clients";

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

describe("maxClientFields", () => {
  const ok = { name: "  Totes  4 U ", email: "Hi@Totes4U.com ", website: "totes4u.com", homeZip: "68102", radiusMiles: "15", fromPrice: "$99" };
  it("cleans a sign-up into client columns", () => {
    const r = maxClientFields(ok, { requireWebsite: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fields).toMatchObject({ name: "Totes 4 U", contact_email: "hi@totes4u.com", external_url: "https://totes4u.com", home_zip: "68102", city: "Omaha", max_from_cents: 9900, max_radius_miles: 15 });
    expect((r.fields.service_zips as string[])[0]).toBe("68102");
  });
  it("says what to fix", () => {
    expect(maxClientFields({ ...ok, name: "x" })).toEqual({ ok: false, error: "Enter the business name." });
    expect(maxClientFields({ ...ok, email: "nope" }).ok).toBe(false);
    expect(maxClientFields({ ...ok, homeZip: "00000" })).toEqual({ ok: false, error: "Enter a valid 5-digit ZIP code." });
    expect(maxClientFields({ ...ok, fromPrice: "cheap" }).ok).toBe(false);
  });
  it("the public sign-up needs a website; the admin form doesn't", () => {
    expect(maxClientFields({ ...ok, website: "" }, { requireWebsite: true }).ok).toBe(false);
    expect(maxClientFields({ ...ok, website: "" }).ok).toBe(true);
  });
});
