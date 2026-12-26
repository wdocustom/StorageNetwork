"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import zipcodes from "@/lib/zipcodes";
import type { DeliveryFeeConfig } from "@/app/actions/delivery-fee";
import { countryOfPostal, postalKey, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";
import { DEFAULT_SERVICE_MILES, areaZips } from "@/lib/geo/service-area";

// ═══════════════════════════════════════════════════════════════════════════
// Service areas — an installer can be booked in every ZIP within the distance
// they set (src/lib/server/service-area.ts saves it), plus extras added here
// one at a time. Several installers can cover the same ZIP; leads go to Pro
// first, then most completed jobs, then fewest leads this month.
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════════════════════

export interface TerritoryCheckResult {
  available: boolean;
  reason?: string;
  existingInstallerCount?: number;
  nearestInstaller?: {
    distance: number;
    city?: string;
    state?: string;
  };
  clusterPreview?: {
    estimatedZips: number;
  };
}

/**
 * Check territory status for a ZIP code.
 *
 * Shared territories: always returns available=true for valid ZIPs.
 * Also reports how many installers already cover this ZIP so the
 * signup UI can show informational messaging.
 */
export async function checkTerritoryAvailability(
  zip: string,
  excludeInstallerId?: string
): Promise<TerritoryCheckResult> {
  const trimmed = postalKey(zip);

  if (!trimmed) {
    return { available: false, reason: INVALID_POSTAL_MESSAGE };
  }

  const zipInfo = zipcodes.lookup(trimmed);
  if (!zipInfo) {
    return { available: false, reason: "ZIP / postal code not found." };
  }

  const supabase = getServiceClient();

  let query = supabase
    .from("territory_zips")
    .select("installer_id")
    .eq("zip", trimmed);

  if (excludeInstallerId) {
    query = query.neq("installer_id", excludeInstallerId);
  }

  const { data: existing, error } = await query;

  if (error) {
    console.error("[Territory] DB query failed:", error);
    return {
      available: false,
      reason: "Unable to verify territory availability. Please try again.",
    };
  }

  const existingCount = existing?.length ?? 0;

  return {
    available: true,
    existingInstallerCount: existingCount,
    clusterPreview: {
      estimatedZips: areaZips(trimmed, DEFAULT_SERVICE_MILES).length,
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Manual ZIP Additions — installer-initiated, one at a time
//
// Lets an installer add a ZIP past their distance (e.g. a regular customer a
// little farther out). Bounded by the larger of their distance and their
// farthest delivery fee: a fee that reaches further already says they'll
// travel that far for the right price.
// ═══════════════════════════════════════════════════════════════════════════

export interface AddServiceZipResult {
  success: boolean;
  zip?: string;
  distance?: number;
  feeTierLabel?: string | null;
  zips_covered?: number;
  error?: string;
}

export async function addServiceZip(
  installerId: string,
  zip: string
): Promise<AddServiceZipResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, error: "Not authenticated." };
  if (user.id !== installerId) return { success: false, error: "Not authorized." };

  const trimmed = postalKey(zip);
  if (!trimmed) {
    return { success: false, error: INVALID_POSTAL_MESSAGE };
  }

  const zipInfo = zipcodes.lookup(trimmed);
  if (!zipInfo) {
    return { success: false, error: "ZIP / postal code not found." };
  }

  const supabase = getServiceClient();

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("service_zip, service_radius_miles, service_zips, delivery_fee_config")
    .eq("id", installerId)
    .single();

  if (!profileRow?.service_zip) {
    return { success: false, error: "Set your home base ZIP and service radius first." };
  }

  if (countryOfPostal(profileRow.service_zip) !== countryOfPostal(trimmed)) {
    return {
      success: false,
      error: "Service areas can't cross the US–Canada border — your payments, currency and taxes are tied to one country.",
    };
  }

  const currentZips: string[] = profileRow.service_zips ?? [];
  if (currentZips.includes(trimmed)) {
    return { success: false, error: `${trimmed} is already in your service area.` };
  }

  const distance = zipcodes.distance(profileRow.service_zip, trimmed);
  if (distance === null || distance === undefined) {
    return { success: false, error: "Could not calculate distance to that ZIP code." };
  }

  const baseRadius = profileRow.service_radius_miles ?? 25;

  const feeConfig = profileRow.delivery_fee_config as DeliveryFeeConfig | null;
  const enabledTiers = feeConfig?.enabled ? (feeConfig.tiers ?? []).filter((t) => t.enabled) : [];
  const maxTierMiles = enabledTiers.reduce((max, t) => Math.max(max, t.max_miles), 0);
  const maxAllowedRadius = Math.max(baseRadius, maxTierMiles);

  if (distance > maxAllowedRadius) {
    return {
      success: false,
      error: `${trimmed} is ${Math.round(distance)} miles away. Go farther than ${maxAllowedRadius} miles, or add a farther distance under Delivery, to cover it.`,
    };
  }

  const matchedTier = [...enabledTiers]
    .sort((a, b) => a.max_miles - b.max_miles)
    .find((t) => distance <= t.max_miles);

  const { error: insertError } = await supabase
    .from("territory_zips")
    .upsert(
      { zip: trimmed, installer_id: installerId, is_home_zip: false, is_manual: true },
      { onConflict: "zip,installer_id", ignoreDuplicates: true }
    );

  if (insertError) {
    console.error("[Territory] Failed to add manual ZIP:", insertError);
    return { success: false, error: "Failed to add ZIP code. Please try again." };
  }

  const updatedZips = [...currentZips, trimmed];

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ service_zips: updatedZips })
    .eq("id", installerId);

  if (updateError) {
    console.error("[Territory] Failed to sync service_zips after manual add:", updateError);
    return { success: false, error: "Failed to save ZIP code. Please try again." };
  }

  return {
    success: true,
    zip: trimmed,
    distance: Math.round(distance),
    feeTierLabel: matchedTier?.label ?? null,
    zips_covered: updatedZips.length,
  };
}

