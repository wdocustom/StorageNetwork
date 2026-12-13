// ═══════════════════════════════════════════════════════════════════════════
// Structured data for the plans hub, category pages and plan pages
// ═══════════════════════════════════════════════════════════════════════════

import { itemPath, offerFor, type CatalogItem } from "@/lib/catalog";

const BASE = "https://storage-network.app";

/** A list of plans (the hub, a category), each linking to its page */
export function catalogListJsonLd(name: string, path: string, description: string, items: readonly CatalogItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${BASE}${path}#page`,
    name,
    description,
    url: `${BASE}${path}`,
    isPartOf: { "@type": "WebSite", name: "Storage Network", url: BASE },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${BASE}${itemPath(item)}`,
        name: item.title,
      })),
    },
  };
}

/** One plan, sold as a digital product */
export function catalogItemJsonLd(item: CatalogItem) {
  const offer = offerFor(item);
  const url = `${BASE}${itemPath(item)}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: `${item.title} Plans`,
    description: item.seo.description,
    url,
    ...(item.media.thumb ? { image: `${BASE}${item.media.thumb}` } : {}),
    brand: { "@type": "Brand", name: "Storage Network" },
    category: "DIY build plans",
    offers: {
      "@type": "Offer",
      price: (offer.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url,
    },
  };
}
