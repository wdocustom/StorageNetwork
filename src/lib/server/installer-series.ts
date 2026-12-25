import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendSeriesEmail, type SeriesData, type SeriesStep } from "@/lib/emails/installerSeries";

/** What the installer series needs from profiles. */
export const SERIES_COLUMNS =
  "id, email, first_name, business_name, slug, stripe_account_id, stripe_details_submitted, stripe_subscription_id";

export interface SeriesProfile {
  id: string;
  email: string;
  first_name: string | null;
  business_name: string | null;
  slug: string | null;
  stripe_account_id: string | null;
  stripe_details_submitted: boolean | null;
  stripe_subscription_id: string | null;
}

/** An installer's facts for the series. Throws on a failed count, so no email goes out on a guess. */
export async function seriesData(db: SupabaseClient, p: SeriesProfile): Promise<SeriesData> {
  // Counted as checkout counts them (getCompletedJobCount in actions/payments.ts)
  const { count, error } = await db.from("leads").select("id", { count: "exact", head: true }).eq("installer_id", p.id).eq("deposit_paid", true);
  if (error) throw new Error(error.message);
  return {
    profileId: p.id,
    name: p.first_name?.trim() || p.business_name?.trim() || null,
    slug: p.slug,
    stripeConnected: Boolean(p.stripe_account_id && p.stripe_details_submitted),
    jobsBooked: count ?? 0,
    subscribed: Boolean(p.stripe_subscription_id),
  };
}

/** Whether they've sent a quote or had a customer. Until then a first job matters more than an add-on. */
export async function hasWork(db: SupabaseClient, installerId: string): Promise<boolean> {
  const { data, error } = await db.from("leads").select("id").eq("installer_id", installerId).limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/** One series email at a moment of its own (signing up, connecting Stripe). Never throws. */
export async function sendSeriesTo(db: SupabaseClient, step: SeriesStep, profileId: string, to?: string): Promise<void> {
  try {
    const { data, error } = await db.from("profiles").select(SERIES_COLUMNS).eq("id", profileId).maybeSingle();
    if (error || !data) throw new Error(error?.message ?? "profile not found");
    const p = data as unknown as SeriesProfile;
    const email = to || p.email;
    if (!email) throw new Error("no email address");
    const sent = await sendSeriesEmail(step, email, await seriesData(db, p));
    if (!sent.success) throw new Error(sent.error ?? "send failed");
  } catch (err) {
    console.error(`[InstallerSeries] "${step}" email to ${profileId} failed:`, err instanceof Error ? err.message : err);
  }
}
