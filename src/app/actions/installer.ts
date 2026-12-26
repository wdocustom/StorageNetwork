"use server";

import { diyPlansEmailUrl } from "@/lib/emails/plansTemplates";
import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import zipcodes from "@/lib/zipcodes";
import { sendWaitlistAlert, sendWaitlistCustomerConfirmation } from "@/lib/email";
import { recordWaitlistDemand, activateDemandSignals } from "@/app/actions/demand-signals";
import { invalidateInstallerCacheForUser } from "@/lib/cache";
import { saveServiceArea } from "@/lib/server/service-area";
import { areaZips } from "@/lib/geo/service-area";
import { parsePostalCode, postalKey, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";
import { currencyForCountry } from "@/lib/geo/currency";
import { currencyForInstaller } from "@/lib/server/currency-lookup";

const supabase = getServiceClient();

export interface UpdateProfileInput {
  installer_id: string;
  service_zip: string;
  service_radius_miles: number;
}

export interface UpdateProfileResult {
  success: boolean;
  zips_covered: number;
  /** The ZIPs that can book after the save */
  zips?: string[];
  /** The ones past their distance, added by hand */
  extras?: string[];
  error?: string;
}

/** How many ZIPs a distance would cover, shown while they move the slider. */
export async function countServiceArea(zip: string, miles: number): Promise<number | null> {
  const user = await getAuthenticatedUser();
  const key = postalKey(zip);
  if (!user || !key || !Number.isFinite(miles) || !zipcodes.lookup(key)) return null;
  return areaZips(key, miles).length;
}

/**
 * Save an installer's home ZIP and how far they'll go. Every ZIP within that
 * distance can book them.
 */
export async function updateInstallerProfile(
  input: UpdateProfileInput
): Promise<UpdateProfileResult> {
  const { installer_id, service_radius_miles } = input;
  const fail = (error: string): UpdateProfileResult => ({ success: false, zips_covered: 0, error });

  const user = await getAuthenticatedUser();
  if (!user) return fail("Not authenticated.");
  if (user.id !== installer_id) return fail("Not authorized.");
  if (!Number.isFinite(service_radius_miles)) return fail("Pick how far you'll go.");

  const postal = parsePostalCode(input.service_zip);
  if (!postal) return fail(INVALID_POSTAL_MESSAGE);
  const service_zip = postal.key;
  if (!zipcodes.lookup(service_zip)) return fail("ZIP / postal code not found.");

  const { data: before, error: readError } = await supabase
    .from("profiles")
    .select("service_zip, service_zips, country, stripe_account_id, business_name")
    .eq("id", installer_id)
    .single();
  if (readError || !before) return fail("Couldn't save your service area. Please try again.");

  // ── Country guard ──
  // A Stripe account's country is permanent, and every charge settles in its
  // currency. Once an installer has connected Stripe they can't move their
  // home base across the border; before that, the move just re-derives
  // country + currency.
  const isCountryChanging = ((before.country as string | null) ?? "US") !== postal.country;
  if (isCountryChanging && before.stripe_account_id) {
    return fail("Your payout account is set up in a different country, so your home base can't move across the US–Canada border. Contact support to switch countries.");
  }

  const saved = await saveServiceArea(supabase, installer_id, service_zip, service_radius_miles, {
    // Moving home starts the area over, extras included
    keepExtras: before.service_zip === service_zip,
    ...(isCountryChanging && {
      profile: { country: postal.country, currency: currencyForCountry(postal.country) },
    }),
  });
  if (!saved.ok) return fail(saved.error);

  // Tell people waiting in the ZIPs this just added. Don't hold up the save.
  const had = new Set((before.service_zips as string[] | null) ?? []);
  const added = saved.zips.filter((z) => !had.has(z));
  activateDemandSignals(installer_id, added, (before.business_name as string | null) || "A local installer").catch((err) => {
    console.error("[Installer] Demand signal activation failed (non-fatal):", err);
  });

  await invalidateInstallerCacheForUser(installer_id);
  return { success: true, zips_covered: saved.zips.length, zips: saved.zips, extras: saved.extras };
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
