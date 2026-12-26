"use server";

import { getServiceClient } from "@/lib/supabase-server";

const supabase = getServiceClient();

import type { InstallerPricing } from "@/types/viewModels";
import type { ServiceOffering } from "@/config/services";
import { recordAnonymousDemand } from "@/app/actions/demand-signals";
import { zipCache, installerCache } from "@/lib/cache";
import { postalKey, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";

export interface AvailabilityResult {
  available: boolean;
  installer_id: string | null;
  installer_name: string | null;
  installer_slug: string | null;
  installer_stripe_id: string | null;
  installer_avatar_url: string | null;
  installer_phone: string | null;
  installer_lead_time: number;
  installer_working_days: string[];
  installer_scheduling_enabled: boolean;
  installer_is_pro: boolean;
  installer_completed_jobs: number;
  installer_logo_url: string | null;
  installer_pricing: InstallerPricing | null;
  installer_services_config: ServiceOffering[] | null;
  /** "usd" | "cad" — prices on the design flow render in this currency. */
  installer_currency?: string;
  message: string;
}

const INSTALLER_SELECT =
  "id, business_name, slug, stripe_account_id, avatar_url, phone, lead_time_days, working_days, scheduling_enabled, max_monthly_leads, current_month_leads, leads_reset_at, is_pro, logo_url, pricing_config, services_config, active, is_suspended, completed_jobs, pro_trial_ends_at, stripe_subscription_id, currency";

/** Suspended by us, or closed by the installer in Settings */
const isClosed = (data: Record<string, unknown>) => data.is_suspended === true || data.active === false;

/**
 * Detect soft-lock state: trial expired but is_pro kept true for active jobs.
 * Soft-locked installers should not accept NEW bookings.
 */
function isSoftLocked(data: Record<string, unknown>): boolean {
  const trialEnd = data.pro_trial_ends_at as string | null;
  const hasSubscription = !!data.stripe_subscription_id;
  if (!trialEnd || hasSubscription) return false;
  return new Date() >= new Date(trialEnd);
}

function toResult(
  data: Record<string, unknown> | null,
  fallbackMsg: string
): AvailabilityResult {
  if (!data) {
    return {
      available: false,
      installer_id: null,
      installer_name: null,
      installer_slug: null,
      installer_stripe_id: null,
      installer_avatar_url: null,
      installer_phone: null,
      installer_lead_time: 5,
      installer_working_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      installer_scheduling_enabled: true,
      installer_is_pro: false,
      installer_completed_jobs: 0,
      installer_logo_url: null,
      installer_pricing: null,
      installer_services_config: null,
      message: fallbackMsg,
    };
  }

  const name = (data.business_name as string) ?? "A local installer";
  return {
    available: true,
    installer_currency: (data.currency as string | null) ?? "usd",
    installer_id: data.id as string,
    installer_name: name,
    installer_slug: (data.slug as string) ?? null,
    installer_stripe_id: (data.stripe_account_id as string) ?? null,
    installer_avatar_url: (data.avatar_url as string) ?? null,
    installer_phone: (data.phone as string) ?? null,
    installer_lead_time: (data.lead_time_days as number) ?? 5,
    installer_working_days:
      (data.working_days as string[]) ?? ["Mon", "Tue", "Wed", "Thu", "Fri"],
    installer_scheduling_enabled: (data.scheduling_enabled as boolean) ?? true,
    installer_is_pro: !!(data.is_pro),
    installer_completed_jobs: (data.completed_jobs as number) ?? 0,
    installer_logo_url: (data.logo_url as string) ?? null,
    installer_pricing: (data.pricing_config as InstallerPricing) ?? null,
    installer_services_config: (data.services_config as ServiceOffering[]) ?? null,
    message: `${name} serves your area.`,
  };
}

/**
 * Check if any installer covers the given ZIP code.
 * Uses service_zips array first, falls back to service_zip exact match.
 * Returns full installer context needed for booking flow.
 *
 * Tiered priority ranking (shared territories):
 * 1. is_pro DESC — Pro installers beat Basic
 * 2. completed_jobs DESC — experience wins
 * 3. current_month_leads ASC — fair monthly distribution
 *
 * The DB query is cached for 60s per ZIP to absorb viral traffic.
 * Lead-cap mutations still execute normally.
 */
export async function checkAvailability(
  zip: string
): Promise<AvailabilityResult> {
  const trimmed = postalKey(zip);
  if (!trimmed) {
    return toResult(null, INVALID_POSTAL_MESSAGE);
  }

  return zipCache.getOrFetch(`avail:${trimmed}`, async () => {
    try {
      // Primary: search the service_zips array (covers radius)
      // Tiered priority: is_pro DESC, completed_jobs DESC, current_month_leads ASC
      const { data: matches, error } = await supabase
        .from("profiles")
        .select(INSTALLER_SELECT)
        .contains("service_zips", [trimmed])
        .neq("active", false)
        .neq("is_suspended", true)
        .order("is_pro", { ascending: false, nullsFirst: false })
        .order("completed_jobs", { ascending: false, nullsFirst: false })
        .order("current_month_leads", { ascending: true, nullsFirst: true });

      if (!error && matches && matches.length > 0) {
        // Batch reset stale lead counters in one query (avoids N+1)
        const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
        const staleIds = matches
          .filter((inst) => inst.leads_reset_at && new Date(inst.leads_reset_at as string) < new Date(monthStart))
          .map((inst) => inst.id as string);

        if (staleIds.length > 0) {
          await supabase
            .from("profiles")
            .update({ current_month_leads: 0, leads_reset_at: monthStart })
            .in("id", staleIds);
          // Reflect reset in local objects
          for (const inst of matches) {
            if (staleIds.includes(inst.id as string)) {
              (inst as Record<string, unknown>).current_month_leads = 0;
            }
          }
        }

        // Find the first installer who isn't at capacity and isn't soft-locked
        for (const installer of matches) {
          if (isSoftLocked(installer as Record<string, unknown>)) continue;
          const currentLeads = (installer.current_month_leads as number) ?? 0;
          const maxLeads = (installer.max_monthly_leads as number) ?? 25;

          if (currentLeads < maxLeads) {
            return toResult(installer, "");
          }
        }
        // All installers at capacity
        return toResult(null, "All installers in this area are currently at capacity. Join the waitlist?");
      }

      // Fallback: exact match on service_zip (the installer's base ZIP)
      const { data: fallbackMatches, error: fbErr } = await supabase
        .from("profiles")
        .select(INSTALLER_SELECT)
        .eq("service_zip", trimmed)
        .neq("active", false)
        .neq("is_suspended", true)
        .order("is_pro", { ascending: false, nullsFirst: false })
        .order("completed_jobs", { ascending: false, nullsFirst: false })
        .order("current_month_leads", { ascending: true, nullsFirst: true });

      if (!fbErr && fallbackMatches && fallbackMatches.length > 0) {
        for (const installer of fallbackMatches) {
          if (isSoftLocked(installer as Record<string, unknown>)) continue;
          const currentLeads = (installer.current_month_leads as number) ?? 0;
          const maxLeads = (installer.max_monthly_leads as number) ?? 25;

          if (currentLeads < maxLeads) {
            return toResult(installer, "");
          }
        }
        return toResult(null, "All installers in this area are currently at capacity. Join the waitlist?");
      }

      recordAnonymousDemand(trimmed).catch(() => {});

      return toResult(
        null,
        "We aren\u2019t in this area yet. Join the waitlist?"
      );
    } catch {
      return toResult(null, "Unable to check availability. Please try again.");
    }
  }) as Promise<AvailabilityResult>;
}

/**
 * Re-route an out-of-area lead to the nearest local installer.
 * Used by the Network Referral Bounty system: when a customer uses
 * Installer A's link but enters a ZIP outside their radius, find the
 * best local Pro and return them so the lead can be handed off.
 *
 * Returns the local installer result (or unavailable if none found).
 */
export async function rerouteToLocalInstaller(
  customerZip: string,
  originalInstallerId: string
): Promise<AvailabilityResult> {
  const trimmed = postalKey(customerZip);
  if (!trimmed) {
    return toResult(null, INVALID_POSTAL_MESSAGE);
  }

  try {
    // Find installers covering this ZIP, excluding the original installer
    const { data: matches, error } = await supabase
      .from("profiles")
      .select(INSTALLER_SELECT)
      .contains("service_zips", [trimmed])
      .neq("id", originalInstallerId)
      .neq("active", false)
      .neq("is_suspended", true)
      .order("is_pro", { ascending: false, nullsFirst: false })
      .order("completed_jobs", { ascending: false, nullsFirst: false })
      .order("current_month_leads", { ascending: true, nullsFirst: true });

    if (!error && matches && matches.length > 0) {
      // Batch reset stale lead counters in one query (avoids N+1)
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const staleIds = matches
        .filter((inst) => inst.leads_reset_at && new Date(inst.leads_reset_at as string) < new Date(monthStart))
        .map((inst) => inst.id as string);

      if (staleIds.length > 0) {
        await supabase
          .from("profiles")
          .update({ current_month_leads: 0, leads_reset_at: monthStart })
          .in("id", staleIds);
        for (const inst of matches) {
          if (staleIds.includes(inst.id as string)) {
            (inst as Record<string, unknown>).current_month_leads = 0;
          }
        }
      }

      for (const installer of matches) {
        if (isSoftLocked(installer as Record<string, unknown>)) continue;
        const currentLeads = (installer.current_month_leads as number) ?? 0;
        const maxLeads = (installer.max_monthly_leads as number) ?? 25;

        if (currentLeads < maxLeads) {
          return toResult(installer, "");
        }
      }
      return toResult(null, "All installers in this area are currently at capacity.");
    }

    // Fallback: exact match on service_zip
    const { data: fallbackMatches, error: fbErr } = await supabase
      .from("profiles")
      .select(INSTALLER_SELECT)
      .eq("service_zip", trimmed)
      .neq("id", originalInstallerId)
      .neq("active", false)
      .neq("is_suspended", true)
      .order("is_pro", { ascending: false, nullsFirst: false })
      .order("completed_jobs", { ascending: false, nullsFirst: false })
      .order("current_month_leads", { ascending: true, nullsFirst: true });

    if (!fbErr && fallbackMatches && fallbackMatches.length > 0) {
      for (const installer of fallbackMatches) {
        if (isSoftLocked(installer as Record<string, unknown>)) continue;
        const currentLeads = (installer.current_month_leads as number) ?? 0;
        const maxLeads = (installer.max_monthly_leads as number) ?? 25;
        if (currentLeads < maxLeads) {
          return toResult(installer, "");
        }
      }
      return toResult(null, "All installers in this area are currently at capacity.");
    }

    return toResult(null, "No installer available in this area yet.");
  } catch {
    return toResult(null, "Unable to find a local installer.");
  }
}

/**
 * Fetch installer profile by ID (for URL param ?installer=xyz).
 * Cached for 60s to absorb viral traffic spikes.
 */
export async function getInstallerById(
  id: string
): Promise<AvailabilityResult> {
  if (!id) return toResult(null, "No installer specified.");

  return installerCache.getOrFetch(`id:${id}`, async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select(INSTALLER_SELECT)
        .eq("id", id)
        .maybeSingle();

      if (error || !data) {
        return toResult(null, "Installer not found.");
      }

      if (isClosed(data as Record<string, unknown>) || isSoftLocked(data as Record<string, unknown>)) {
        return toResult(null, "This installer is not currently active.");
      }

      return toResult(data, "");
    } catch {
      return toResult(null, "Unable to load installer profile.");
    }
  }) as Promise<AvailabilityResult>;
}

