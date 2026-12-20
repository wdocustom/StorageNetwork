import "server-only";
import type { RawListing } from "@/lib/max-leads";

// ═══════════════════════════════════════════════════════════════════════════
// New listings, from whichever provider is configured. One interface, so a
// different listings feed (an MLS, Realtor.com) can replace RentCast
// without touching the engine.
//
//   MAX_LISTINGS_PROVIDER=rentcast  RENTCAST_API_KEY=...
//
// With no provider configured, listingsProvider() is null and the engine
// skips listing agents (logged), so nothing breaks before keys exist.
// ═══════════════════════════════════════════════════════════════════════════

export interface ListingQuery {
  lat: number;
  lng: number;
  radiusMiles: number;
  /** Listed within this many days */
  days: number;
}

export interface ListingsProvider {
  name: string;
  fetchNewListings(q: ListingQuery): Promise<RawListing[]>;
}

type RentCastListing = {
  id?: string;
  formattedAddress?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  listedDate?: string;
  listingAgent?: { name?: string; email?: string; phone?: string; website?: string };
  listingOffice?: { name?: string; email?: string; phone?: string; website?: string };
};

/** RentCast sale listings (https://developers.rentcast.io): one call per business per day */
export function rentCastProvider(apiKey: string, fetcher: typeof fetch = fetch): ListingsProvider {
  return {
    name: "rentcast",
    async fetchNewListings(q) {
      const params = new URLSearchParams({
        latitude: q.lat.toFixed(5),
        longitude: q.lng.toFixed(5),
        radius: String(Math.max(1, Math.min(50, Math.round(q.radiusMiles)))),
        status: "Active",
        daysOld: String(Math.max(1, Math.min(30, Math.ceil(q.days)))),
        limit: "500",
      });
      const res = await fetcher(`https://api.rentcast.io/v1/listings/sale?${params}`, {
        headers: { "X-Api-Key": apiKey, Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`RentCast ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const rows = (await res.json()) as RentCastListing[];
      return (Array.isArray(rows) ? rows : []).flatMap((r): RawListing[] =>
        r.id && r.zipCode
          ? [
              {
                id: r.id,
                address: r.addressLine1 || r.formattedAddress || "",
                city: r.city ?? null,
                state: r.state ?? null,
                zip: r.zipCode.slice(0, 5),
                listedOn: r.listedDate ? r.listedDate.slice(0, 10) : null,
                agent: r.listingAgent ? { name: r.listingAgent.name, email: r.listingAgent.email, phone: r.listingAgent.phone, url: r.listingAgent.website } : null,
                office: r.listingOffice ? { name: r.listingOffice.name, email: r.listingOffice.email, phone: r.listingOffice.phone, url: r.listingOffice.website } : null,
              },
            ]
          : []
      );
    },
  };
}

/** The configured provider, or null (listing agents are skipped) */
export function listingsProvider(): ListingsProvider | null {
  const name = (process.env.MAX_LISTINGS_PROVIDER ?? "").toLowerCase();
  if (name === "rentcast" && process.env.RENTCAST_API_KEY) return rentCastProvider(process.env.RENTCAST_API_KEY);
  return null;
}