export interface RemoveServiceZipResult {
  success: boolean;
  zips_covered?: number;
  error?: string;
}

export async function removeServiceZip(
  installerId: string,
  zip: string
): Promise<RemoveServiceZipResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, error: "Not authenticated." };
  if (user.id !== installerId) return { success: false, error: "Not authorized." };

  const trimmed = postalKey(zip) ?? zip.trim();
  const supabase = getServiceClient();

  const { data: row } = await supabase
    .from("territory_zips")
    .select("is_home_zip")
    .eq("zip", trimmed)
    .eq("installer_id", installerId)
    .maybeSingle();

  if (row?.is_home_zip) {
    return { success: false, error: "Can't remove your home base ZIP — change it in Service Area settings instead." };
  }

  const { error: deleteError } = await supabase
    .from("territory_zips")
    .delete()
    .eq("zip", trimmed)
    .eq("installer_id", installerId);

  if (deleteError) {
    console.error("[Territory] Failed to remove manual ZIP:", deleteError);
    return { success: false, error: "Failed to remove ZIP code. Please try again." };
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("service_zips")
    .eq("id", installerId)
    .single();

  const updatedZips = (profileRow?.service_zips ?? []).filter((z: string) => z !== trimmed);

  await supabase.from("profiles").update({ service_zips: updatedZips }).eq("id", installerId);

  return { success: true, zips_covered: updatedZips.length };
}

export interface ManualServiceZip {
  zip: string;
  assigned_at: string;
}

/**
 * List the ZIPs an installer added individually (is_manual = true) —
 * separate from the auto-assigned cluster, for display/management in
 * the profile's Service Area section.
 */
export async function getManualServiceZips(installerId: string): Promise<ManualServiceZip[]> {
  const supabase = getServiceClient();

  const { data } = await supabase
    .from("territory_zips")
    .select("zip, assigned_at")
    .eq("installer_id", installerId)
    .eq("is_manual", true)
    .order("assigned_at", { ascending: false });

  return data ?? [];
}
