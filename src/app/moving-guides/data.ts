import "server-only";
import { unstable_cache } from "next/cache";
import { guideBySlug, publishedGuides, type PublishedGuide } from "@/lib/server/moving-guides";
import { businessesForCity, resolveToteRentalCity, reviewsForCity, type AreaReview, type CityRentalBusiness } from "@/lib/server/tote-rental-cities";
import { formatCents } from "@/lib/tote-business";
import type { GuideToken } from "@/lib/moving-guides";

// Cached reads for the moving-guide pages (shared across visits for 10
// minutes, like the city pages). A failed read throws and isn't cached.

export const marketLive = unstable_cache(
  async (slug: string) => {
    const city = resolveToteRentalCity(slug);
    if (!city) return null;
    const businesses = await businessesForCity(city);
    const reviews = await reviewsForCity(city, businesses, 4).catch(() => [] as AreaReview[]);
    return { city, businesses, reviews };
  },
  ["moving-guide-market", "looks"],
  { revalidate: 600 },
);

export const cachedGuide = unstable_cache(async (market: string, slug: string) => guideBySlug(market, slug), ["moving-guide"], { revalidate: 600, tags: ["moving-guides"] });

export const cachedGuides = unstable_cache(async (market?: string) => publishedGuides(market ? { market } : {}), ["moving-guides-list"], {
  revalidate: 600,
  tags: ["moving-guides"],
});

export const cachedGuidesCovering = unstable_cache(async (city: string) => publishedGuides({ covers: city }), ["moving-guides-covering"], {
  revalidate: 600,
  tags: ["moving-guides"],
});

export function tokenValues(city: string, businesses: CityRentalBusiness[]): Record<GuideToken, string> {
  const prices = businesses.map((b) => b.fromCents).filter((c): c is number => c !== null);
  return {
    city,
    from_price: prices.length ? formatCents(Math.min(...prices)) : "a low weekly rate",
    operator: businesses[0]?.name ?? "a local rental business",
  };
}

export const TOPIC_LABEL: Record<PublishedGuide["topic"], string> = {
  pillar: "Start here",
  "how-many": "How many totes",
  "vs-boxes": "Totes vs boxes",
  season: "Seasonal",
  checklist: "Checklist",
  route: "Moving between cities",
};

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
