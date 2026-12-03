"use server";

// The Business Blueprint: claim it, check steps off, and the facts that
// check steps off by themselves (see src/lib/tote-blueprint.ts).

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { BLUEPRINT_FREE, BLUEPRINT_STEPS, type BlueprintFacts } from "@/lib/tote-blueprint";
import { subscriptionAllowsLive } from "@/lib/tote-business";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const db = () => getServiceClient();

const COLS =
  "id, plan, status, logo_url, service_zips, extras, legal_name, agreement_updated_at, payments_enabled, faqs, instagram_url, facebook_url, google_url, time_windows, totes_addon_status, realtor_gifts_opt_in, blueprint_claimed_at, blueprint_done";

async function mine() {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select(COLS).eq("owner_id", user.id).maybeSingle();
  return data;
}

export interface BlueprintState {
  claimedAt: string | null;
  checked: string[];
  facts: BlueprintFacts;
}

export async function getMyBlueprint(): Promise<BlueprintState | null> {
  const b = await mine();
  if (!b) return null;
  const head = { count: "exact" as const, head: true };
  const [{ count: bookings }, { count: reviews }, { count: codes }] = await Promise.all([
    db().from("tote_business_bookings").select("id", head).eq("business_id", b.id).neq("payment_status", "pending"),
    db().from("tote_business_reviews").select("id", head).eq("business_id", b.id),
    db().from("tote_business_discounts").select("id", head).eq("business_id", b.id),
  ]);
  const faqs = Array.isArray(b.faqs) ? b.faqs : [];
  return {
    claimedAt: (b.blueprint_claimed_at as string | null) ?? null,
    checked: (b.blueprint_done as string[] | null) ?? [],
    facts: {
      serviceArea: ((b.service_zips as string[] | null) ?? []).length > 0,
      extras: Array.isArray(b.extras) && b.extras.length > 0,
      discountCode: (codes ?? 0) > 0,
      partnerCodes: (codes ?? 0) >= 2,
      legalName: !!(b.legal_name as string | null)?.trim(),
      agreementSaved: !!b.agreement_updated_at,
      cardPayments: b.payments_enabled === true,
      brand: b.plan === "network" || !!b.logo_url,
      faqOrLinks: faqs.length > 0 || !!(b.instagram_url || b.facebook_url || b.google_url),
      timeWindows: ((b.time_windows as string[] | null) ?? []).length > 0,
      live: b.status === "live",
      firstBooking: (bookings ?? 0) > 0,
      googleProfile: !!b.google_url,
      instagram: !!b.instagram_url,
      firstReview: (reviews ?? 0) > 0,
      toteManager: subscriptionAllowsLive((b.totes_addon_status as string) ?? "none"),
      realtorGifts: b.realtor_gifts_opt_in === true,
    },
  };
}

/** Get the Blueprint. Free for now; paid later through checkout. */
export async function claimBlueprint(): Promise<Result<{ claimedAt: string }>> {
  const b = await mine();
  if (!b) return { ok: false, error: "Sign in to your rental business account." };
  if (b.blueprint_claimed_at) return { ok: true, claimedAt: b.blueprint_claimed_at as string };
  if (!BLUEPRINT_FREE) return { ok: false, error: "The Blueprint isn't free right now." };
  const claimedAt = new Date().toISOString();
  const { error } = await db().from("tote_businesses").update({ blueprint_claimed_at: claimedAt }).eq("id", b.id);
  if (error) return { ok: false, error: "Couldn't unlock it. Please try again." };
  return { ok: true, claimedAt };
}

/** Check a step off (or back on). Steps the dashboard checks itself can't be changed here. */
export async function setBlueprintStep(stepId: string, done: boolean): Promise<Result<{ checked: string[] }>> {
  const step = BLUEPRINT_STEPS.find((s) => s.id === stepId);
  if (!step || step.auto) return { ok: false, error: "That step checks itself off." };
  const b = await mine();
  if (!b || !b.blueprint_claimed_at) return { ok: false, error: "Unlock the Blueprint first." };
  const cur = new Set((b.blueprint_done as string[] | null) ?? []);
  if (done) cur.add(stepId);
  else cur.delete(stepId);
  const checked = [...cur].filter((id) => BLUEPRINT_STEPS.some((s) => s.id === id));
  const { error } = await db().from("tote_businesses").update({ blueprint_done: checked }).eq("id", b.id);
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, checked };
}
