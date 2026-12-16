"use server";

// The Business Blueprint: get it (free for tote rental businesses for a
// limited time, or $59 on its own), check steps off, and the facts that
// check steps off by themselves (see src/lib/tote-blueprint.ts).

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { siteConfig } from "@/config/site";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { createEmbeddedCheckoutSession } from "@/lib/stripe/embedded-checkout";
import { BLUEPRINT_CHECKOUT_TYPE, blueprintStripe, fulfilBlueprintCheckout, grantBlueprint } from "@/lib/server/tote-blueprints";
import {
  BLUEPRINT,
  BLUEPRINT_PRICE_CENTS,
  BLUEPRINT_STEPS,
  blueprintFreeForBusinesses,
  type BlueprintFacts,
  type BlueprintPlace,
} from "@/lib/tote-blueprint";
import { stateName, US_STATES } from "@/lib/tote-agreement";
import { toteManagerOn } from "@/lib/tote-business";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const db = () => getServiceClient();
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const BIZ_COLS =
  "id, plan, status, logo_url, service_zips, extras, legal_name, agreement_updated_at, payments_enabled, faqs, instagram_url, facebook_url, google_url, time_windows, totes_addon_status, network_id, realtor_gifts_opt_in, city, state";

async function myBusiness(userId: string) {
  const { data } = await db().from("tote_businesses").select(BIZ_COLS).eq("owner_id", userId).maybeSingle();
  return data;
}
async function myRow(userId: string) {
  const { data } = await db().from("tote_blueprints").select("user_id, done, city, state").eq("user_id", userId).maybeSingle();
  return data as { user_id: string; done: string[] | null; city: string | null; state: string | null } | null;
}

export interface BlueprintState {
  owned: boolean;
  checked: string[];
  /** What the dashboard knows; null without a business (every step is checked by hand) */
  facts: BlueprintFacts | null;
  place: BlueprintPlace;
  hasBusiness: boolean;
  /** A business can claim it free right now */
  freeNow: boolean;
  priceCents: number;
}

async function factsFor(b: NonNullable<Awaited<ReturnType<typeof myBusiness>>>): Promise<BlueprintFacts> {
  const head = { count: "exact" as const, head: true };
  const [{ count: bookings }, { count: reviews }, { count: codes }] = await Promise.all([
    db().from("tote_business_bookings").select("id", head).eq("business_id", b.id).neq("payment_status", "pending"),
    db().from("tote_business_reviews").select("id", head).eq("business_id", b.id),
    db().from("tote_business_discounts").select("id", head).eq("business_id", b.id),
  ]);
  const faqs = Array.isArray(b.faqs) ? b.faqs : [];
  return {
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
    toteManager: toteManagerOn(b as { totes_addon_status: string | null; network_id: string | null }),
    realtorGifts: b.realtor_gifts_opt_in === true,
  };
}

/**
 * The signed-in person's Blueprint. `sessionId` is the Checkout session from
 * the return page: a paid one is recorded before answering.
 */
export async function getMyBlueprint(sessionId?: string | null): Promise<BlueprintState | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  let row = await myRow(user.id);
  if (!row && sessionId) {
    const ok = await fulfilBlueprintCheckout(sessionId, user.id).catch((err) => {
      console.error("[Blueprint] return-page fulfilment failed:", err);
      return false;
    });
    if (ok) row = await myRow(user.id);
  }
  const b = await myBusiness(user.id);
  return {
    owned: !!row,
    checked: (row?.done ?? []).filter((id) => BLUEPRINT_STEPS.some((s) => s.id === id)),
    facts: b ? await factsFor(b) : null,
    // The business's own city and state win; buyers without one set theirs.
    place: {
      city: ((b?.city as string | null) || row?.city || null)?.trim() || null,
      state: stateName((b?.state as string | null) || row?.state || null),
    },
    hasBusiness: !!b,
    freeNow: !!b && blueprintFreeForBusinesses(),
    priceCents: BLUEPRINT_PRICE_CENTS,
  };
}

/** A tote rental business claims it free (until the offer ends). */
export async function claimBlueprint(): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  if (await myRow(user.id)) return { ok: true };
  if (!(await myBusiness(user.id))) return { ok: false, error: "The free Blueprint is for tote rental businesses." };
  if (!blueprintFreeForBusinesses()) return { ok: false, error: "The free offer has ended." };
  return (await grantBlueprint(user.id, { source: "free" })) ? { ok: true } : { ok: false, error: "Couldn't unlock it. Please try again." };
}

async function limit(action: string, n: number): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window: "1 h", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

