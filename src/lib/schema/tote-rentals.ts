// ═══════════════════════════════════════════════════════════════════════════
// JSON-LD for tote rentals, so search and AI answer engines (Google, Bing →
// Copilot, ChatGPT search, Perplexity, Claude…) can read who rents moving
// totes where, for how much, and what customers say:
//   • a business's booking site → LocalBusiness with its packages as offers,
//     the cities it delivers to, its shown reviews, and its FAQ
//   • a city page → the rental businesses that deliver there
//   • /rentals → the platform for starting a tote rental business
// Pure builders: pages pass in what they already loaded.
// ═══════════════════════════════════════════════════════════════════════════

const BASE = "https://storage-network.app";
const dollars = (cents: number) => (cents / 100).toFixed(2);

type Json = Record<string, unknown>;

export interface StorefrontSchemaInput {
  url: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  /** Cities it delivers to */
  areaServed: { city: string; stateCode: string }[];
  /** ZIP codes it delivers to, listed with the cities */
  zips?: string[];
  /** The node's @id (default <url>/#business) */
  id?: string;
  /** The full rating, when `reviews` holds only some of them */
  rating?: { value: number; count: number } | null;
  packages: { name: string; tote_count: number; description: string | null; pricing_tiers: { duration_days: number; price_cents: number }[] }[];
  reviews: { name: string; rating: number; body: string | null; date: string }[];
  faqs: { q: string; a: string }[];
  sameAs: string[];
}

export function faqJsonLd(faqs: { q: string; a: string }[]): Json | null {
  if (!faqs.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

/** The LocalBusiness node (no @context): name, address and phone as the page shows them, where it delivers, its packages and rating. */
export function businessNode(s: StorefrontSchemaInput): Json {
  const prices = s.packages.flatMap((p) => p.pricing_tiers.map((t) => t.price_cents));
  const rated = s.reviews.filter((r) => r.rating >= 1 && r.rating <= 5);
  const rating = s.rating !== undefined ? s.rating : rated.length ? { value: rated.reduce((n, r) => n + r.rating, 0) / rated.length, count: rated.length } : null;
  return {
    "@type": "LocalBusiness",
    "@id": s.id ?? `${s.url}/#business`,
    name: s.name,
    url: s.url,
    description: s.description ?? `Moving tote rentals${s.city ? ` in ${s.city}` : ""}: reusable plastic moving totes delivered to your door and picked up after your move.`,
    knowsAbout: ["Moving tote rental", "Reusable moving boxes", "Plastic moving crates", "Moving supplies delivery"],
    ...(s.logoUrl ? { logo: s.logoUrl, image: s.logoUrl } : {}),
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.email ? { email: s.email } : {}),
    // A service-area business: city and state, never a street address
    ...(s.city || s.state
      ? { address: { "@type": "PostalAddress", ...(s.city ? { addressLocality: s.city } : {}), ...(s.state ? { addressRegion: s.state } : {}), addressCountry: "US" } }
      : {}),
    ...(s.areaServed.length || s.zips?.length
      ? {
          areaServed: [
            ...s.areaServed.map((c) => ({ "@type": "City", name: `${c.city}, ${c.stateCode}` })),
            ...(s.zips ?? []).map((z) => ({ "@type": "Place", address: { "@type": "PostalAddress", postalCode: z, addressCountry: "US" } })),
          ],
        }
      : {}),
    ...(prices.length ? { priceRange: `$${Math.round(Math.min(...prices) / 100)}–$${Math.round(Math.max(...prices) / 100)}` } : {}),
    ...(s.sameAs.length ? { sameAs: s.sameAs } : {}),
    ...(s.packages.length
      ? {
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: "Moving tote rental packages",
            itemListElement: s.packages.flatMap((p) =>
              p.pricing_tiers.map((t) => ({
                "@type": "Offer",
                name: `${p.name}: ${p.tote_count} moving totes for ${span(t.duration_days)}`,
                price: dollars(t.price_cents),
                priceCurrency: "USD",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: dollars(t.price_cents),
                  priceCurrency: "USD",
                  referenceQuantity: { "@type": "QuantitativeValue", value: t.duration_days, unitCode: "DAY" },
                },
                availability: "https://schema.org/InStock",
                url: s.url,
                itemOffered: {
                  "@type": "Service",
                  name: `${p.tote_count} moving tote rental, ${span(t.duration_days)}`,
                  ...(p.description ? { description: p.description } : {}),
                },
              })),
            ),
          },
        }
      : {}),
    ...(rating && rating.count
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.value.toFixed(1),
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(rated.length
      ? {
          review: rated.slice(0, 10).map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.name },
            datePublished: r.date.slice(0, 10),
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
            ...(r.body ? { reviewBody: r.body } : {}),
          })),
        }
      : {}),
  };
}