/**
 * Fetch installer profile by vanity slug (for URL param ?installer=slug).
 * Cached for 60s to absorb viral traffic spikes.
 */
export async function getInstallerBySlug(
  slug: string
): Promise<AvailabilityResult> {
  if (!slug) return toResult(null, "No installer specified.");

  return installerCache.getOrFetch(`slug:${slug.trim().toLowerCase()}`, async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select(INSTALLER_SELECT)
        .eq("slug", slug.trim().toLowerCase())
        .maybeSingle();

      if (error || !data) {
        // Fallback: try ref_slug for backward compat
        return getInstallerByRef(slug);
      }

      // Suspended, inactive, or soft-locked installers should not accept new leads
      if (data.is_pro === false || isClosed(data as Record<string, unknown>) || isSoftLocked(data as Record<string, unknown>)) {
        return toResult(null, "This installer is not currently active.");
      }

      return toResult(data, "");
    } catch {
      return toResult(null, "Unable to load installer profile.");
    }
  }) as Promise<AvailabilityResult>;
}

/**
 * Fetch installer profile by ref slug (for URL param ?ref=slug).
 * Cached for 60s to absorb viral traffic spikes.
 */
export async function getInstallerByRef(
  slug: string
): Promise<AvailabilityResult> {
  if (!slug) return toResult(null, "No installer specified.");

  return installerCache.getOrFetch(`ref:${slug.trim().toLowerCase()}`, async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select(INSTALLER_SELECT)
        .eq("ref_slug", slug.trim().toLowerCase())
        .maybeSingle();

      if (error || !data) {
        return toResult(null, "Installer not found.");
      }

      if (isClosed(data as Record<string, unknown>) || isSoftLocked(data as Record<string, unknown>)) {
        return toResult(null, "This installer is not currently active.");
      }

      return toResult(data, "");
    } catch {
      return toResult(null, "Unable to load installer profile.");
    }
  }) as Promise<AvailabilityResult>;
}
