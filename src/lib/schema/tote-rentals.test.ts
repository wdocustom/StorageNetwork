import { describe, expect, it } from "vitest";
import { cityRentalsJsonLd, ldJson, providerJsonLd, rentalsPlatformJsonLd, storefrontJsonLd, type StorefrontSchemaInput } from "./tote-rentals";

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
  const listing = {
    name: "Acme Totes",
    slug: "acme",
    profileUrl: "/providers/acme",
    url: "https://acme.storage-network.app",
    tagline: null,
    logoUrl: null,
    phone: "402-555-0100",
    homeCity: "Omaha",
    state: "NE",
    packages: [{ name: "Studio", toteCount: 20, description: null, tiers: [{ duration_days: 14, price_cents: 9900 }] }],
    rating: { value: 4.8, count: 12 },
    sameAs: ["https://g.page/acme"],
  };

  it("describes each business in full: NAP, the city and its ZIPs, live prices, rating, profile and booking site", () => {
    const [list, crumbs] = cityRentalsJsonLd({ slug: "omaha-ne", city: "Omaha", stateCode: "NE", stateName: "Nebraska" }, [listing], () => ["68102", "68105"]);
    expect(list).toMatchObject({ "@type": "ItemList", numberOfItems: 1 });
    const item = (list.itemListElement as { item: Record<string, unknown> }[])[0].item;
    expect(item).toMatchObject({
      "@type": "LocalBusiness",
      "@id": "https://storage-network.app/providers/acme#business",
      url: "https://storage-network.app/providers/acme",
      name: "Acme Totes",
      telephone: "402-555-0100",
      address: { addressLocality: "Omaha", addressRegion: "NE" },
      areaServed: [{ "@type": "City", name: "Omaha, NE" }, { address: { postalCode: "68102" } }, { address: { postalCode: "68105" } }],
      aggregateRating: { ratingValue: "4.8", reviewCount: 12 },
      sameAs: ["https://acme.storage-network.app", "https://g.page/acme"],
    });
    const [offer] = (item.hasOfferCatalog as { itemListElement: Record<string, unknown>[] }).itemListElement;
    // "$99 for 20 totes / 2 weeks"
    expect(offer).toMatchObject({
      name: "Studio: 20 moving totes for 2 weeks",
      price: "99.00",
      priceSpecification: { "@type": "UnitPriceSpecification", price: "99.00", referenceQuantity: { value: 14, unitCode: "DAY" } },
    });
    expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
  });

  it("gives no rating when the business shows no reviews", () => {
    const [list] = cityRentalsJsonLd({ slug: "omaha-ne", city: "Omaha", stateCode: "NE", stateName: "Nebraska" }, [{ ...listing, rating: null }]);
    expect((list.itemListElement as { item: object }[])[0].item).not.toHaveProperty("aggregateRating");
  });
});

describe("providerJsonLd", () => {
  it("is the business at its profile, with its booking site in sameAs, under its home city", () => {
    const [biz, crumbs] = providerJsonLd(
      { ...store, url: "https://storage-network.app/providers/acme", id: "https://storage-network.app/providers/acme#business", zips: ["68102"], rating: { value: 4.5, count: 40 }, sameAs: ["https://acme.storage-network.app"] },
      { slug: "omaha-ne", city: "Omaha", stateCode: "NE" },
    );
    // The full count, not just the reviews listed
    expect(biz).toMatchObject({ "@id": "https://storage-network.app/providers/acme#business", aggregateRating: { reviewCount: 40 }, sameAs: ["https://acme.storage-network.app"] });
    expect((crumbs.itemListElement as { name: string }[]).map((x) => x.name)).toEqual(["Home", "Moving tote rentals", "Omaha, NE", "Demo Totes"]);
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