export function storefrontJsonLd(s: StorefrontSchemaInput): Json[] {
  const business: Json = { "@context": "https://schema.org", ...businessNode(s) };
  const faq = faqJsonLd(s.faqs);
  return faq ? [business, faq] : [business];
}

/** A provider's profile page on the main domain: the business (its booking site in sameAs) and the breadcrumb through its home city. */
export function providerJsonLd(s: StorefrontSchemaInput, home: { slug: string; city: string; stateCode: string } | null): Json[] {
  return [
    { "@context": "https://schema.org", ...businessNode(s) },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: BASE },
        { "@type": "ListItem", position: 2, name: "Moving tote rentals", item: `${BASE}/tote-rentals` },
        ...(home ? [{ "@type": "ListItem", position: 3, name: `${home.city}, ${home.stateCode}`, item: `${BASE}/tote-rentals/${home.slug}` }] : []),
        { "@type": "ListItem", position: home ? 4 : 3, name: s.name, item: s.url },
      ],
    },
  ];
}

/** What a city page knows about each business delivering there. */
export interface CityListingSchema {
  name: string;
  slug: string;
  profileUrl: string;
  url: string;
  tagline: string | null;
  logoUrl: string | null;
  phone: string | null;
  homeCity: string | null;
  state: string | null;
  packages: { name: string; toteCount: number; description: string | null; tiers: { duration_days: number; price_cents: number }[] }[];
  rating: { value: number; count: number } | null;
  sameAs: string[];
}

export function cityRentalsJsonLd(
  city: { slug: string; city: string; stateCode: string; stateName: string },
  businesses: CityListingSchema[],
  /** Per business, the city's ZIPs it delivers to */
  zipsFor: (slug: string) => string[] = () => [],
): Json[] {
  const url = `${BASE}/tote-rentals/${city.slug}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `Moving tote rentals in ${city.city}, ${city.stateCode}`,
      url,
      numberOfItems: businesses.length,
      itemListElement: businesses.map((b, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: businessNode({
          id: `${BASE}${b.profileUrl}#business`,
          url: `${BASE}${b.profileUrl}`,
          name: b.name,
          description: b.tagline,
          logoUrl: b.logoUrl,
          phone: b.phone,
          email: null,
          city: b.homeCity,
          state: b.state,
          areaServed: [{ city: city.city, stateCode: city.stateCode }],
          zips: zipsFor(b.slug),
          packages: b.packages.map((p) => ({ name: p.name, tote_count: p.toteCount, description: p.description, pricing_tiers: p.tiers })),
          reviews: [],
          rating: b.rating,
          faqs: [],
          sameAs: [b.url, ...b.sameAs],
        }),
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: BASE },
        { "@type": "ListItem", position: 2, name: "Moving tote rentals", item: `${BASE}/tote-rentals` },
        { "@type": "ListItem", position: 3, name: `${city.city}, ${city.stateCode}`, item: url },
      ],
    },
  ];
}

export function rentalsPlatformJsonLd(o: { monthlyCents: number[]; perBookingPercent: number; faqs: { q: string; a: string }[] }): Json[] {
  const service: Json = {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${BASE}/rentals#service`,
    name: "Storage Network for tote rental businesses",
    serviceType: "Tote rental business software and network",
    url: `${BASE}/rentals`,
    description:
      "Start or run a moving tote rental business. Storage Network runs the back office: a booking site, online payments to your own Stripe account, scheduling, customer emails, a signed rental agreement, reviews and marketing. You deliver the totes.",
    provider: { "@type": "Organization", name: "Storage Network", url: BASE },
    areaServed: { "@type": "Country", name: "United States" },
    audience: { "@type": "BusinessAudience", name: "Moving tote rental businesses and people starting one" },
    offers: [
      ...o.monthlyCents.map((c) => ({
        "@type": "Offer",
        price: dollars(c),
        priceCurrency: "USD",
        priceSpecification: { "@type": "UnitPriceSpecification", price: dollars(c), priceCurrency: "USD", unitText: "MONTH" },
        url: `${BASE}/rentals`,
      })),
      {
        "@type": "Offer",
        name: `Per booking: ${o.perBookingPercent}% of each booking, no monthly fee`,
        price: "0.00",
        priceCurrency: "USD",
        url: `${BASE}/rentals`,
      },
    ],
  };
  const faq = faqJsonLd(o.faqs);
  return faq ? [service, faq] : [service];
}

/** <script type="application/ld+json"> body, safe to inline in HTML. */
export function ldJson(schema: Json): string {
  return JSON.stringify(schema).replace(/</g, "\\u003c");
}
