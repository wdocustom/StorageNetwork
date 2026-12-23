import "server-only";
import { unstable_cache } from "next/cache";
import zipcodes from "@/lib/zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { US_CITIES } from "@/lib/us-map-projection";
import { REGION_NAMES, buildMarkets, type Market } from "@/lib/network-markets";

/** Every US market the installer network covers, oldest first. Cached for an hour. */
export const getNetworkMarkets = unstable_cache(
  async (): Promise<Market[]> => {
    const { data, error } = await getServiceClient()
      .from("profiles")
      .select("service_zip, created_at")
      .not("service_zip", "is", null)
      .eq("is_suspended", false);
    if (error || !data) {
      console.error("[NetworkMarkets]", error?.message);
      return [];
    }
    const points = data.flatMap((r) => {
      const geo = zipcodes.lookup(String(r.service_zip));
      if (!geo || geo.country !== "US") return [];
      return [{ lat: geo.latitude, lng: geo.longitude, city: geo.city, state: geo.state, joinedAt: String(r.created_at) }];
    });
    return buildMarkets(points, [...REGION_NAMES, ...US_CITIES]);
  },
  ["network-markets"],
  { revalidate: 3600 },
);
