"use server";

import { diyPlansEmailUrl } from "@/lib/emails/plansTemplates";
import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import zipcodes from "@/lib/zipcodes";
import { sendWaitlistAlert, sendWaitlistCustomerConfirmation } from "@/lib/email";
import { recordWaitlistDemand, activateDemandSignals } from "@/app/actions/demand-signals";
import {
  checkTerritoryAvailability,
  assignTerritoryCluster,
  releaseTerritoryCluster,
  expandTerritoryCluster,
} from "@/app/actions/territory";
import { parsePostalCode, postalKey, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";
import { currencyForCountry } from "@/lib/geo/currency";
import { sameCountryRadius } from "@/lib/geo/territory-tiers";
import { currencyForInstaller } from "@/lib/server/currency-lookup";

const supabase = getServiceClient();

export interface UpdateProfileInput {
  installer_id: string;
  business_name?: string;
  service_zip: string;
  service_radius_miles: number;
  service_settings?: Record<string, unknown>;
}

export interface UpdateProfileResult {
  success: boolean;
  zips_covered: number;
  /** The ZIPs that can book after the save */
  zips?: string[];
  error?: string;
}

/**
 * Update an installer's profile and auto-compute the service_zips
 * array using zipcodes.radius() based on their base ZIP and radius.
 */
export async function updateInstallerProfile(
  input: UpdateProfileInput
): Promise<UpdateProfileResult> {
  const { installer_id, service_radius_miles } = input;

  // Auth check: verify the caller is the installer being updated
  const user = await getAuthenticatedUser();
  if (!user) return { success: false, zips_covered: 0, error: "Not authenticated." };
  if (user.id !== installer_id) return { success: false, zips_covered: 0, error: "Not authorized." };

  // Validate the base ZIP / postal code
  const postal = parsePostalCode(input.service_zip);
  if (!postal) {
    return { success: false, zips_covered: 0, error: INVALID_POSTAL_MESSAGE };
  }
  const service_zip = postal.key;

  const zipInfo = zipcodes.lookup(service_zip);
  if (!zipInfo) {
    return { success: false, zips_covered: 0, error: "ZIP / postal code not found." };
  }

  // ── Fetch current profile to detect ZIP change ──
  const { data: currentProfile } = await supabase
    .from("profiles")
    .select("service_zip, country, stripe_account_id")
    .eq("id", installer_id)
    .single();

  // The home ZIP used to be editable on its own, which left the covered area
  // around the old one. So compare with the area's own home ZIP as well.
  const { data: homeRow } = await supabase
    .from("territory_zips")
    .select("zip")
    .eq("installer_id", installer_id)
    .eq("is_home_zip", true)
    .limit(1)
    .maybeSingle();
  const isZipChanging = currentProfile?.service_zip !== service_zip || (!!homeRow && homeRow.zip !== service_zip);

  // ── Country guard ──
  // A Stripe account's country is permanent, and every charge settles in its
  // currency. Once an installer has connected Stripe they can't move their
  // home base across the border; before that, the move just re-derives
  // country + currency.
  const currentCountry = (currentProfile?.country as string | null) ?? "US";
  const isCountryChanging = currentCountry !== postal.country;
  if (isCountryChanging && currentProfile?.stripe_account_id) {
    return {
      success: false,
      zips_covered: 0,
      error:
        "Your payout account is set up in a different country, so your home base can't move across the US–Canada border. Contact support to switch countries.",
    };
  }

  // ── Validate new ZIP exists (shared territories — no exclusivity block) ──
  if (isZipChanging) {
    const territoryCheck = await checkTerritoryAvailability(service_zip, installer_id);
    if (!territoryCheck.available) {
      return {
        success: false,
        zips_covered: 0,
        error: territoryCheck.reason || "Invalid ZIP code.",
      };
    }
  }

  // Clamp radius to reasonable bounds
  const radius = Math.max(1, Math.min(service_radius_miles, 85));

  // ── Handle territory cluster reassignment if ZIP changed ──
  let coveredZips: string[];

  if (isZipChanging) {
    // Release old cluster, then assign new one
    try {
      await releaseTerritoryCluster(installer_id);
    } catch (releaseErr) {
      console.error("[Installer] Failed to release old territory:", releaseErr);
      return {
        success: false,
        zips_covered: 0,
        error: "Failed to update territory. Please try again.",
      };
    }

    const clusterResult = await assignTerritoryCluster(installer_id, service_zip);
    if (!clusterResult.success) {
      // Re-claim old territory if new assignment failed
      if (currentProfile?.service_zip) {
        await assignTerritoryCluster(installer_id, currentProfile.service_zip).catch(() => {});
      }
      return {
        success: false,
        zips_covered: 0,
        error: clusterResult.error || "Failed to claim new territory. Your old territory has been restored.",
      };
    }

    coveredZips = clusterResult.assignedZips ?? [service_zip];
  } else {
    // ZIP didn't change — keep existing territory, just update other fields
    const { data: existingTerritory } = await supabase
      .from("territory_zips")
      .select("zip")
      .eq("installer_id", installer_id);

    coveredZips = existingTerritory?.map((r) => r.zip) ?? [];

    if (coveredZips.length <= 1) {
      // Incomplete cluster (only home ZIP or none) — expand territory
      // This heals profiles where onboarding partially failed or territory
      // was created before the cluster expansion system existed.
      try {
        const expanded = await expandTerritoryCluster(installer_id, service_zip);
        coveredZips = expanded.assignedZips;
      } catch {
        // Expansion failed — fall back to radius computation
        coveredZips = sameCountryRadius(service_zip, radius);
        if (coveredZips.length === 0) coveredZips = [service_zip];
      }
    }
  }

  const zipGeo = zipcodes.lookup(service_zip);

  const updateData: Record<string, unknown> = {
    service_zip,
    service_radius_miles: radius,
    service_zips: coveredZips,
    service_settings: input.service_settings ?? {},
    latitude: zipGeo?.latitude ?? null,
    longitude: zipGeo?.longitude ?? null,
    ...(isCountryChanging && {
      country: postal.country,
      currency: currencyForCountry(postal.country),
    }),
  };

  if (input.business_name !== undefined) {
    updateData.business_name = input.business_name;
  }

  const { error } = await supabase
    .from("profiles")
    .update(updateData)
    .eq("id", installer_id);

  if (error) {
    return {
      success: false,
      zips_covered: 0,
      error: "Failed to save profile. Please try again.",
    };
  }

  // Activate demand signals: email waitlisted customers in the new coverage area
  // Fire-and-forget — don't block the profile update response
  const installerName = input.business_name || "A local installer";
  activateDemandSignals(installer_id, coveredZips, installerName).catch((err) => {
    console.error("[Installer] Demand signal activation failed (non-fatal):", err);
  });

  return { success: true, zips_covered: coveredZips.length, zips: coveredZips };
}

// ═══════════════════════════════════════════════════════════════════════════
// Service Area Validation — checks if a customer ZIP is within an
// installer's service coverage. Used by submit-lead (server gate) and
// client-side real-time validation on booking forms.
// ═══════════════════════════════════════════════════════════════════════════

export interface ServiceAreaCheckResult {
  inArea: boolean;
  installerName?: string;
  serviceZip?: string;
  radiusMiles?: number;
  error?: string;
}

/**
 * Check if a customer ZIP code falls within an installer's service area.
 * Returns { inArea: true } if the ZIP is covered, or { inArea: false }
 * with the installer's base ZIP and radius for the error message.
 */
export async function validateServiceArea(
  installerId: string,
  customerZip: string
): Promise<ServiceAreaCheckResult> {
  if (!installerId || !customerZip) {
    return { inArea: true }; // No installer or no ZIP = skip validation
  }

  const trimmedZip = postalKey(customerZip);
  if (!trimmedZip) {
    return { inArea: false, error: INVALID_POSTAL_MESSAGE };
  }

  try {
    const { data: installer, error } = await supabase
      .from("profiles")
      .select("business_name, service_zip, service_radius_miles, service_zips")
      .eq("id", installerId)
      .single();

    if (error || !installer) {
      // If we can't find the installer, don't block the booking
      return { inArea: true };
    }

    const serviceZips = installer.service_zips as string[] | null;
    const baseZip = installer.service_zip as string | null;
    const radius = installer.service_radius_miles as number | null;
    const name = installer.business_name as string | null;

    // If the installer hasn't set up a service area, allow all ZIPs
    if (!serviceZips || serviceZips.length === 0) {
      return { inArea: true };
    }

    // Check if customer ZIP is in the service_zips array
    if (serviceZips.includes(trimmedZip)) {
      return { inArea: true };
    }

    return {
      inArea: false,
      installerName: name || undefined,
      serviceZip: baseZip || undefined,
      radiusMiles: radius || undefined,
    };
  } catch {
    // On error, don't block the booking
    return { inArea: true };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Waitlist — out-of-area customer requests notification to installer
// ═══════════════════════════════════════════════════════════════════════════

export interface WaitlistInput {
  installer_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone?: string;
  customer_zip: string;
  quote_data?: unknown[];
}

export async function submitWaitlistRequest(input: WaitlistInput): Promise<{
  success: boolean;
  error?: string;
}> {
  if (!input.customer_name?.trim() || !input.customer_email?.trim()) {
    return { success: false, error: "Name and email are required." };
  }
  const customerZipKey = postalKey(input.customer_zip);
  if (!customerZipKey) {
    return { success: false, error: INVALID_POSTAL_MESSAGE };
  }

  try {
    // Fetch installer info for the email
    const { data: installer } = await supabase
      .from("profiles")
      .select("email, business_name, service_radius_miles")
      .eq("id", input.installer_id)
      .single();

    if (!installer?.email) {
      return { success: false, error: "Installer not found." };
    }

    // Persist waitlist demand signal in DB (so we can activate later)
    await recordWaitlistDemand({
      zip: customerZipKey,
      customerName: input.customer_name.trim(),
      customerEmail: input.customer_email.trim(),
      customerPhone: input.customer_phone?.trim(),
      sourceInstallerId: input.installer_id,
      quoteData: input.quote_data,
    });

    // Send the waitlist email to the installer (existing behavior)
    await sendWaitlistAlert(installer.email, {
      installerName: installer.business_name || "Installer",
      customerName: input.customer_name.trim(),
      customerEmail: input.customer_email.trim(),
      customerPhone: input.customer_phone?.trim() || undefined,
      customerZip: input.customer_zip.trim(),
      radiusMiles: installer.service_radius_miles || undefined,
    });

    // Send the customer a waitlist confirmation email
    await sendWaitlistCustomerConfirmation(input.customer_email.trim(), {
      customerName: input.customer_name.trim(),
      installerBusinessName: installer.business_name || "Storage Network",
      zip: input.customer_zip.trim(),
      quoteData: input.quote_data as Array<{ desc?: string; cols?: number; rows?: number; price?: number }>,
      diyPlansUrl: diyPlansEmailUrl(input.quote_data, "waitlist_email"),
    }, await currencyForInstaller(input.installer_id)).catch((err) => {
      console.error("[Waitlist] Customer confirmation email failed (non-fatal):", err);
    });

    return { success: true };
  } catch (err) {
    console.error("[Waitlist] Failed to submit:", err);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
