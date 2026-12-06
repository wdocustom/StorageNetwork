import { describe, expect, it } from "vitest";
import { cityRentalsJsonLd, ldJson, rentalsPlatformJsonLd, storefrontJsonLd, type StorefrontSchemaInput } from "./tote-rentals";

const store: StorefrontSchemaInput = {
  url: "https://demo.storage-network.app",
  name: "Demo Totes",
  description: null,
  logoUrl: null,
  phone: "402-555-0100",
  email: null,
  city: "Omaha",
  state: "NE",
  areaServed: [{ city: "Omaha", stateCode: "NE" }, { city: "Bellevue", stateCode: "NE" }],
  packages: [{ name: "Studio", tote_count: 20, description: null, pricing_tiers: [{ duration_days: 7, price_cents: 8900 }, { duration_days: 14, price_cents: 12900 }] }],
  reviews: [
    { name: "Ann", rating: 5, body: "Great", date: "2026-11-01T00:00:00Z" },
    { name: "Bo", rating: 4, body: null, date: "2026-11-02T00:00:00Z" },
  ],
  faqs: [{ q: "How far ahead?", a: "A day." }],
  sameAs: [],
};

describe("storefrontJsonLd", () => {
  it("describes the business, its prices, cities and rating", () => {
    const [biz, faq] = storefrontJsonLd(store);
    expect(biz).toMatchObject({
      "@type": "LocalBusiness",
      name: "Demo Totes",
      telephone: "402-555-0100",
      priceRange: "$89–$129",
      areaServed: [{ name: "Omaha, NE" }, { name: "Bellevue, NE" }],
      aggregateRating: { ratingValue: "4.5", reviewCount: 2 },
    });
    const offers = (biz.hasOfferCatalog as { itemListElement: { name: string; price: string }[] }).itemListElement;
    expect(offers.map((o) => [o.name, o.price])).toEqual([
      ["Studio: 20 moving totes for 1 week", "89.00"],
      ["Studio: 20 moving totes for 2 weeks", "129.00"],
    ]);
    expect(faq).toMatchObject({ "@type": "FAQPage", mainEntity: [{ name: "How far ahead?" }] });
  });

  it("leaves out what it doesn't have (no rating without reviews, no FAQ block)", () => {
    const out = storefrontJsonLd({ ...store, reviews: [], faqs: [], packages: [] });
    expect(out).toHaveLength(1);
    expect(out[0]).not.toHaveProperty("aggregateRating");
    expect(out[0]).not.toHaveProperty("priceRange");
  });
});

describe("cityRentalsJsonLd", () => {
  it("lists the businesses delivering in the city", () => {
    const [list, crumbs] = cityRentalsJsonLd({ slug: "omaha-ne", city: "Omaha", stateCode: "NE", stateName: "Nebraska" }, [
      { name: "Demo Totes", url: "https://demo.storage-network.app", fromCents: 8900, tagline: null },
    ]);
    expect(list).toMatchObject({ "@type": "ItemList", numberOfItems: 1, itemListElement: [{ position: 1, item: { name: "Demo Totes", priceRange: "From $89" } }] });
    expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
  });
});

describe("rentalsPlatformJsonLd", () => {
  it("prices the plans", () => {
    const [svc] = rentalsPlatformJsonLd({ monthlyCents: [8900, 11900], perBookingPercent: 10, faqs: [] });
    expect((svc.offers as { price: string }[]).map((o) => o.price)).toEqual(["89.00", "119.00", "0.00"]);
  });
});

it("ldJson can't close the script tag", () => {
  expect(ldJson({ a: "</script><script>x" })).not.toContain("</script>");
});
