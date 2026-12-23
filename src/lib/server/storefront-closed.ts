import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { NETWORK_BRAND, displayName, isDemoSlug, type ToteBusinessPlan } from "@/lib/tote-business";

export interface ClosedStorefront {
  name: string;
  color: string;
  logoUrl: string | null;
  /** Never opened (no plan yet), rather than offline for now */
  comingSoon: boolean;
}

/**
 * A booking site's address that isn't open to the public: what to say there
 * instead of "not found". null when there's no such business (or it's an
 * outside client with no booking site here).
 */
export async function closedStorefront(slug: string): Promise<ClosedStorefront | null> {
  const s = (slug ?? "").toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(s) || isDemoSlug(s)) return null;
  const { data: b } = await getServiceClient()
    .from("tote_businesses")
    .select("plan, name, city, brand_color, logo_url, subscription_status, max_only")
    .eq("slug", s)
    .maybeSingle();
  if (!b || b.max_only) return null;
  const network = b.plan === "network";
  return {
    name: displayName({ plan: b.plan as ToteBusinessPlan, name: b.name as string, city: b.city as string | null }),
    color: network ? NETWORK_BRAND.color : (b.brand_color as string),
    logoUrl: network ? null : ((b.logo_url as string | null) ?? null),
    comingSoon: ((b.subscription_status as string | null) ?? "none") === "none",
  };
}