/** Buying it signed out: make the account first. The page signs in, then checks out. */
export async function createBlueprintAccount(input: { name: string; email: string; password: string }): Promise<Result> {
  const limited = await limit("blueprint-account", 5);
  if (limited) return { ok: false, error: limited };
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = (input.email ?? "").trim().toLowerCase();
  if (!name) return { ok: false, error: "Enter your name." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email." };
  if (!input.password || input.password.length < 8) return { ok: false, error: "Use a password of at least 8 characters." };
  if (getBlockedEmailDomain(email)) return { ok: false, error: "Please use a real business or personal email address." };
  const { data: auth, error } = await db().auth.admin.createUser({ email, password: input.password, email_confirm: true });
  if (error || !auth.user) {
    if (error?.message?.includes("already been registered")) return { ok: false, error: "You already have an account. Sign in to buy." };
    return { ok: false, error: "Couldn't create your account. Please try again." };
  }
  const [first, ...rest] = name.split(" ");
  const { error: profileError } = await db().from("profiles").upsert({ id: auth.user.id, first_name: first, last_name: rest.join(" ") });
  if (profileError) {
    console.error("[Blueprint] profile insert failed:", profileError.message);
    await db().auth.admin.deleteUser(auth.user.id);
    return { ok: false, error: "Couldn't create your account. Please try again." };
  }
  return { ok: true };
}

/** Pay for it: an embedded Checkout session for the signed-in person. */
export async function startBlueprintCheckout(): Promise<Result<{ clientSecret: string } | { owned: true }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  if (await myRow(user.id)) return { ok: true, owned: true };
  const limited = await limit("blueprint-checkout", 10);
  if (limited) return { ok: false, error: limited };
  const hasBusiness = !!(await myBusiness(user.id));
  const back = hasBusiness ? "/rentals/dashboard?tab=blueprint&" : "/blueprint/play?";
  try {
    const session = await createEmbeddedCheckoutSession(blueprintStripe(), {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: BLUEPRINT_PRICE_CENTS,
            product_data: {
              name: "The Business Blueprint",
              description: `The interactive playbook for starting and growing a tote rental business: ${BLUEPRINT.length} levels, ${BLUEPRINT_STEPS.length} steps.`,
            },
          },
        },
      ],
      customer_email: user.email ?? undefined,
      client_reference_id: user.id,
      metadata: { type: BLUEPRINT_CHECKOUT_TYPE, user_id: user.id },
      payment_intent_data: { metadata: { type: BLUEPRINT_CHECKOUT_TYPE, user_id: user.id } },
      custom_text: {
        submit: { message: "Instant access as soon as payment is confirmed, so all sales are final and no refunds are given." },
      },
      success_url: `${siteConfig.baseUrl}${back}session_id={CHECKOUT_SESSION_ID}`,
    });
    if (!session.client_secret) return { ok: false, error: "Couldn't start checkout. Please try again." };
    return { ok: true, clientSecret: session.client_secret };
  } catch (err) {
    console.error("[Blueprint] checkout failed:", err);
    return { ok: false, error: "Couldn't start checkout. Please try again." };
  }
}

/** Check a step off (or back on). With a business, steps the dashboard sees can't be changed here. */
export async function setBlueprintStep(stepId: string, done: boolean): Promise<Result<{ checked: string[] }>> {
  const step = BLUEPRINT_STEPS.find((s) => s.id === stepId);
  if (!step) return { ok: false, error: "Something went wrong." };
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const row = await myRow(user.id);
  if (!row) return { ok: false, error: "Unlock the Blueprint first." };
  if (step.auto && (await myBusiness(user.id))) return { ok: false, error: "That step checks itself off." };
  const cur = new Set(row.done ?? []);
  if (done) cur.add(stepId);
  else cur.delete(stepId);
  const checked = [...cur].filter((id) => BLUEPRINT_STEPS.some((s) => s.id === id));
  const { error } = await db().from("tote_blueprints").update({ done: checked }).eq("user_id", user.id);
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, checked };
}

/** Where they're starting, for local links (buyers without a business). */
export async function setBlueprintPlace(input: { city: string; state: string }): Promise<Result<{ place: BlueprintPlace }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const city = (input.city ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const state = (input.state ?? "").trim().toUpperCase();
  if (!city) return { ok: false, error: "Enter your city." };
  if (!US_STATES[state]) return { ok: false, error: "Pick your state." };
  const { error } = await db().from("tote_blueprints").update({ city, state }).eq("user_id", user.id);
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, place: { city, state: stateName(state) } };
}
