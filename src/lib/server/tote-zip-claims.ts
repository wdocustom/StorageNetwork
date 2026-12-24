import { getServiceClient } from "@/lib/supabase-server";
import { sameCountryRadius } from "@/lib/geo/territory-tiers";
import { isDemoSlug } from "@/lib/tote-business";

// Each ZIP belongs to one rental business: whoever covered it first
// (supabase/migrations/230). A business gets its radius minus ZIPs another
// operating business already serves. The same owner's businesses and one
// network's locations don't block each other; a business that has stopped
// operating (and is past its first 30 days) gives its ZIPs up.

/** ZIPs within `radius` miles of `homeZip` (US), the home ZIP first. */
export function zipsInRadius(homeZip: string, radius: number): string[] {
  const zips = sameCountryRadius(homeZip, radius).filter((z) => /^\d{5}$/.test(z));
  return [homeZip, ...zips.filter((z) => z !== homeZip)].slice(0, 5000);
}

export function clampRadius(r: number): number {
  return Math.max(5, Math.min(85, Math.round(Number(r) / 5) * 5 || 25));
}

export interface ClaimedZips {
  /** What the business serves: its radius minus ZIPs already served */
  zips: string[];
  /** ZIPs in its radius another business serves */
  taken: number;
}

/** Claim `wanted` (home ZIP first) for a business and save what it gets as its service_zips. */
export async function claimServiceZips(businessId: string, slug: string, wanted: string[]): Promise<ClaimedZips> {
  const db = getServiceClient();
  // Demo storefronts never claim or block anyone
  if (isDemoSlug(slug)) return { zips: wanted, taken: 0 };
  const { data, error } = await db.rpc("claim_tote_zips", { p_business: businessId, p_zips: wanted });
  if (error) throw new Error(`claim_tote_zips failed: ${error.message}`);
  const zips = (data ?? []) as string[];
  const { error: upErr } = await db.from("tote_businesses").update({ service_zips: zips }).eq("id", businessId);
  if (upErr) throw new Error(`saving service_zips failed: ${upErr.message}`);
  return { zips, taken: wanted.length - zips.length };
}

/** "12 ZIP codes in your radius are already served by another Storage Network business, so they're left out." */
export function takenNote(c: ClaimedZips): string | null {
  if (!c.taken) return null;
  return `${c.taken} ZIP code${c.taken === 1 ? " is" : "s are"} in your radius but already served by another Storage Network rental business that was there first, so ${c.taken === 1 ? "it's" : "they're"} left out. You serve the other ${c.zips.length}.`;
}
