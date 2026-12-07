import { describe, expect, it } from "vitest";
import {
  billingAllowsLive,
  perBookingFeeCents,
  brandInk,
  citySlugSuggestions,
  displayName,
  isDemoSlug,
  normalizeTiers,
  parseZips,
  slugFromHost,
  slugProblem,
  subscriptionAllowsLive,
  suggestSlug,
  titleCase,
} from "./tote-business";

describe("slugFromHost", () => {
  it("reads a business subdomain", () => {
    expect(slugFromHost("acme-totes.storage-network.app")).toBe("acme-totes");
    expect(slugFromHost("ACME.storage-network.app:443")).toBe("acme");
  });
  it("ignores the main site and anything else", () => {
    for (const h of ["storage-network.app", "www.storage-network.app", "a.b.storage-network.app", "acme.example.com", "storage-network.app.evil.com", "", null]) {
      expect(slugFromHost(h)).toBeNull();
    }
  });
});

describe("slugProblem", () => {
  it("accepts normal names", () => {
    expect(slugProblem("acme-totes")).toBeNull();
    expect(slugProblem("dfw123")).toBeNull();
  });
  it("rejects bad formats and reserved names", () => {
    for (const s of ["ab", "-acme", "acme-", "ac--me", "Acme", "acme_totes", "a".repeat(41), "www", "admin", "dashboard", "api"]) {
      expect(slugProblem(s)).not.toBeNull();
    }
  });
  it("keeps the demo- prefix for our demo businesses", () => {
    expect(slugProblem("demo-totes")).not.toBeNull();
    expect(isDemoSlug("demo-bellevue")).toBe(true);
    expect(isDemoSlug("demolition-totes")).toBe(false);
    expect(slugProblem("demolition-totes")).toBeNull();
  });
  it("suggests a usable slug from a business name", () => {
    expect(suggestSlug("Acme Tote Co.")).toBe("acme-tote-co");
    expect(slugProblem(suggestSlug("  Bob's  Moving & Totes!! "))).toBeNull();
  });
});

describe("normalizeTiers", () => {
  it("rounds, sorts and keeps valid tiers", () => {
    expect(normalizeTiers([{ duration_days: 14, price_cents: 15900 }, { duration_days: 7, price_cents: 12900.4 }])).toEqual([
      { duration_days: 7, price_cents: 12900 },
      { duration_days: 14, price_cents: 15900 },
    ]);
  });
  it("rejects empty, duplicate or out-of-range tiers", () => {
    expect(normalizeTiers([])).toBeNull();
    expect(normalizeTiers([{ duration_days: 7, price_cents: 1 }, { duration_days: 7, price_cents: 2 }])).toBeNull();
    expect(normalizeTiers([{ duration_days: 0, price_cents: 100 }])).toBeNull();
    expect(normalizeTiers([{ duration_days: 7, price_cents: -1 }])).toBeNull();
    expect(normalizeTiers([{ duration_days: 7, price_cents: Number.NaN }])).toBeNull();
  });
});

describe("parseZips", () => {
  it("pulls unique 5-digit ZIPs from free text", () => {
    expect(parseZips("75201, 75202\n75201 7520 752011 75203")).toEqual(["75201", "75202", "75203"]);
  });
});

describe("brandInk", () => {
  it("uses dark text on light brand colors and white on dark ones", () => {
    expect(brandInk("#FACC15")).toBe("#0F172A");
    expect(brandInk("#FFFFFF")).toBe("#0F172A");
    expect(brandInk("#0E1A2B")).toBe("#FFFFFF");
    expect(brandInk("#1D4ED8")).toBe("#FFFFFF");
  });
});

describe("plans", () => {
  it("names city sites after Storage Network and the city", () => {
    expect(displayName({ plan: "network", name: "Joe's LLC", city: "san antonio" })).toBe("Storage Network San Antonio");
    expect(displayName({ plan: "own_brand", name: "Big D Totes", city: "Dallas" })).toBe("Big D Totes");
    expect(titleCase("FORT worth")).toBe("Fort Worth");
  });
  it("suggests city subdomains, then city-state", () => {
    expect(citySlugSuggestions("Fort Worth", "TX")).toEqual(["fort-worth", "fort-worth-tx", "fort-worth-tx-totes"]);
  });
  it("only paid-up subscriptions can be live", () => {
    for (const s of ["active", "trialing", "past_due"]) expect(subscriptionAllowsLive(s)).toBe(true);
    for (const s of ["none", "canceled"]) expect(subscriptionAllowsLive(s)).toBe(false);
  });
});

describe("per-booking pricing", () => {
  it("takes 10% of a booking, to the cent", () => {
    expect(perBookingFeeCents(12900)).toBe(1290);
    expect(perBookingFeeCents(7950)).toBe(795);
    expect(perBookingFeeCents(1999)).toBe(200);
  });
  it("lets a monthly business go live only on an active plan", () => {
    expect(billingAllowsLive({ billing: "monthly", subscription_status: "active", payments_enabled: false })).toBe(true);
    expect(billingAllowsLive({ billing: "monthly", subscription_status: "none", payments_enabled: true })).toBe(false);
    // rows from before billing existed are monthly
    expect(billingAllowsLive({ subscription_status: "past_due" })).toBe(true);
  });
  it("lets a per-booking business go live only with card payments on", () => {
    expect(billingAllowsLive({ billing: "per_booking", subscription_status: "none", payments_enabled: true })).toBe(true);
    expect(billingAllowsLive({ billing: "per_booking", subscription_status: "none", payments_enabled: false })).toBe(false);
    expect(billingAllowsLive({ billing: "per_booking", subscription_status: "active", payments_enabled: false })).toBe(false);
  });
});
