"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental businesses — signup, the owner's dashboard, and the public
// storefront (see src/lib/tote-business.ts and migration 171).
// ═══════════════════════════════════════════════════════════════════════════

import { isInstaller } from "@/lib/account-home";
import type { PlanBill } from "@/lib/plan-bill";
import { BILL_COLUMNS, planBill, type BillRow } from "@/lib/server/plan-bill";
import { dressSample, lookFor, type SiteLook } from "@/lib/site-look";
import { readMerch, type ToteMerch } from "@/lib/tote-merch";
import { distanceFeeFor, distanceFeeLabel, distanceFeeSummary, readDistanceFees, normalizeDistanceFees, type ToteDistanceFee } from "@/lib/tote-distance-fees";
import { after } from "next/server";
import { ensurePackDetails } from "@/lib/server/pack-details";
import { claimServiceZips, clampRadius, takenNote, zipsInRadius } from "@/lib/server/tote-zip-claims";
import { PAYDOWN_COLUMNS, paydownShareFor, paydownStatus, reversePaydown, type PaydownBiz } from "@/lib/server/tote-paydown";
import { introSpotTaken, introSpotsLeft } from "@/lib/server/intro-spots";
import { withoutWww } from "@/lib/site-domain";
import { storefrontReturnBase } from "@/lib/server/storefront-base";
import { forgetSiteDomain } from "@/lib/server/site-domains";
import { isStorefrontPreview, storefrontPreviewUrl } from "@/lib/server/storefront-preview";
import { claimPackForBusiness, packSignup, type PackSignup } from "@/lib/server/lead-packs";
import { recordBusinessStep } from "@/lib/server/rentals-funnel";
import { cookies, headers } from "next/headers";
import { getAuthenticatedUser } from "@/lib/auth";
import { getClientIp } from "@/lib/request-meta";
import { askEarlyPickup, gearToBuy } from "@/lib/server/tote-gear";
import { normalizeExtras, priceBooking, readExtras, type ToteExtra } from "@/lib/tote-extras";
import { defaultFaqs, normalizeFaqs, readFaqs, socialUrl, storefrontFaqs, type Faq } from "@/lib/tote-storefront-info";
import { CODE_RE, cleanCode, discountCents, discountLabel, discountProblem, normalizeWindows, type ToteDiscount } from "@/lib/tote-discounts";
import { classifySource, type BookingSource, type SourceTouch } from "@/lib/booking-source";
import { buildAgreement, resolveTerms, validSignature, type AgreementDoc, type AgreementTerms } from "@/lib/tote-agreement";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { emailBookingReady, emailCustomerStatus, emailNeedsApproval, emailNewBooking, emailToteBusinessWelcome, emailToteMessage } from "@/lib/server/tote-business-emails";
import { pushToToteOwner } from "@/lib/server/push";
import { bookingPush, isTotePushKind, messagePush, TOTE_PUSH_KINDS, type TotePushKind } from "@/lib/tote-push";
import { bookingStripe, businessStripeAccount, finalizeToteBookingPayment } from "@/lib/server/tote-booking-payments";
import { introCoupon } from "@/lib/server/tote-business-billing";
import { sendReviewRequestOnce } from "@/lib/server/tote-reviews";
import { closeRentalMove, hasToteLabels } from "@/lib/server/tote-moves";
import { endChanges } from "@/lib/server/tote-changes";
import { CHANGE_COLUMNS, type ToteChange } from "@/lib/tote-changes";
import { announceToteBusiness } from "@/lib/server/indexnow";
import Stripe from "stripe";
import zipcodes from "@/lib/zipcodes";
import { cityPagesForZips, type CityPageLink } from "@/lib/server/tote-rental-cities";
import { normalizeWeekdays, type BlockedRange } from "@/lib/tote-schedule";
import { addDays, checkBookingDates } from "@/lib/tote-move-details";
import { stripeConfig } from "@/lib/stripe/http";
import {
  NEXT_BOOKING_STATUSES,
  STARTER_PACKAGES,
  TOTE_BUSINESS_PLANS,
  planPriceCents,
  TOTE_BUSINESS_ROOT_DOMAIN,
  displayName,
  introEndsFrom,
  PLAN_FIRST,
  subscriptionAllowsLive,
  maxIncludesPlan,
  toteManagerOn,
  billingAllowsLive,
  validPaydownPercent,
  type ToteBilling,
  type ToteBusinessPlan,
  TOTE_BUSINESS_LIMITS,
  formatCents,
  normalizeTiers,
  slugProblem,
  storefrontUrl,
  isDemoSlug,
  readSignupStage,
  type BookingStatus,
  type PricingTier,
} from "@/lib/tote-business";
import { collectibleNetworkCutCents, networkCutCents, type NetworkCutType } from "@/lib/tote-network";
import { recordOwedCut, voidBookingCuts } from "@/lib/server/tote-networks";

const db = () => getServiceClient();
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── Types ────────────────────────────────────────────────────────────────

export interface ToteBusiness {
  id: string;
  plan: ToteBusinessPlan;
  website_url: string | null;
  name: string;
  slug: string;
  tagline: string | null;
  logo_url: string | null;
  brand_color: string;
  contact_email: string | null;
  contact_phone: string | null;
  city: string | null;
  state: string | null;
  service_zips: string[];
  /** Delivery charges by distance, closest first */
  distance_fees: ToteDistanceFee[];
  home_zip: string | null;
  service_radius_miles: number;
  payments_enabled: boolean;
  gift_tote_stock: number;
  gift_capacity: number;
  min_notice_days: number;
  /** Totes the business can rent out at once (overbooking protection); null: not tracked */
  rental_tote_stock: number | null;
  /** Dollies it can rent out at once; null: not tracked */
  rental_dolly_stock: number | null;
  /** Email customers about an early pickup on its own when a nearby booking is short */
  auto_early_pickup?: boolean;
  status: "draft" | "live";
  subscription_status: string;
  billing: ToteBilling;
  realtor_gifts_opt_in: boolean;
  show_reviews: boolean;
  /** Registered business name for the rental agreement (falls back to name) */
  legal_name: string | null;
  /** County for the agreement's governing-law clause */
  legal_county: string | null;
  /** Fees and policy filled into the agreement (missing keys: defaults) */
  agreement_terms: Partial<AgreementTerms>;
  agreement_updated_at: string | null;
  created_at: string;
  /** Add-ons customers can pick at checkout */
  extras: ToteExtra[];
  /** Delivery/pickup time windows customers pick from ("8–11 AM"); none: any time */
  time_windows: string[];
  /** Weekdays (0 Sun – 6 Sat) it doesn't deliver or pick up */
  closed_weekdays: number[];
  /** An installer on the $59 installer rate */
  installer_rate: boolean;
  /** Moves to the installer rate on this date (after intro months) */
  installer_rate_from: string | null;
  /** Share of each card booking that pays toward the plan (null = off) */
  paydown_percent: number | null;
  instagram_url: string | null;
  facebook_url: string | null;
  /** Their Google Business profile (reviews) */
  google_url: string | null;
  /** Their own FAQ */
  faqs: Faq[];
  /** 50% off until then (null: no intro offer) */
  intro_ends_at: string | null;
  /** When monthly billing last started */
  billing_changed_at: string | null;
  /** Unlocked the Business Blueprint */
  blueprint_claimed_at: string | null;
  /** Also show the FAQ we write from their terms */
  faq_defaults: boolean;
  /** A location in a parent company's network (its brand comes from the parent) */
  network_id: string | null;
  network_location: string | null;
  network_cut_type: NetworkCutType;
  network_cut_value: number;
  /** The parent pays this location's Storage Network plan */
  network_covers_plan: boolean;
  /** MAX with Marketing (it includes the plan, see maxIncludesPlan) */
  max_marketing_status: string | null;
  max_only: boolean | null;
  /** Their site's look (read with readLook/lookFor, src/lib/site-look.ts) */
  look?: unknown;
  /** Their own domain, once it's connected (src/lib/site-domain.ts) */
  custom_domain?: string | null;
}

export interface ToteBusinessPackage {
  id: string;
  name: string;
  description: string | null;
  tote_count: number;
  /** Dollies that come with it */
  dolly_count: number;
  pricing_tiers: PricingTier[];
  active: boolean;
  /** What's included, one line each ("2 dollies", "Delivery & pickup") */
  features: string[];
  /** Shown as "Most popular" */
  featured: boolean;
}

export interface ToteBusinessBooking {
  id: string;
  package_name: string;
  tote_count: number;
  /** Dollies it takes (package plus extras) */
  dolly_count?: number;
  duration_days: number;
  price_cents: number;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  /** Move details: empty until the customer adds them (after booking) */
  delivery_address: string | null;
  delivery_zip: string | null;
  delivery_date: string | null;
  pickup_date: string | null;
  notes: string | null;
  status: BookingStatus;
  payment_status: "unpaid" | "pending" | "paid" | "refunded";
  /** Pay-down: the share of this booking that went toward the operator's plan, 0 otherwise */
  platform_fee_cents: number;
  /** The customer said their totes are packed and ready */
  pickup_requested_at: string | null;
  /** The customer's private link (booking page, signed agreement) */
  access_token: string;
  /** Who signed the rental agreement, and when (older bookings: none) */
  agreement_signed_name: string | null;
  agreement_signed_at: string | null;
  /** Extras added at checkout (price_cents already includes them) */
  extras: { id?: string; name: string; unit_cents: number; qty: number }[];
  /** Picked up from somewhere other than the delivery address */
  pickup_address: string | null;
  pickup_zip: string | null;
  delivery_window: string | null;
  pickup_window: string | null;
  /** Discount code used, and what it took off (price_cents is after it) */
  discount_code: string | null;
  discount_cents: number;
  created_at: string;
  /** When it was picked up / cancelled */
  returned_at?: string | null;
  /** When we emailed them to ask if they're ready early */
  early_pickup_asked_at?: string | null;
  cancelled_at?: string | null;
  /** Asked for dates when the business was short on totes: waits for the owner's OK */
  needs_approval_at?: string | null;
  approved_at?: string | null;
  /** Booked by the owner from the dashboard (a phone call) */
  entered_by_owner?: boolean;
  /** The customer was emailed a link to sign and pay */
  pay_requested_at?: string | null;
  /** What they asked to change: waiting on the owner, or said yes to and not paid yet */
  changes?: ToteChange[];
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const BUSINESS_COLUMNS =
  "merch, distance_fees, paydown_percent, id, plan, website_url, name, slug, tagline, logo_url, brand_color, contact_email, contact_phone, city, state, service_zips, home_zip, service_radius_miles, payments_enabled, gift_tote_stock, gift_capacity, min_notice_days, rental_tote_stock, rental_dolly_stock, auto_early_pickup, status, subscription_status, billing, realtor_gifts_opt_in, show_reviews, legal_name, legal_county, agreement_terms, agreement_updated_at, created_at, extras, time_windows, instagram_url, facebook_url, google_url, faqs, faq_defaults, intro_ends_at, billing_changed_at, blueprint_claimed_at, closed_weekdays, installer_rate, installer_rate_from, network_id, network_location, network_cut_type, network_cut_value, network_covers_plan, max_marketing_status, max_only, look, custom_domain";
const PACKAGE_COLUMNS = "id, name, description, tote_count, dolly_count, pricing_tiers, active, features, featured";

async function limit(action: string, n: number, window: "1 h" | "60 s", identify: "ip" | "user-or-ip"): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window, identify });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

const appUrl = async () => (await import("@/lib/url-helper")).getAppUrl();

async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const { data } = await db().from("tote_businesses").select("id").eq("slug", slug).maybeSingle();
  return !!data && data.id !== exceptId;
}

async function seedStarterPackages(businessId: string) {
  await db()
    .from("tote_business_packages")
    .insert(STARTER_PACKAGES.map((p, i) => ({ ...p, business_id: businessId, sort_order: i })));
}

/** Is this subdomain free (for the signup / profile form's live check)? */
export async function checkToteBusinessSlug(slug: string): Promise<{ ok: boolean; error?: string }> {
  const s = (slug ?? "").trim().toLowerCase();
  const problem = slugProblem(s);
  if (problem) return { ok: false, error: problem };
  const user = await getAuthenticatedUser();
  const mine = user ? (await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle()).data?.id : undefined;
  if (await slugTaken(s, mine)) return { ok: false, error: "That subdomain is taken." };
  return { ok: true };
}

// ── Signup ───────────────────────────────────────────────────────────────

/**
 * Signup's page is cached for everyone, so it asks this on load: signed in
 * (skip the account fields) and already running a business (go to the
 * dashboard).
 */
export async function getJoinState(): Promise<{ signedIn: boolean; hasBusiness: boolean; installer: boolean }> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return { signedIn: false, hasBusiness: false, installer: false };
  const [{ data }, { data: profile }] = await Promise.all([
    db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle(),
    db().from("profiles").select("slug, service_zip").eq("id", user.id).maybeSingle(),
  ]);
  // Installers have their own way in, at the installer rate (/dashboard/tote-rentals)
  return { signedIn: true, hasBusiness: !!data, installer: !!profile && isInstaller(profile) };
}

/** What a lead pack fills in at signup (/rentals/join?pack=<token>); null when it can't be used. */
export async function getPackSignup(token: string): Promise<PackSignup | null> {
  if (await limit("pack-signup", 60, "1 h", "ip")) return null;
  // Read the rest of their website while they fill in the form
  after(() => ensurePackDetails(String(token ?? ""), "full").catch(() => null));
  return packSignup(String(token ?? "")).catch(() => null);
}

/**
 * New tote rental business. Signed out: creates the account (email +
 * password). Signed in (e.g. an installer adding a rental business):
 * attaches the business to the current account.
 */
export async function onboardToteBusiness(input: {
  plan: ToteBusinessPlan;
  businessName: string;
  slug: string;
  ownerName?: string;
  email?: string;
  password?: string;
  city?: string;
  state?: string;
  /** "Where are you today?" */
  stage?: string | null;
  /** Lead pack they came from: its brand, packages and partners carry over */
  packToken?: string | null;
}): Promise<Result<{ redirectUrl: string }>> {
  const limited = await limit("onboard-tote-business", 5, "1 h", "ip");
  if (limited) return { ok: false, error: limited };

  const plan: ToteBusinessPlan = input.plan === "network" ? "network" : "own_brand";
  const city = (input.city ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const state = (input.state ?? "").trim().slice(0, 30);
  if (plan === "network" && (!city || !state)) return { ok: false, error: "Enter your city and state: your site is named after your city." };
  // City sites don't show a business name; keep one for invoices and emails.
  const name =
    (input.businessName ?? "").replace(/\s+/g, " ").trim().slice(0, 80) ||
    (plan === "network" ? (input.ownerName ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || `Storage Network ${city}` : "");
  const slug = (input.slug ?? "").trim().toLowerCase();
  if (!name) return { ok: false, error: "Enter your business name." };
  const problem = slugProblem(slug);
  if (problem) return { ok: false, error: problem };
  if (await slugTaken(slug)) return { ok: false, error: "That subdomain is taken. Try another." };

  const supabase = db();
  let userId: string;
  let ownerEmail: string;
  let created = false;
  const current = await getAuthenticatedUser();
  if (current) {
    userId = current.id;
    ownerEmail = (current.email ?? "").toLowerCase();
    const { data: existing } = await supabase.from("tote_businesses").select("id").eq("owner_id", userId).maybeSingle();
    if (existing) return { ok: true, redirectUrl: "/rentals/dashboard" };
  } else {
    const email = (input.email ?? "").trim().toLowerCase();
    const ownerName = (input.ownerName ?? "").replace(/\s+/g, " ").trim();
    if (!ownerName) return { ok: false, error: "Enter your name." };
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email." };
    if (!input.password || input.password.length < 8) return { ok: false, error: "Use a password of at least 8 characters." };
    if (getBlockedEmailDomain(email)) return { ok: false, error: "Please use a real business or personal email address." };

    const { data: auth, error } = await supabase.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error || !auth.user) {
      if (error?.message?.includes("already been registered")) {
        return { ok: false, error: "An account with this email already exists. Sign in first, then add your business." };
      }
      return { ok: false, error: error?.message ?? "Signup failed. Please try again." };
    }
    userId = auth.user.id;
    ownerEmail = email;
    created = true;
    const [first, ...rest] = ownerName.split(" ");
    const { error: profileError } = await supabase
      .from("profiles")
      .upsert({ id: userId, first_name: first, last_name: rest.join(" "), business_name: name, is_tote_business: true });
    if (profileError) {
      console.error("[ToteBusiness] profile insert failed:", profileError.message);
      await supabase.auth.admin.deleteUser(userId);
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }
  }

  if (!created) await supabase.from("profiles").update({ is_tote_business: true }).eq("id", userId);
  // A builder (installer) already has a service area: start from it.
  const builderArea = created ? null : await builderServiceArea(userId);

  // The intro offer, while spots are left (INTRO_SPOTS)
  const introOpen = (await introSpotsLeft()) > 0;

  const { data: biz, error: bizError } = await supabase
    .from("tote_businesses")
    .insert({
      owner_id: userId,
      plan,
      name,
      slug,
      contact_email: ownerEmail || null,
      intro_ends_at: introOpen ? introEndsFrom(new Date()).toISOString() : null,
      city: city || null,
      state: state || null,
      ...(builderArea
        ? { home_zip: builderArea.homeZip, service_radius_miles: builderArea.radius, service_zips: zipsInRadius(builderArea.homeZip, builderArea.radius) }
        : {}),
    })
    .select("id")
    .single();
  if (bizError || !biz) {
    console.error("[ToteBusiness] business insert failed:", bizError?.message);
    if (created) await supabase.auth.admin.deleteUser(userId);
    return {
      ok: false,
      error: bizError?.code === "23505" ? "That subdomain was just taken. Try another." : "We couldn't create your business. Please try again.",
    };
  }
  if (introOpen) introSpotTaken();
  if (builderArea) await claimServiceZips(biz.id as string, slug, zipsInRadius(builderArea.homeZip, builderArea.radius)).catch((e) => console.error("[ToteBusiness] zip claim failed:", e));
  // From a lead pack: its packages, colors and partners. Otherwise the starter packages.
  const fromPack = input.packToken
    ? await claimPackForBusiness(String(input.packToken), biz.id as string).catch((e) => (console.error("[ToteBusiness] pack carry-over failed:", e), false))
    : false;
  if (!fromPack) await seedStarterPackages(biz.id as string);
  // Setup emails start for this business (days 1, 3 and 7 until it goes live)
  const { error: setupError } = await supabase.from("tote_businesses").update({ signup_stage: readSignupStage(input.stage), setup_email_step: 0 }).eq("id", biz.id);
  if (setupError) console.error("[ToteBusiness] setup emails not started:", setupError.message);
  await recordBusinessStep(biz.id as string, "business_created", { source: input.packToken ? "leads" : "", detail: plan });
  // Bought the Blueprint before starting the business: the dashboard knows.
  const { data: owned } = await supabase.from("tote_blueprints").select("created_at").eq("user_id", userId).maybeSingle();
  if (owned) await supabase.from("tote_businesses").update({ blueprint_claimed_at: owned.created_at }).eq("id", biz.id);
  if (ownerEmail) {
    const ownerFirstName = (input.ownerName ?? "").trim().split(/\s+/)[0] || null;
    await emailToteBusinessWelcome(ownerEmail, {
      name,
      slug,
      plan,
      city: city || null,
      ownerFirstName,
      previewUrl: storefrontPreviewUrl(await appUrl(), { id: biz.id as string, slug }),
      fromPack,
    }).catch((err: unknown) =>
      console.error("[ToteBusiness] welcome email failed:", err),
    );
  }
  return { ok: true, redirectUrl: "/rentals/dashboard" };
}

// ── Installers: tote rentals at the installer rate ───────────────────────

/** A free subdomain from a name: "Omaha Shelf Co" → "omaha-shelf-co", then -2, -3… */
async function freeSlug(name: string): Promise<string | null> {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 34)
    .replace(/-+$/g, "");
  const root = base.length >= 3 ? base : `totes-${base || "rentals"}`;
  for (let i = 1; i <= 30; i++) {
    const slug = i === 1 ? root : `${root}-${i}`;
    if (!slugProblem(slug) && !(await slugTaken(slug))) return slug;
  }
  return null;
}

/**
 * An installer opens tote rentals: their tote rental business is set up from
 * their installer profile (name, service area, gift stock) at the installer
 * rate and opted into realtor gift jobs. Like any rental business they build
 * and preview it free; going live starts the $59/month plan (and gift jobs).
 */
export async function unlockInstallerToteRentals(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const limited = await limit("installer-tote-unlock", 10, "1 h", "user-or-ip");
  if (limited) return { ok: false, error: limited };
  const area = await builderServiceArea(user.id);
  if (!area) return { ok: false, error: "Set your service area in your installer settings first." };

  const supabase = db();
  const columns = "id, plan, name, city, slug, subscription_status, stripe_customer_id, contact_email, billing, status, billing_changed_at, intro_ends_at, installer_rate";
  const { data: existing } = await supabase.from("tote_businesses").select(columns).eq("owner_id", user.id).maybeSingle();
  let biz = existing as Record<string, unknown> | null;
  if (biz && subscriptionAllowsLive(biz.subscription_status as string)) return { ok: true, url: "/rentals/dashboard" };

  if (biz) {
    // A rental business they set up but never paid for: bill it at the installer rate.
    const { data } = await supabase.from("tote_businesses").update({ installer_rate: true, intro_ends_at: null, billing: "monthly", updated_at: new Date().toISOString() }).eq("id", biz.id as string).select(columns).single();
    biz = data as Record<string, unknown> | null;
  } else {
    const { data: profile } = await supabase
      .from("profiles")
      .select("first_name, last_name, business_name, email, tote_fulfillment_stock, tote_fulfillment_capacity")
      .eq("id", user.id)
      .maybeSingle();
    const name =
      ((profile?.business_name as string | null) ?? "").replace(/\s+/g, " ").trim().slice(0, 80) ||
      [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim().slice(0, 80) ||
      "My tote rentals";
    const slug = await freeSlug(name);
    if (!slug) return { ok: false, error: "We couldn't pick a subdomain for you. Please contact support." };
    const place = zipcodes.lookup(area.homeZip);
    const { data, error } = await supabase
      .from("tote_businesses")
      .insert({
        owner_id: user.id,
        plan: "own_brand",
        name,
        slug,
        contact_email: ((profile?.email as string | null) || user.email || "").toLowerCase() || null,
        city: place?.city ?? null,
        state: place?.state ?? null,
        home_zip: area.homeZip,
        service_radius_miles: area.radius,
        service_zips: zipsInRadius(area.homeZip, area.radius),
        installer_rate: true,
        // Their realtor gift jobs come with them
        realtor_gifts_opt_in: true,
        gift_tote_stock: Math.max(0, Number(profile?.tote_fulfillment_stock ?? 0)),
        gift_capacity: Math.min(100, Math.max(1, Number(profile?.tote_fulfillment_capacity ?? 3))),
        // Setup emails, like any new rental business (days 1, 3 and 7 until it goes live)
        setup_email_step: 0,
      })
      .select(columns)
      .single();
    if (error || !data) {
      console.error("[ToteBusiness] installer business insert failed:", error?.message);
      return { ok: false, error: "We couldn't set up your tote rentals. Please try again." };
    }
    biz = data as Record<string, unknown>;
    await claimServiceZips(biz.id as string, slug, zipsInRadius(area.homeZip, area.radius)).catch((e) => console.error("[ToteBusiness] zip claim failed:", e));
    await supabase.from("profiles").update({ is_tote_business: true }).eq("id", user.id);
    await seedStarterPackages(biz.id as string);
    await recordBusinessStep(biz.id as string, "business_created", { source: "installer", detail: "own_brand" });
    if (biz.contact_email) {
      await emailToteBusinessWelcome(biz.contact_email as string, {
        name,
        slug,
        plan: "own_brand",
        city: place?.city ?? null,
        ownerFirstName: (profile?.first_name as string | null) ?? null,
        previewUrl: storefrontPreviewUrl(await appUrl(), { id: biz.id as string, slug }),
        installer: true,
      }).catch((err: unknown) => console.error("[ToteBusiness] welcome email failed:", err));
    }
  }
  if (!biz) return { ok: false, error: "We couldn't set up your tote rentals. Please try again." };
  return { ok: true, url: "/rentals/dashboard" };
}

// ── Owner: business ──────────────────────────────────────────────────────

async function myBusinessId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle();
  return (data?.id as string) ?? null;
}

export async function getMyToteBusiness(): Promise<ToteBusiness | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select(BUSINESS_COLUMNS).eq("owner_id", user.id).maybeSingle();
  return (data as ToteBusiness) ?? null;
}

/** The /tote-rentals city pages the owner's service area puts them on. */
export async function getMyCityPages(): Promise<CityPageLink[]> {
  const biz = await getMyToteBusiness();
  if (!biz) return [];
  return cityPagesForZips(biz.service_zips ?? [], biz.home_zip);
}

export async function updateToteBusiness(input: {
  name: string;
  slug: string;
  tagline: string;
  logoUrl: string;
  brandColor: string;
  contactEmail: string;
  contactPhone: string;
  city: string;
  state: string;
  minNoticeDays: number;
  websiteUrl?: string;
  /** Totes it owns for rent; null or omitted: not tracked */
  rentalToteStock?: number | null;
  rentalDollyStock?: number | null;
}): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };

  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return { ok: false, error: "Enter your business name." };
  const slug = (input.slug ?? "").trim().toLowerCase();
  const problem = slugProblem(slug);
  if (problem) return { ok: false, error: problem };
  if (await slugTaken(slug, id)) return { ok: false, error: "That subdomain is taken." };
  const brandColor = /^#[0-9a-f]{6}$/i.test(input.brandColor) ? input.brandColor.toUpperCase() : null;
  if (!brandColor) return { ok: false, error: "Pick a brand color." };
  const logoUrl = (input.logoUrl ?? "").trim();
  if (logoUrl && !/^https:\/\/\S+$/i.test(logoUrl)) return { ok: false, error: "The logo link must start with https://" };
  const websiteUrl = (input.websiteUrl ?? "").trim();
  if (websiteUrl && !/^https?:\/\/[^\s/]+\.\S+$/i.test(websiteUrl)) return { ok: false, error: "Enter your website as https://…" };
  const contactEmail = (input.contactEmail ?? "").trim().toLowerCase();
  if (contactEmail && !EMAIL_RE.test(contactEmail)) return { ok: false, error: "Enter a valid contact email." };
  const { data: cur } = await db().from("tote_businesses").select("plan, network_id, name, logo_url, brand_color, website_url").eq("id", id).single();
  // A network location's name, logo, color and website are the parent's.
  const branded = cur?.network_id
    ? { name: cur.name as string, logo_url: cur.logo_url as string | null, website_url: cur.website_url as string | null, brand_color: cur.brand_color as string }
    : null;
  if (cur?.plan === "network" && (!(input.city ?? "").trim() || !(input.state ?? "").trim())) {
    return { ok: false, error: "City sites need a city and state." };
  }
  const notice = Math.round(Number(input.minNoticeDays));
  if (!(notice >= 0 && notice <= 30)) return { ok: false, error: "Notice must be 0–30 days." };
  const stock = input.rentalToteStock === null || input.rentalToteStock === undefined ? null : Math.round(Number(input.rentalToteStock));
  if (stock !== null && !(stock >= 1 && stock <= 100000)) return { ok: false, error: "Totes you own must be 1–100,000, or blank." };
  const dollyStock = input.rentalDollyStock === null || input.rentalDollyStock === undefined ? null : Math.round(Number(input.rentalDollyStock));
  if (dollyStock !== null && !(dollyStock >= 0 && dollyStock <= 100000)) return { ok: false, error: "Dollies you own must be 0–100,000, or blank." };

  const { data, error } = await db()
    .from("tote_businesses")
    .update({
      name,
      slug,
      tagline: (input.tagline ?? "").trim().slice(0, 140) || null,
      logo_url: logoUrl || null,
      website_url: websiteUrl || null,
      brand_color: brandColor,
      contact_email: contactEmail || null,
      contact_phone: (input.contactPhone ?? "").trim().slice(0, 30) || null,
      city: (input.city ?? "").trim().slice(0, 60) || null,
      state: (input.state ?? "").trim().slice(0, 30) || null,
      min_notice_days: notice,
      ...(input.rentalToteStock !== undefined ? { rental_tote_stock: stock } : {}),
      ...(input.rentalDollyStock !== undefined ? { rental_dolly_stock: dollyStock } : {}),
      ...(branded ?? {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) {
    return { ok: false, error: error?.code === "23505" ? "That subdomain is taken." : "Couldn't save. Please try again." };
  }
  announceToteBusiness(id);
  // Their domain opens the site by its subdomain: look the new one up
  await forgetSiteDomain((data as unknown as ToteBusiness).custom_domain);
  return { ok: true, business: data as ToteBusiness };
}

/** Publish or unpublish the storefront. Live needs a contact email and an active package. */
export async function setToteBusinessLive(live: boolean): Promise<Result<{ status: "draft" | "live" }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (live) {
    const { data: biz } = await db().from("tote_businesses").select("contact_email, subscription_status").eq("id", id).single();
    if (!biz) return { ok: false, error: "Sign in to your rental business account." };
    if (!subscriptionAllowsLive((biz.subscription_status as string) ?? "none")) {
      return { ok: false, error: PLAN_FIRST };
    }
    if (!biz?.contact_email) return { ok: false, error: "Add a contact email first: booking requests go there." };
    const { count } = await db()
      .from("tote_business_packages")
      .select("id", { count: "exact", head: true })
      .eq("business_id", id)
      .eq("active", true);
    if (!count) return { ok: false, error: "Add at least one active package first." };
  }
  const status = live ? "live" : "draft";
  await db().from("tote_businesses").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  // New on the city pages and its profile: tell search engines
  if (live) {
    announceToteBusiness(id);
    await recordBusinessStep(id, "went_live");
  }
  return { ok: true, status };
}

// ── Owner: packages ──────────────────────────────────────────────────────

export async function listMyPackages(): Promise<ToteBusinessPackage[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db().from("tote_business_packages").select(PACKAGE_COLUMNS).eq("business_id", id).order("sort_order");
  return (data ?? []) as ToteBusinessPackage[];
}

/** Replace the whole package list (the editor saves it as one). Existing ids are updated, missing ones removed. */
export async function saveMyPackages(
  packages: { id?: string; name: string; description?: string; tote_count: number; dolly_count?: number; pricing_tiers: PricingTier[]; active: boolean; features?: string[]; featured?: boolean }[],
): Promise<Result<{ packages: ToteBusinessPackage[] }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (!Array.isArray(packages) || packages.length > TOTE_BUSINESS_LIMITS.maxPackages) {
    return { ok: false, error: `Up to ${TOTE_BUSINESS_LIMITS.maxPackages} packages.` };
  }
  const rows = [];
  let featuredTaken = false;
  for (const [i, p] of packages.entries()) {
    const name = (p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) return { ok: false, error: `Package ${i + 1} needs a name.` };
    const totes = Math.round(Number(p.tote_count));
    if (!(totes >= 1 && totes <= TOTE_BUSINESS_LIMITS.maxToteCount)) return { ok: false, error: `${name}: totes must be 1–${TOTE_BUSINESS_LIMITS.maxToteCount}.` };
    const dollies = Math.round(Number(p.dolly_count ?? 0));
    if (!(dollies >= 0 && dollies <= 100)) return { ok: false, error: `${name}: dollies must be 0–100.` };
    const tiers = normalizeTiers(p.pricing_tiers);
    if (!tiers) return { ok: false, error: `${name}: each rental length needs a different number of days (1–${TOTE_BUSINESS_LIMITS.maxDurationDays}) and a price.` };
    rows.push({
      id: p.id,
      business_id: id,
      name,
      description: (p.description ?? "").trim().slice(0, 140) || null,
      tote_count: totes,
      dolly_count: dollies,
      pricing_tiers: tiers,
      active: p.active !== false,
      features: (Array.isArray(p.features) ? p.features : [])
        .map((f) => String(f ?? "").replace(/\s+/g, " ").trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 8),
      // One "Most popular" at most: the first one marked
      featured: p.featured === true && !featuredTaken ? (featuredTaken = true) : false,
      sort_order: i,
      updated_at: new Date().toISOString(),
    });
  }

  const supabase = db();
  const { data: existing } = await supabase.from("tote_business_packages").select("id").eq("business_id", id);
  const existingIds = new Set((existing ?? []).map((r) => r.id as string));
  const keep = rows.filter((r) => r.id && existingIds.has(r.id));
  const add = rows.filter((r) => !r.id || !existingIds.has(r.id)).map(({ id: _drop, ...r }) => r);
  const remove = [...existingIds].filter((x) => !keep.some((r) => r.id === x));

  for (const r of keep) {
    const { error } = await supabase.from("tote_business_packages").update(r).eq("id", r.id!).eq("business_id", id);
    if (error) return { ok: false, error: "Couldn't save packages. Please try again." };
  }
  if (add.length) {
    const { error } = await supabase.from("tote_business_packages").insert(add);
    if (error) return { ok: false, error: "Couldn't save packages. Please try again." };
  }
  if (remove.length) await supabase.from("tote_business_packages").delete().in("id", remove).eq("business_id", id);

  // They've set their own prices: ours were examples
  const { data: pre } = await supabase.from("tote_businesses").select("prefilled").eq("id", id).maybeSingle();
  if ((pre?.prefilled as { samplePrices?: boolean } | null)?.samplePrices) await supabase.from("tote_businesses").update({ prefilled: { ...(pre!.prefilled as object), samplePrices: false } }).eq("id", id);

  // A live storefront needs something to book.
  if (!rows.some((r) => r.active)) {
    await supabase.from("tote_businesses").update({ status: "draft" }).eq("id", id);
  }
  announceToteBusiness(id);
  return { ok: true, packages: await listMyPackages() };
}

// ── Owner: bookings ──────────────────────────────────────────────────────

// ── Checkout extras ──────────────────────────────────────────────────────

/** The owner checked what we filled in (or closed the card) */
export async function markPrefilledSeen(): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { data } = await db().from("tote_businesses").select("prefilled").eq("id", id).maybeSingle();
  if (data?.prefilled) await db().from("tote_businesses").update({ prefilled: { ...(data.prefilled as object), seen: true } }).eq("id", id);
  return { ok: true };
}

/** Save the add-ons customers can pick at checkout. */
export async function saveMyExtras(extras: Partial<ToteExtra>[]): Promise<Result<{ extras: ToteExtra[] }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const checked = normalizeExtras(extras);
  if (!checked.ok) return checked;
  const { error } = await db().from("tote_businesses").update({ extras: checked.extras, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save extras. Please try again." };
  return { ok: true, extras: checked.extras };
}

// ── Storefront: links + FAQ ──────────────────────────────────────────────

export async function saveMyStorefrontInfo(input: {
  instagram: string;
  facebook: string;
  google: string;
  faqs: Faq[];
  faqDefaults: boolean;
}): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const ig = socialUrl("instagram", input.instagram);
  if (ig === null) return { ok: false, error: "Use your Instagram handle (@yourname) or link." };
  const fb = socialUrl("facebook", input.facebook);
  if (fb === null) return { ok: false, error: "Use your Facebook page link." };
  const g = socialUrl("google", input.google);
  if (g === null) return { ok: false, error: "Use the link to your Google Business profile (Google Maps or g.page)." };
  const faqs = normalizeFaqs(input.faqs);
  if (!faqs.ok) return faqs;
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ instagram_url: ig || null, facebook_url: fb || null, google_url: g || null, faqs: faqs.faqs, faq_defaults: input.faqDefaults !== false, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
  announceToteBusiness(id);
  return { ok: true, business: data as unknown as ToteBusiness };
}

/** The storefront's contact form: saved, and emailed to the business. */
export async function sendToteMessage(input: { slug: string; name: string; email: string; phone?: string; body: string; website?: string }): Promise<Result> {
  // Bots fill in the hidden field; tell them it worked.
  if ((input.website ?? "").trim()) return { ok: true };
  const limited = await limit("tote-contact", 5, "1 h", "ip");
  if (limited) return { ok: false, error: limited };
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = (input.email ?? "").trim().toLowerCase();
  const phone = (input.phone ?? "").trim().slice(0, 30);
  const body = (input.body ?? "").trim().slice(0, 2000);
  if (!name) return { ok: false, error: "Enter your name." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email so they can reply." };
  if (getBlockedEmailDomain(email)) return { ok: false, error: "Use a permanent email address so they can reply." };
  if (body.length < 2) return { ok: false, error: "Write your question." };
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("id, plan, name, city, status, contact_email")
    .eq("slug", (input.slug ?? "").toLowerCase())
    .maybeSingle();
  if (!biz || biz.status !== "live") return { ok: false, error: "This business isn't taking messages right now." };
  const { error } = await db().from("tote_business_messages").insert({ business_id: biz.id, name, email, phone: phone || null, body });
  if (error) return { ok: false, error: "Couldn't send. Please try again." };
  await pushToToteOwner(biz.id as string, "message", { ...messagePush({ name, body }), url: "/rentals/dashboard", tag: `tote-message-${Date.now()}` });
  if (biz.contact_email) {
    await emailToteMessage({ name: displayName(biz), contact_email: biz.contact_email as string }, { name, email, phone, body }).catch((err: unknown) =>
      console.error("[ToteBusiness] contact email failed:", err),
    );
  }
  return { ok: true };
}

// ── Notifications: which kinds the owner turned off ──────────────────────

export async function getMyTotePushMuted(): Promise<TotePushKind[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db().from("tote_businesses").select("push_muted").eq("id", id).maybeSingle();
  return ((data?.push_muted ?? []) as string[]).filter(isTotePushKind);
}

export async function setMyTotePushOn(kind: TotePushKind, on: boolean): Promise<Result<{ muted: TotePushKind[] }>> {
  if (!isTotePushKind(kind)) return { ok: false, error: "Unknown notification." };
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const current = await getMyTotePushMuted();
  // Kept in the list's order
  const muted = TOTE_PUSH_KINDS.map((k) => k.kind).filter((k) => (k === kind ? !on : current.includes(k)));
  const { error } = await db().from("tote_businesses").update({ push_muted: muted }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, muted };
}

// ── Time windows + discount codes ────────────────────────────────────────

/** Save the delivery/pickup windows customers choose from (none: any time). */
export async function saveMyTimeWindows(windows: string[]): Promise<Result<{ windows: string[] }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const checked = normalizeWindows(windows);
  if (!checked.ok) return checked;
  const { error } = await db().from("tote_businesses").update({ time_windows: checked.windows, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save time windows. Please try again." };
  announceToteBusiness(id);
  return { ok: true, windows: checked.windows };
}

const DISCOUNT_COLUMNS = "id, code, percent_off, amount_off_cents, max_uses, expires_on, active";

/** Bookings that used a code: finished checkouts that weren't cancelled. */
async function discountUses(businessId: string, codes: string[]): Promise<Record<string, number>> {
  if (!codes.length) return {};
  const { data } = await db()
    .from("tote_business_bookings")
    .select("discount_code")
    .eq("business_id", businessId)
    .in("discount_code", codes)
    .neq("payment_status", "pending")
    .neq("status", "cancelled")
    .limit(10000);
  const out: Record<string, number> = {};
  for (const r of data ?? []) out[r.discount_code as string] = (out[r.discount_code as string] ?? 0) + 1;
  return out;
}

export async function listMyDiscounts(): Promise<ToteDiscount[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db().from("tote_business_discounts").select(DISCOUNT_COLUMNS).eq("business_id", id).order("created_at", { ascending: false }).limit(100);
  const list = (data ?? []) as ToteDiscount[];
  const uses = await discountUses(id, list.map((d) => d.code));
  return list.map((d) => ({ ...d, uses: uses[d.code] ?? 0 }));
}

/** Create a code, or edit one (by id). */
export async function saveMyDiscount(input: {
  id?: string;
  code: string;
  kind: "percent" | "amount";
  value: number;
  maxUses?: number | null;
  expiresOn?: string | null;
}): Promise<Result<{ discount: ToteDiscount }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const code = cleanCode(input.code);
  if (!CODE_RE.test(code)) return { ok: false, error: "Codes are 3–30 letters, numbers or dashes." };
  const value = Math.round(Number(input.value));
  let percent: number | null = null;
  let amount: number | null = null;
  if (input.kind === "percent") {
    if (!(value >= 1 && value <= 100)) return { ok: false, error: "Percent off is 1–100." };
    percent = value;
  } else {
    if (!(value >= 1 && value <= 1_000_000)) return { ok: false, error: "Enter how much it takes off." };
    amount = value;
  }
  const maxUses = input.maxUses === null || input.maxUses === undefined || String(input.maxUses) === "" ? null : Math.round(Number(input.maxUses));
  if (maxUses !== null && !(maxUses >= 1 && maxUses <= 100_000)) return { ok: false, error: "Uses is a number from 1 up, or blank for no limit." };
  const expires = input.expiresOn ? String(input.expiresOn) : null;
  if (expires && !DATE_RE.test(expires)) return { ok: false, error: "Pick a valid end date." };
  const row = { business_id: id, code, percent_off: percent, amount_off_cents: amount, max_uses: maxUses, expires_on: expires };
  const q = input.id
    ? db().from("tote_business_discounts").update(row).eq("id", input.id).eq("business_id", id)
    : db().from("tote_business_discounts").insert(row);
  const { data, error } = await q.select(DISCOUNT_COLUMNS).single();
  if (error?.code === "23505") return { ok: false, error: `You already have a ${code} code.` };
  if (error || !data) return { ok: false, error: "Couldn't save the code. Please try again." };
  const uses = await discountUses(id, [code]);
  return { ok: true, discount: { ...(data as ToteDiscount), uses: uses[code] ?? 0 } };
}

export async function setMyDiscountActive(discountId: string, active: boolean): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { error } = await db().from("tote_business_discounts").update({ active }).eq("id", discountId).eq("business_id", id);
  if (error) return { ok: false, error: "Couldn't update the code. Please try again." };
  return { ok: true };
}

export async function deleteMyDiscount(discountId: string): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { error } = await db().from("tote_business_discounts").delete().eq("id", discountId).eq("business_id", id);
  if (error) return { ok: false, error: "Couldn't delete the code. Please try again." };
  return { ok: true };
}

/** A code a customer typed, if this business has it and it's usable today. */
async function usableDiscount(businessId: string, raw: string): Promise<Result<{ discount: ToteDiscount }>> {
  const code = cleanCode(raw);
  if (!CODE_RE.test(code)) return { ok: false, error: "That code doesn't work." };
  const { data } = await db().from("tote_business_discounts").select(DISCOUNT_COLUMNS).eq("business_id", businessId).eq("code", code).maybeSingle();
  if (!data) return { ok: false, error: "That code doesn't work." };
  const d = data as ToteDiscount;
  const uses = d.max_uses !== null ? ((await discountUses(businessId, [code]))[code] ?? 0) : 0;
  const problem = discountProblem(d, uses, new Date().toISOString().slice(0, 10));
  return problem ? { ok: false, error: problem } : { ok: true, discount: d };
}

/** The storefront's "Apply" button. The server re-checks it at booking. */
export async function checkToteDiscount(
  slug: string,
  code: string,
): Promise<Result<{ code: string; label: string; percent_off: number | null; amount_off_cents: number | null }>> {
  const limited = await limit("tote-discount-check", 20, "1 h", "ip");
  if (limited) return { ok: false, error: limited };
  const { data: biz } = await db().from("tote_businesses").select("id").eq("slug", (slug ?? "").toLowerCase()).maybeSingle();
  if (!biz) return { ok: false, error: "That code doesn't work." };
  const r = await usableDiscount(biz.id as string, code);
  if (!r.ok) return r;
  const d = r.discount;
  return { ok: true, code: d.code, label: discountLabel(d), percent_off: d.percent_off, amount_off_cents: d.amount_off_cents };
}

// ── Booking source ───────────────────────────────────────────────────────

/** The channel a booking came from, for the network dashboard's traffic sources. */
async function bookingSource(touch: SourceTouch | null | undefined, networkId: string | null, slug: string): Promise<{ source: BookingSource; source_detail: string | null }> {
  const { data: net } = networkId ? await db().from("tote_networks").select("website_url").eq("id", networkId).maybeSingle() : { data: null };
  const { data: biz } = await db().from("tote_businesses").select("custom_domain").eq("slug", slug).maybeSingle();
  const domain = (biz?.custom_domain as string | null) ?? null;
  const own = [new URL(storefrontUrl(slug)).hostname, ...(domain ? [domain, withoutWww(domain)] : [])];
  const { source, detail } = classifySource(touch && typeof touch === "object" ? touch : null, { networkSite: (net?.website_url as string | null) ?? null, ownHosts: own });
  return { source, source_detail: detail };
}

// ── Rental agreement ─────────────────────────────────────────────────────

/** A business's rental agreement as it stands now: the template with their details and terms. */
async function currentAgreement(businessId: string): Promise<AgreementDoc | null> {
  const { data: b } = await db()
    .from("tote_businesses")
    .select("plan, name, city, state, legal_name, legal_county, contact_email, contact_phone, payments_enabled, totes_addon_status, network_id, agreement_terms, agreement_updated_at, created_at")
    .eq("id", businessId)
    .maybeSingle();
  if (!b) return null;
  // A network location: the parent's own terms, if it wrote any, apply first.
  const { data: net } = b.network_id
    ? await db().from("tote_networks").select("name, terms").eq("id", b.network_id as string).maybeSingle()
    : { data: null };
  return buildAgreement(
    {
      legalName: ((b.legal_name as string | null) ?? "").trim() || (b.name as string),
      dba: displayName(b as { plan: ToteBusinessPlan; name: string; city: string | null }),
      state: b.state as string | null,
      county: b.legal_county as string | null,
      email: b.contact_email as string | null,
      phone: b.contact_phone as string | null,
      cardOnFile: b.payments_enabled === true,
      tracksTotes: toteManagerOn(b as { totes_addon_status: string | null; network_id: string | null }),
      effectiveDate: ((b.agreement_updated_at as string | null) ?? (b.created_at as string)).slice(0, 10),
      network: net ? { name: net.name as string, terms: (net.terms as string | null) ?? null } : null,
    },
    resolveTerms(b.agreement_terms),
  );
}

/** Save the details and terms that fill in the business's rental agreement. */
export async function updateToteAgreement(input: {
  legalName: string;
  county: string;
  terms: Partial<Record<keyof AgreementTerms, number | null>>;
}): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const legalName = (input.legalName ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (legalName && legalName.length < 2) return { ok: false, error: "Enter your registered business name." };
  const county = (input.county ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const raw = input.terms ?? {};
  // Out-of-range numbers fall back to the defaults; say so rather than save a surprise.
  const terms = resolveTerms(raw);
  for (const [k, v] of Object.entries(raw)) {
    if (v !== null && v !== undefined && terms[k as keyof AgreementTerms] !== Math.round(Number(v))) {
      return { ok: false, error: "One of the fees or policy numbers is out of range." };
    }
  }
  const { data, error } = await db()
    .from("tote_businesses")
    .update({
      legal_name: legalName || null,
      legal_county: county || null,
      agreement_terms: terms,
      agreement_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, business: data as ToteBusiness };
}

export async function listMyBookings(): Promise<ToteBusinessBooking[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db()
    .from("tote_business_bookings")
    .select(
      "id, package_name, tote_count, dolly_count, duration_days, price_cents, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, status, payment_status, platform_fee_cents, pickup_requested_at, access_token, agreement_signed_name, agreement_signed_at, extras, pickup_address, pickup_zip, delivery_window, pickup_window, discount_code, discount_cents, created_at, returned_at, cancelled_at, needs_approval_at, approved_at, entered_by_owner, pay_requested_at, early_pickup_asked_at",
    )
    .eq("business_id", id)
    // A checkout the customer never finished isn't a booking.
    .neq("payment_status", "pending")
    .order("delivery_date", { ascending: true })
    .limit(500);
  const { data: changes } = await db()
    .from("tote_booking_changes")
    .select(`booking_id, ${CHANGE_COLUMNS}`)
    .eq("business_id", id)
    .or("status.eq.open,payment.eq.due")
    .order("created_at")
    .limit(500);
  const by = new Map<string, ToteChange[]>();
  for (const c of (changes ?? []) as unknown as (ToteChange & { booking_id: string })[]) by.set(c.booking_id, [...(by.get(c.booking_id) ?? []), c]);
  return ((data ?? []) as ToteBusinessBooking[]).map((b) => (by.has(b.id) ? { ...b, changes: by.get(b.id) } : b));
}

export async function setBookingStatus(
  bookingId: string,
  next: BookingStatus,
  /** skipScan: the owner chose to deliver before every tote was scanned (totes not labeled yet) */
  opts: { skipScan?: boolean } = {},
): Promise<Result<{ status: BookingStatus }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const supabase = db();
  const { data: b } = await supabase
    .from("tote_business_bookings")
    .select("status, payment_status, stripe_payment_intent_id, platform_fee_cents, network_collected_cents, access_token, agreement_signed_name, customer_name, customer_email, package_name, tote_count, delivery_date, delivery_address, pickup_date, delivery_window, pickup_window, pickup_address, pickup_zip, pickup_requested_at, needs_approval_at, approved_at, pay_requested_at")
    .eq("id", bookingId)
    .eq("business_id", id)
    .maybeSingle();
  if (!b) return { ok: false, error: "Booking not found." };
  const current = b.status as BookingStatus;
  // The customer says they're packed before it was marked delivered: the
  // totes are plainly with them, so picking up records the delivery too.
  const pickupSkipsDelivery = next === "returned" && current === "confirmed" && !!b.pickup_requested_at;
  // With the tote manager on and QR-labeled totes, an order goes out once
  // every tote it needs is scanned onto it (or the owner chose to go anyway,
  // with totes still unlabeled). No labeled totes yet: nothing to scan.
  const { data: addon } = await supabase.from("tote_businesses").select("totes_addon_status, network_id").eq("id", id).single();
  const tracksTotes = !!addon && toteManagerOn(addon as { totes_addon_status: string | null; network_id: string | null });
  if (next === "delivered" && tracksTotes && !opts.skipScan && NEXT_BOOKING_STATUSES[current].includes(next)) {
    const { count: labeled } = await supabase.from("totes").select("id", { count: "exact", head: true }).eq("business_id", id).neq("status", "retired").eq("is_seed", false);
    const { count } = await supabase.from("totes").select("id", { count: "exact", head: true }).eq("booking_id", bookingId).neq("status", "retired");
    if ((labeled ?? 0) > 0 && (count ?? 0) < (b.tote_count as number)) {
      return { ok: false, error: `Only ${count ?? 0} of ${b.tote_count} totes are scanned onto this order.` };
    }
  }
  // Cancelling a paid booking refunds it in full, from the business's Stripe balance.
  let refunded = false;
  if (next === "cancelled" && b.payment_status === "paid" && NEXT_BOOKING_STATUSES[current].includes(next)) {
    const stripe = bookingStripe();
    const account = await businessStripeAccount(id);
    if (!stripe || !account || !b.stripe_payment_intent_id) return { ok: false, error: "Couldn't refund this booking. Refund it in Stripe, then cancel." };
    try {
      await stripe.refunds.create(
        {
          payment_intent: b.stripe_payment_intent_id as string,
          reason: "requested_by_customer",
          // Its pay-down share (and a network's cut) goes back too: no fee on a cancelled booking.
          ...((b.platform_fee_cents as number) + ((b.network_collected_cents as number) ?? 0) > 0 ? { refund_application_fee: true } : {}),
        },
        { stripeAccount: account, idempotencyKey: `tote-booking-refund-${bookingId}` },
      );
      // What they paid for extra weeks goes back too (a retry doesn't refund twice)
      await endChanges(bookingId, true);
      refunded = true;
    } catch (err) {
      console.error("[ToteBusiness] refund failed:", err);
      return { ok: false, error: "The refund didn't go through, so the booking is still open. Check your Stripe account." };
    }
  }
  if (!NEXT_BOOKING_STATUSES[current].includes(next) && !pickupSkipsDelivery) return { ok: false, error: `A ${current} booking can't be marked ${next}.` };
  if ((next === "confirmed" || next === "delivered") && (!b.delivery_date || !b.delivery_address)) {
    return { ok: false, error: "Waiting on the customer's move details. We emailed them a link to add them." };
  }

  const now = new Date().toISOString();
  const stamp = { confirmed: "confirmed_at", delivered: "delivered_at", returned: "returned_at", cancelled: "cancelled_at" } as const;
  const { error } = await supabase
    .from("tote_business_bookings")
    .update({
      status: next,
      updated_at: now,
      ...(next !== "requested" ? { [stamp[next]]: now } : {}),
      ...(pickupSkipsDelivery ? { delivered_at: now } : {}),
      // Confirming a request that was waiting for the owner's OK is the OK
      ...(next === "confirmed" && b.needs_approval_at && !b.approved_at ? { approved_at: now } : {}),
      ...(refunded ? { payment_status: "refunded", refunded_at: now } : {}),
    })
    .eq("id", bookingId)
    .eq("business_id", id)
    .eq("status", current);
  if (refunded) await reversePaydown(bookingId);
  if (error) return { ok: false, error: "Couldn't update the booking." };

  // Picked up or cancelled: its totes are back on the shelf, and out of the
  // customer's packing list.
  if (tracksTotes && (next === "returned" || next === "cancelled")) {
    const { data: back } = await supabase
      .from("totes")
      .update({ booking_id: null, status: "available", updated_at: now })
      .eq("booking_id", bookingId)
      .neq("status", "retired")
      .select("id");
    const ids = (back ?? []).map((t) => t.id as string);
    if (ids.length) await supabase.from("tote_move_totes").update({ released_at: now }).in("tote_id", ids).is("released_at", null);
  }

  // Their packing list stays, read-only; a question about changing it is moot
  if (next === "returned" || next === "cancelled") await endChanges(bookingId, next === "cancelled").catch((err: unknown) => console.error("[ToteBusiness] ending changes failed:", err));
  if (next === "returned" || next === "cancelled") await closeRentalMove(bookingId).catch((err: unknown) => console.error("[ToteBusiness] packing list close failed:", err));

  // A network location: confirming records any cut not taken by card as
  // owed; cancelling voids the cut (refunded with the application fee).
  if (next === "confirmed") await recordOwedCut(bookingId).catch((err: unknown) => console.error("[ToteBusiness] owed cut failed:", err));
  if (next === "cancelled") await voidBookingCuts(bookingId).catch((err: unknown) => console.error("[ToteBusiness] void cut failed:", err));

  // Picked up: ask the customer for a review (unless asking for pickup already did).
  if (next === "returned") await sendReviewRequestOnce(bookingId).catch((err: unknown) => console.error("[ToteBusiness] review request failed:", err));

  if (next === "confirmed" || next === "cancelled") {
    const { data: biz } = await supabase.from("tote_businesses").select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone").eq("id", id).single();
    if (biz) {
      await emailCustomerStatus({ ...biz, name: displayName(biz) }, b, next, await hasToteLabels(id).catch(() => false)).catch((err: unknown) => console.error("[ToteBusiness] status email failed:", err));
    }
  }
  return { ok: true, status: next };
}

// ── Public: storefront + booking request ─────────────────────────────────

export interface StorefrontReview {
  name: string;
  rating: number;
  body: string | null;
  date: string;
  /** Quick tags the customer tapped ("on_time", "clean", …) */
  tags: string[];
}

export interface Storefront {
  businessId: string;
  business: Pick<ToteBusiness, "plan" | "website_url" | "name" | "slug" | "custom_domain" | "tagline" | "logo_url" | "brand_color" | "contact_email" | "contact_phone" | "city" | "state" | "min_notice_days" | "status"> & {
    servesZips: boolean;
    /** Customers pay by card when they book */
    paysOnline: boolean;
  };
  /** How the site looks, and its main color */
  look: SiteLook;
  brand: string;
  packages: ToteBusinessPackage[];
  /** Reviews the business shows on its site (empty when it shows none) */
  reviews: StorefrontReview[];
  /** The rental agreement customers sign when they book */
  agreement: AgreementDoc;
  /** Add-ons customers can pick at checkout */
  extras: ToteExtra[];
  /** Delivery charges by distance (checkout asks for the ZIP when there are any) */
  distanceFees: ToteDistanceFee[];
  /** Their merch and how to order it (null: none) */
  merch: ToteMerch | null;
  /** Delivery/pickup windows to pick from (none: the business arranges a time) */
  timeWindows: string[];
  /** Days customers can't pick for drop-off or pickup */
  schedule: { closedWeekdays: number[]; blocks: BlockedRange[] };
  /** The business has codes, so checkout shows a code box */
  hasDiscounts: boolean;
  /** Their questions, then ours from their terms */
  faqs: Faq[];
  links: { instagram: string | null; facebook: string | null; google: string | null };
  /** Cities it delivers to (each has a /tote-rentals/<city> page), home city first */
  cities: CityPageLink[];
  /** Not public yet: opened with the preview link, or by its owner */
  preview: boolean;
  /** A preview opened by someone other than its owner: they can look, not book */
  previewOnly: boolean;
}

/** A storefront by slug: live ones for everyone, drafts only for their owner. */
// ── Storefront data cache ────────────────────────────────────────────────
// A storefront view read the database 6–7 times in a row, twice (page and
// metadata), on every visit. Each server instance now keeps a business's
// storefront data for STOREFRONT_TTL_MS, and visitors arriving together share
// one load. Signed-in visitors and not-yet-live businesses (previews) are
// always read fresh; the edge page cache (src/lib/edge-policy.ts) skips
// signed-in visitors too, so an owner sees their edits right away. Bookings never rely on this:
// requestToteBooking prices and checks everything from the database.
const STOREFRONT_TTL_MS = 30_000;
const STOREFRONT_CACHE_MAX = 500;
type StorefrontData = Awaited<ReturnType<typeof readStorefront>>;
const storefrontCache = new Map<string, { at: number; data: Promise<StorefrontData> }>();

async function readStorefront(s: string) {
  const { data: biz } = await db()
    .from("tote_businesses")
    .select(`${BUSINESS_COLUMNS}, owner_id`)
    .eq("slug", s)
    .maybeSingle();
  if (!biz) return null;
  const [{ data: pkgs }, { data: reviews }, { count }, blocks, agreement] = await Promise.all([
    db()
      .from("tote_business_packages")
      .select(PACKAGE_COLUMNS)
      .eq("business_id", biz.id)
      .eq("active", true)
      .order("sort_order"),
    biz.show_reviews
      ? db()
          .from("tote_business_reviews")
          .select("customer_name, rating, body, tags, created_at")
          .eq("business_id", biz.id)
          .eq("shown", true)
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    db().from("tote_business_discounts").select("id", { count: "exact", head: true }).eq("business_id", biz.id).eq("active", true),
    blockedRanges(biz.id as string, new Date().toISOString().slice(0, 10)),
    currentAgreement(biz.id as string),
  ]);
  return { biz, pkgs, reviews, count, blocks, agreement };
}

function cachedStorefront(s: string): Promise<StorefrontData> {
  const now = Date.now();
  const hit = storefrontCache.get(s);
  if (hit && now - hit.at < STOREFRONT_TTL_MS) return hit.data;
  if (storefrontCache.size >= STOREFRONT_CACHE_MAX) storefrontCache.clear();
  const data = readStorefront(s);
  storefrontCache.set(s, { at: now, data });
  // A failed read isn't kept: the next visitor tries again.
  data.catch(() => {
    if (storefrontCache.get(s)?.data === data) storefrontCache.delete(s);
  });
  return data;
}

export async function getStorefront(slug: string, previewKey?: string | null): Promise<Storefront | null> {
  const s = (slug ?? "").toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(s)) return null;
  // Signed in (likely the owner checking their edits): always fresh.
  const signedIn = (await cookies().catch(() => null))?.getAll().some((c) => /^sb-.*auth-token/.test(c.name)) ?? false;
  let loaded = signedIn ? await readStorefront(s) : await cachedStorefront(s);
  if (!loaded) return null;
  let preview = false;
  let previewOnly = false;
  if (loaded.biz.status !== "live" || !billingAllowsLive(loaded.biz as unknown as ToteBusiness)) {
    // Not public yet: the owner's Preview link (a signed key), or the owner
    // signed in on this host, sees it as a preview.
    const user = signedIn ? await getAuthenticatedUser().catch(() => null) : null;
    const owner = !!user && user.id === loaded.biz.owner_id;
    if (!owner && !isStorefrontPreview(loaded.biz.id as string, previewKey)) return null;
    preview = true;
    previewOnly = !owner;
    // The owner is setting it up: show their latest edits, not the cache.
    loaded = await readStorefront(s);
    if (!loaded) return null;
  }
  const { pkgs, reviews, count, blocks, agreement } = loaded;
  const biz = dressSample(loaded.biz);
  const { look, color } = lookFor(biz);
  return {
    businessId: biz.id as string,
    business: {
      plan: biz.plan,
      // Our demo businesses have no website of their own to link
      website_url: biz.plan === "own_brand" && !isDemoSlug(biz.slug) ? biz.website_url : null,
      name: displayName(biz),
      slug: biz.slug,
      custom_domain: biz.custom_domain ?? null,
      tagline: biz.tagline,
      logo_url: biz.logo_url,
      brand_color: biz.brand_color,
      contact_email: biz.contact_email,
      contact_phone: biz.contact_phone,
      city: biz.city,
      state: biz.state,
      min_notice_days: biz.min_notice_days,
      status: biz.status,
      servesZips: (biz.service_zips ?? []).length > 0,
      paysOnline: biz.payments_enabled === true,
    },
    look,
    brand: color,
    packages: (pkgs ?? []) as ToteBusinessPackage[],
    reviews: (reviews ?? []).map((r) => ({
      name: r.customer_name as string,
      rating: r.rating as number,
      body: (r.body as string | null) ?? null,
      date: r.created_at as string,
      tags: (r.tags as string[] | null) ?? [],
    })),
    // The sample site's agreement names the made-up brand too
    agreement: biz.name === loaded.biz.name ? agreement! : JSON.parse(JSON.stringify(agreement).replaceAll(loaded.biz.name as string, biz.name)),
    // How many they own stays theirs
    extras: readExtras(biz.extras).map(({ stock: _own, ...x }) => x),
    distanceFees: readDistanceFees(biz.distance_fees),
    merch: readMerch(biz.merch),
    timeWindows: (biz.time_windows as string[] | null) ?? [],
    schedule: { closedWeekdays: normalizeWeekdays(biz.closed_weekdays), blocks },
    hasDiscounts: (count ?? 0) > 0,
    faqs: storefrontFaqs(
      readFaqs(biz.faqs),
      biz.faq_defaults === false
        ? null
        : defaultFaqs(resolveTerms(biz.agreement_terms), {
            minNoticeDays: biz.min_notice_days as number,
            servesZips: (biz.service_zips ?? []).length > 0,
            paysOnline: biz.payments_enabled === true,
            delivery: distanceFeeSummary(readDistanceFees(biz.distance_fees), formatCents) || undefined,
          }),
    ),
    links: { instagram: biz.instagram_url ?? null, facebook: biz.facebook_url ?? null, google: biz.google_url ?? null },
    cities: cityPagesForZips((biz.service_zips ?? []) as string[], biz.home_zip as string | null).slice(0, 40),
    preview,
    previewOnly,
  };
}

/** Blocked ranges that end on or after a date (notes included). */
async function blockedRanges(businessId: string, from: string): Promise<BlockedRange[]> {
  const { data } = await db()
    .from("tote_business_blocked_dates")
    .select("start_date, end_date, note")
    .eq("business_id", businessId)
    .gte("end_date", from)
    .order("start_date")
    .limit(200);
  return (data ?? []) as BlockedRange[];
}

/** How far ahead the storefront date picker shows fully booked days. */
const AVAILABILITY_DAYS = 180;
/** How long picking a date holds the totes while the customer finishes the form. */
const FORM_HOLD_MINUTES = 10;
/** Stripe's shortest checkout lifetime is 30 minutes; the totes stay held a little longer. */
const CHECKOUT_MINUTES = 31;
const CHECKOUT_HOLD_MINUTES = 36;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: string | null | undefined) => (v && UUID_RE.test(v) ? v : null);

/** Today in UTC, YYYY-MM-DD (as the move details check uses). */
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Days with no room for `totes` more totes, as ranges (empty when stock isn't tracked). */
async function fullRanges(businessId: string, totes: number, from: string, excludeHold: string | null): Promise<{ tracked: boolean; full: BlockedRange[] }> {
  const supabase = db();
  const { data: cap } = await supabase.rpc("tote_rental_capacity", { p_business: businessId });
  if (typeof cap !== "number") return { tracked: false, full: [] };
  const { data: days } = await supabase.rpc("tote_daily_use", {
    p_business: businessId,
    p_from: from,
    p_to: addDays(from, AVAILABILITY_DAYS),
    p_exclude_hold: excludeHold,
  });
  const full: BlockedRange[] = [];
  for (const d of (days ?? []) as { day: string; totes: number }[]) {
    if (d.totes + totes <= cap) continue;
    const last = full[full.length - 1];
    if (last && addDays(last.end_date, 1) === d.day) last.end_date = d.day;
    else full.push({ start_date: d.day, end_date: d.day, note: null });
  }
  return { tracked: true, full };
}

/** A storefront open for booking (its owner can book a draft one to test). */
async function bookableBusiness(slug: string) {
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("id, name, plan, city, status, subscription_status, billing, intro_ends_at, owner_id, extras, min_notice_days, closed_weekdays")
    .eq("slug", (slug ?? "").toLowerCase())
    .maybeSingle();
  if (!biz) return null;
  if (biz.status !== "live" || !billingAllowsLive(biz)) {
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user || user.id !== biz.owner_id) return null;
  }
  return biz;
}

/**
 * For the storefront date picker: the days a rental of this many totes
 * can't include because the business's totes are all spoken for. The
 * customer's own hold doesn't count against them.
 */
export async function getToteAvailability(slug: string, totes: number, holdId?: string | null): Promise<{ tracked: boolean; full: BlockedRange[] }> {
  const limited = await limit("tote-availability", 120, "1 h", "ip");
  if (limited) return { tracked: false, full: [] };
  const biz = await bookableBusiness(slug);
  if (!biz) return { tracked: false, full: [] };
  const n = Math.min(Math.max(Math.round(Number(totes) || 1), 1), 100_000);
  return fullRanges(biz.id as string, n, todayIso(), uuidOrNull(holdId));
}

export interface ToteDateHold {
  id: string;
  token: string;
  /** Seconds left on the hold when it was made (the browser's clock may be off) */
  seconds: number;
}

/**
 * The customer picked a drop-off date: hold the totes for a few minutes
 * while they finish (the on-page timer). Picking again, or changing the
 * package, length or extras, replaces their hold. A business that doesn't
 * track its stock gets no hold (and no timer).
 */
export async function holdToteDates(input: {
  slug: string;
  packageId: string;
  durationDays: number;
  extras?: Record<string, number>;
  deliveryDate: string;
  holdId?: string | null;
  holdToken?: string | null;
}): Promise<Result<{ hold: ToteDateHold | null; pickupDate: string; totes: number; request?: { free: number } }>> {
  const limited = await limit("tote-date-hold", 120, "1 h", "ip");
  if (limited) return { ok: false, error: limited };
  const biz = await bookableBusiness(input.slug);
  if (!biz) return { ok: false, error: "This business isn't taking bookings right now." };
  const supabase = db();
  const { data: pkg } = await supabase
    .from("tote_business_packages")
    .select("id, tote_count, dolly_count, pricing_tiers, active")
    .eq("id", input.packageId)
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!pkg || !pkg.active) return { ok: false, error: "Pick a package." };
  const tier = (pkg.pricing_tiers as PricingTier[]).find((t) => t.duration_days === Math.round(Number(input.durationDays)));
  if (!tier) return { ok: false, error: "Pick a rental length." };
  const priced = priceBooking({ price_cents: tier.price_cents, tote_count: pkg.tote_count as number, dolly_count: pkg.dolly_count as number, duration_days: tier.duration_days }, readExtras(biz.extras), input.extras);

  const today = todayIso();
  const dates = checkBookingDates(input.deliveryDate, {
    today,
    minNoticeDays: (biz.min_notice_days as number) ?? 0,
    durationDays: priced.days,
    closedWeekdays: normalizeWeekdays(biz.closed_weekdays),
    blocks: await blockedRanges(biz.id as string, today),
  });
  if (!dates.ok) return dates;

  const { data, error } = await supabase
    .rpc("hold_tote_dates", {
      p_business: biz.id,
      p_hold: uuidOrNull(input.holdId),
      p_token: uuidOrNull(input.holdToken),
      p_totes: priced.totes,
      p_delivery: input.deliveryDate,
      p_pickup: dates.pickupDate,
      p_minutes: FORM_HOLD_MINUTES,
    })
    .single();
  if (error || !data) {
    console.error("[ToteBusiness] hold failed:", error?.message);
    return { ok: false, error: "We couldn't check those dates. Please try again." };
  }
  const h = data as { ok: boolean; free: number | null; hold_id: string | null; hold_token: string | null; expires_at: string | null };
  // Short on totes those days: no hold, but the booking still goes through,
  // as a request the business approves (it may add totes).
  if (!h.ok) return { ok: true, pickupDate: dates.pickupDate, totes: priced.totes, hold: null, request: { free: h.free ?? 0 } };
  return {
    ok: true,
    pickupDate: dates.pickupDate,
    totes: priced.totes,
    hold:
      h.hold_id && h.hold_token && h.expires_at
        ? { id: h.hold_id, token: h.hold_token, seconds: Math.max(0, Math.round((Date.parse(h.expires_at) - Date.now()) / 1000)) }
        : null,
  };
}

/**
 * Book: a package, a rental length, the drop-off date, name and email, the
 * signed agreement, and payment. The rest of the move details (addresses,
 * phone, times) come after, from the link in their email: see saveMoveDetails.
 */
export async function requestToteBooking(input: {
  slug: string;
  packageId: string;
  durationDays: number;
  name: string;
  email: string;
  /** Agreed to the rental agreement; their name is their signature */
  agree?: boolean;
  /** Extras picked at checkout: extra id → quantity */
  extras?: Record<string, number>;
  /** Where the totes go; needed when the business charges by distance */
  deliveryZip?: string | null;
  discountCode?: string;
  /** What brought the customer to the booking site (lib/booking-source) */
  source?: SourceTouch | null;
  /** Drop-off day, YYYY-MM-DD; pickup follows from the rental length */
  deliveryDate: string;
  /** The hold from picking the date (holdToteDates), released into the booking */
  holdId?: string | null;
  holdToken?: string | null;
}): Promise<Result<{ checkoutUrl?: string; token?: string; request?: boolean }>> {
  const limited = await limit("tote-booking-request", 5, "1 h", "ip");
  if (limited) return { ok: false, error: limited };

  const supabase = db();
  const { data: biz } = await supabase
    .from("tote_businesses")
    .select("id, plan, name, city, slug, logo_url, custom_domain, status, subscription_status, billing, service_zips, home_zip, distance_fees, min_notice_days, rental_tote_stock, rental_dolly_stock, contact_email, contact_phone, owner_id, payments_enabled, extras, time_windows, intro_ends_at, closed_weekdays, network_id, network_cut_type, network_cut_value, paydown_percent, stripe_customer_id, stripe_subscription_id, network_covers_plan, max_marketing_status, max_marketing_subscription_id, max_only, max_comped")
    .eq("slug", (input.slug ?? "").toLowerCase())
    .maybeSingle();
  if (!biz) return { ok: false, error: "This business isn't taking bookings right now." };
  if (biz.status !== "live" || !billingAllowsLive(biz)) {
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user || user.id !== biz.owner_id) return { ok: false, error: "This business isn't taking bookings right now." };
  }

  const { data: pkg } = await supabase
    .from("tote_business_packages")
    .select("id, name, tote_count, dolly_count, pricing_tiers, active")
    .eq("id", input.packageId)
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!pkg || !pkg.active) return { ok: false, error: "Pick a package." };
  // More totes than the business owns: it still comes through, as a request
  // the business approves (it may buy more). Never turned away.
  const stockCap = (biz as { rental_tote_stock?: number | null }).rental_tote_stock ?? null;
  const overStock = stockCap !== null && (pkg.tote_count as number) > stockCap;
  const tier = (pkg.pricing_tiers as PricingTier[]).find((t) => t.duration_days === Math.round(Number(input.durationDays)));
  if (!tier) return { ok: false, error: "Pick a rental length." };

  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = (input.email ?? "").trim().toLowerCase();
  if (!name) return { ok: false, error: "Enter your name." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email." };
  // Extras: priced here from the business's own list, never from the browser.
  const priced = priceBooking({ price_cents: tier.price_cents, tote_count: pkg.tote_count as number, dolly_count: pkg.dolly_count as number, duration_days: tier.duration_days }, readExtras(biz.extras), input.extras);

  // The dates: a day the business can take, checked again here.
  const today = todayIso();
  const dates = checkBookingDates(input.deliveryDate, {
    today,
    minNoticeDays: (biz.min_notice_days as number) ?? 0,
    durationDays: priced.days,
    closedWeekdays: normalizeWeekdays(biz.closed_weekdays),
    blocks: await blockedRanges(biz.id as string, today),
  });
  if (!dates.ok) return dates;

  // Discount code: checked again here, taken off the whole order.
  let discount: ToteDiscount | null = null;
  if ((input.discountCode ?? "").trim()) {
    const r = await usableDiscount(biz.id as string, input.discountCode!);
    if (!r.ok) return r;
    discount = r.discount;
  }
  const offCents = discount ? discountCents(discount, priced.totalCents) : 0;

  // Delivery by distance: the ZIP is needed up front, and the charge (not
  // discounted) goes on the order as its own line.
  const deliveryZip = (input.deliveryZip ?? "").trim();
  const chargesByDistance = readDistanceFees(biz.distance_fees).length > 0;
  if (chargesByDistance && !/^\d{5}$/.test(deliveryZip)) return { ok: false, error: "Enter the delivery ZIP code." };
  let distanceFee: ToteDistanceFee | null = null;
  if (/^\d{5}$/.test(deliveryZip)) {
    const q = deliveryQuote(biz, deliveryZip);
    if (!q.ok) return q;
    distanceFee = q.fee;
  }
  const feeLines = distanceFee ? [{ name: distanceFeeLabel(distanceFee), unit_cents: distanceFee.price_cents, qty: 1 }] : [];
  const lines = [...priced.lines, ...feeLines];
  const totalCents = priced.totalCents - offCents + (distanceFee?.price_cents ?? 0);

  // The rental agreement: agreed with a checkbox, their full name as the
  // signature, and the exact document they signed kept with the booking.
  if (input.agree !== true) return { ok: false, error: "Agree to the rental agreement to book." };
  const signature = name.slice(0, 120);
  if (!validSignature(signature)) return { ok: false, error: "Enter your full name." };
  const agreement = await currentAgreement(biz.id as string);
  if (!agreement) return { ok: false, error: "This business isn't taking bookings right now." };
  const signedIp = getClientIp(await headers());

  const row = {
    business_id: biz.id,
    package_id: pkg.id,
    package_name: pkg.name,
    tote_count: priced.totes,
    dolly_count: priced.dollies,
    duration_days: priced.days,
    price_cents: totalCents,
    package_price_cents: tier.price_cents,
    extras: [...priced.lines, ...feeLines].map((l) => ({ ...l })),
    delivery_zip: /^\d{5}$/.test(deliveryZip) ? deliveryZip : null,
    customer_name: name,
    customer_email: email,
    discount_code: discount && offCents > 0 ? discount.code : null,
    discount_cents: offCents,
    agreement_signed_name: signature,
    agreement_signed_at: new Date().toISOString(),
    agreement_signed_ip: signedIp ? signedIp.slice(0, 60) : null,
    agreement_doc: agreement,
    ...(await bookingSource(input.source, biz.network_id as string | null, biz.slug as string)),
  };
  // Online payment: the customer pays now, into the business's own Stripe
  // account. The booking (and its emails) wait for the payment to land.
  const stripe = biz.payments_enabled ? bookingStripe() : null;
  const account = stripe && totalCents >= 50 ? await businessStripeAccount(biz.id as string) : null;
  const payOnline = !!(stripe && account);
  // Pay-down: the operator's chosen share of a card booking goes toward their plan.
  const platformFeeCents = payOnline && !overStock ? await paydownShareFor(biz as unknown as PaydownBiz, totalCents) : 0;
  // A network location: the parent's cut rides on the card payment's
  // application fee with ours, and is paid on to the parent (lib/server/tote-networks).
  const networkCut = biz.network_id
    ? networkCutCents({ type: biz.network_cut_type as NetworkCutType, value: Number(biz.network_cut_value) }, totalCents)
    : 0;
  const networkCollected = payOnline ? collectibleNetworkCutCents({ totalCents, platformFeeCents, cutCents: networkCut }) : 0;
  const applicationFeeCents = platformFeeCents + networkCollected;
  // A request waiting on the owner's OK pays later, from the emailed link.
  const checkout = payOnline && !overStock;

  const { data: inserted, error } = await supabase
    .from("tote_business_bookings")
    .insert({
      ...row,
      payment_status: checkout ? "pending" : "unpaid",
      platform_fee_cents: checkout ? platformFeeCents : 0,
      network_id: biz.network_id ?? null,
      network_cut_cents: networkCut,
      network_collected_cents: checkout ? networkCollected : 0,
    })
    .select("id, access_token")
    .single();
  if (error || !inserted) {
    console.error("[ToteBusiness] booking insert failed:", error?.message);
    return { ok: false, error: "We couldn't send your request. Please try again." };
  }
  // Only the owner can book a site that isn't live yet: their test booking
  if (biz.status !== "live") await recordBusinessStep(biz.id as string, "test_booking");

  // Overbooking protection: the booking goes straight through only if its
  // totes fit on every day (atomic, per business). Short on dollies or a
  // counted extra, it still goes through: the owner is told what to buy
  // (lib/tote-gear). The
  // customer's form hold is released into it; a booking waiting on payment keeps holding the totes
  // a little longer than the payment page stays open.
  let totesShort = overStock ? priced.totes - (stockCap ?? 0) : 0;
  if (!totesShort) {
    const { data: claim, error: claimErr } = await supabase
      .rpc("claim_rental_dates", {
        p_booking: inserted.id,
        p_delivery: input.deliveryDate,
        p_pickup: dates.pickupDate,
        p_hold: uuidOrNull(input.holdId),
        p_token: uuidOrNull(input.holdToken),
        p_hold_minutes: checkout ? CHECKOUT_HOLD_MINUTES : null,
      })
      .single();
    const fit = claim as { totes_short: number } | null;
    if (claimErr || !fit) {
      await supabase.from("tote_business_bookings").delete().eq("id", inserted.id);
      console.error("[ToteBusiness] claim dates failed:", claimErr?.message);
      return { ok: false, error: "We couldn't send your request. Please try again." };
    }
    totesShort = fit.totes_short;
  }

  // Short on totes for those dates: the booking comes through unpaid, as a
  // request in the owner's "Needs your OK". Approving it emails the customer
  // a link to pay.
  if (totesShort > 0) {
    const { error: flagErr } = await supabase
      .from("tote_business_bookings")
      .update({
        delivery_date: input.deliveryDate,
        pickup_date: dates.pickupDate,
        needs_approval_at: new Date().toISOString(),
        payment_status: "unpaid",
        platform_fee_cents: 0,
        network_collected_cents: 0,
        hold_expires_at: null,
      })
      .eq("id", inserted.id);
    if (flagErr) {
      await supabase.from("tote_business_bookings").delete().eq("id", inserted.id);
      return { ok: false, error: "We couldn't send your request. Please try again." };
    }
    const bizRow = { ...biz, name: displayName(biz) };
    const gear = await gearToBuy(biz.id as string, inserted.id as string);
    await emailNeedsApproval(bizRow, {
      ...row,
      price_cents: totalCents,
      delivery_date: input.deliveryDate,
      pickup_date: dates.pickupDate,
      access_token: inserted.access_token as string,
    }, totesShort, gear).catch((err: unknown) => console.error("[ToteBusiness] approval emails failed:", err));
    await pushToToteOwner(biz.id as string, "booking", {
      title: `Needs your OK: ${row.customer_name}`,
      body: `${row.package_name}, ${row.tote_count} totes from ${fmtShortDate(input.deliveryDate)}. You're ${totesShort} ${totesShort === 1 ? "tote" : "totes"} short those days.${gear?.short ? ` ${gear.short}.` : ""}${gear?.early ? " Someone could be ready early." : ""}`,
      url: "/rentals/dashboard?tab=bookings",
      tag: `tote-booking-${inserted.id as string}`,
    });
    return { ok: true, token: inserted.access_token as string, request: true };
  }

  if (checkout) {
    const back = await storefrontReturnBase(biz.slug as string);
    try {
      // The discount, as a one-time coupon on the business's own account so
      // the receipt shows it. Cents are worked out above, never a percent here.
      const coupon =
        offCents > 0
          ? await stripe!.coupons.create({ amount_off: offCents, currency: "usd", duration: "once", max_redemptions: 1, name: discount!.code }, { stripeAccount: account! })
          : null;
      const session = await stripe!.checkout.sessions.create(
        {
          mode: "payment",
          customer_email: email,
          // The agreement's card-on-file clause: the card stays on the
          // business's Stripe account for late or damage charges.
          customer_creation: "always",
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: tier.price_cents,
                product_data: {
                  name: `${pkg.name}: ${pkg.tote_count} totes, ${tier.duration_days} days`,
                },
              },
            },
            ...lines.map((l) => ({
              quantity: l.qty,
              price_data: { currency: "usd", unit_amount: l.unit_cents, product_data: { name: l.name } },
            })),
          ],
          payment_intent_data: {
            description: `${displayName(biz)} tote rental — ${name}`.slice(0, 200),
            metadata: { type: "tote_booking", bookingId: inserted.id as string },
            setup_future_usage: "off_session",
            ...(applicationFeeCents > 0 ? { application_fee_amount: applicationFeeCents } : {}),
          },
          ...(coupon ? { discounts: [{ coupon: coupon.id }] } : {}),
          metadata: { type: "tote_booking", bookingId: inserted.id as string, businessId: biz.id as string },
          // The totes are held while they pay; the page closes before the hold ends
          expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
          custom_text: {
            submit: {
              message: `Your ${priced.totes} totes for ${fmtShortDate(input.deliveryDate)} to ${fmtShortDate(dates.pickupDate)} are held for you while you pay (30 minutes).`,
            },
          },
          success_url: `${back}?paid={CHECKOUT_SESSION_ID}`,
          cancel_url: `${back}?unpaid=${inserted.access_token as string}`,
        },
        { stripeAccount: account! },
      );
      await supabase.from("tote_business_bookings").update({ stripe_checkout_session_id: session.id }).eq("id", inserted.id);
      if (!session.url) throw new Error("no checkout url");
      return { ok: true, checkoutUrl: session.url };
    } catch (err) {
      console.error("[ToteBusiness] booking checkout failed:", err);
      await supabase.from("tote_business_bookings").delete().eq("id", inserted.id).eq("payment_status", "pending");
      return { ok: false, error: "We couldn't open payment. Please try again." };
    }
  }

  const gear = await gearToBuy(biz.id as string, inserted.id as string);
  await emailNewBooking({ ...biz, name: displayName(biz) }, { ...row, delivery_date: input.deliveryDate, pickup_date: dates.pickupDate, access_token: inserted.access_token as string }, gear).catch((err: unknown) =>
    console.error("[ToteBusiness] booking emails failed:", err),
  );
  await pushToToteOwner(biz.id as string, "booking", {
    ...bookingPush({ name: row.customer_name, packageName: row.package_name, totes: row.tote_count, days: row.duration_days, paidCents: null, buy: gear?.short || undefined }),
    url: "/rentals/dashboard?tab=bookings",
    tag: `tote-booking-${inserted.id as string}`,
  });
  return { ok: true, token: inserted.access_token as string };
}

/**
 * The customer backed out of the payment page: close it, and stop holding
 * their totes so they (or anyone) can book those dates again right away.
 */
export async function releaseToteCheckout(slug: string, token: string): Promise<void> {
  if (!UUID_RE.test(token ?? "")) return;
  const supabase = db();
  const { data: b } = await supabase
    .from("tote_business_bookings")
    .select("id, business_id, stripe_checkout_session_id, tote_businesses!inner ( slug )")
    .eq("access_token", token)
    .eq("payment_status", "pending")
    .eq("tote_businesses.slug", (slug ?? "").toLowerCase())
    .maybeSingle();
  if (!b) return;
  // Close the payment page first, so a stale tab can't pay for totes no longer held.
  if (b.stripe_checkout_session_id) {
    const stripe = bookingStripe();
    const account = stripe ? await businessStripeAccount(b.business_id as string) : null;
    if (!stripe || !account) return;
    try {
      const session = await stripe.checkout.sessions.retrieve(b.stripe_checkout_session_id as string, {}, { stripeAccount: account });
      if (session.status === "complete") return;
      if (session.status === "open") await stripe.checkout.sessions.expire(session.id, {}, { stripeAccount: account });
    } catch (err) {
      console.error("[ToteBusiness] release checkout failed:", err);
      return;
    }
  }
  await supabase
    .from("tote_business_bookings")
    .update({ hold_expires_at: new Date().toISOString() })
    .eq("id", b.id)
    .eq("payment_status", "pending");
}

// ── The owner: what fits, bookings by phone, requests to approve ─────────

export interface ToteDailyUse {
  /** Totes the business rents out (null: it doesn't track its stock) */
  capacity: number | null;
  /** Dollies it rents out (null: not tracked) */
  dollyCapacity: number | null;
  /** Committed each day, from today */
  days: { day: string; totes: number; dollies: number }[];
}

/** Totes committed each day ahead: the booking sheet shows what fits as the owner picks dates. */
export async function getMyToteDailyUse(): Promise<ToteDailyUse> {
  const id = await myBusinessId();
  const none = { capacity: null, dollyCapacity: null, days: [] };
  if (!id) return none;
  const { data: biz } = await db().from("tote_businesses").select("rental_tote_stock, rental_dolly_stock").eq("id", id).single();
  const capacity = (biz?.rental_tote_stock as number | null) ?? null;
  const dollyCapacity = (biz?.rental_dolly_stock as number | null) ?? null;
  if (capacity === null && dollyCapacity === null) return none;
  const from = todayIso();
  const range = { p_business: id, p_from: from, p_to: addDays(from, AVAILABILITY_DAYS) };
  const [totes, dollies] = await Promise.all([db().rpc("tote_daily_use", range), db().rpc("dolly_daily_use", range)]);
  const dollyDays = new Map(((dollies.data ?? []) as { day: string; dollies: number }[]).map((d) => [d.day, Number(d.dollies)]));
  return {
    capacity,
    dollyCapacity,
    days: ((totes.data ?? []) as { day: string; totes: number }[]).map((d) => ({ day: d.day, totes: Number(d.totes), dollies: dollyDays.get(d.day) ?? 0 })),
  };
}

const OWNER_BIZ_COLUMNS =
  "id, plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone, billing, subscription_status, intro_ends_at, payments_enabled, extras, time_windows, network_id, network_cut_type, network_cut_value";

/** Can this business take the customer's card from an emailed link? */
async function payLinkAvailable(biz: Record<string, unknown>, totalCents: number): Promise<{ payOnline: boolean }> {
  const stripe = biz.payments_enabled ? bookingStripe() : null;
  const account = stripe && totalCents >= 50 ? await businessStripeAccount(biz.id as string) : null;
  return { payOnline: !!(stripe && account) };
}

/** Email a customer to ask if they're ready for an early pickup (their totes would cover another booking). */
export async function askForEarlyPickup(bookingId: string): Promise<Result<{ askedAt: string }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const tooMany = await limit("tote-early-pickup", 60, "1 h", "user-or-ip");
  if (tooMany) return { ok: false, error: tooMany };
  return askEarlyPickup(id, bookingId);
}

/** Settings: ask on its own, or only when the owner taps. */
export async function setAutoEarlyPickup(on: boolean): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { data, error } = await db().from("tote_businesses").update({ auto_early_pickup: on === true, updated_at: new Date().toISOString() }).eq("id", id).select(BUSINESS_COLUMNS).single();
  if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, business: data as ToteBusiness };
}

const LIST_COLUMNS =
  "id, package_name, tote_count, dolly_count, duration_days, price_cents, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, status, payment_status, platform_fee_cents, pickup_requested_at, access_token, agreement_signed_name, agreement_signed_at, extras, pickup_address, pickup_zip, delivery_window, pickup_window, discount_code, discount_cents, created_at, returned_at, cancelled_at, needs_approval_at, approved_at, entered_by_owner, pay_requested_at, early_pickup_asked_at";

/**
 * The owner books a rental themselves (a customer on the phone). It goes
 * through the normal process from the customer's side: we email them their
 * booking, with one link to sign the rental agreement and pay. Totes being
 * short those days doesn't stop it: the owner decides.
 */
export async function createOwnerBooking(input: {
  packageId: string;
  durationDays: number;
  deliveryDate: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  zip?: string;
  pickupAddress?: string;
  pickupZip?: string;
  deliveryWindow?: string;
  pickupWindow?: string;
  notes?: string;
  extras?: Record<string, number>;
}): Promise<Result<{ booking: ToteBusinessBooking; payLink: boolean }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const tooMany = await limit("tote-owner-booking", 60, "1 h", "user-or-ip");
  if (tooMany) return { ok: false, error: tooMany };
  const supabase = db();
  const { data: biz } = await supabase.from("tote_businesses").select(OWNER_BIZ_COLUMNS).eq("id", id).single();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  const { data: pkg } = await supabase
    .from("tote_business_packages")
    .select("id, name, tote_count, dolly_count, pricing_tiers")
    .eq("id", input.packageId)
    .eq("business_id", id)
    .maybeSingle();
  if (!pkg) return { ok: false, error: "Pick a package." };
  const tier = (pkg.pricing_tiers as PricingTier[]).find((t) => t.duration_days === Math.round(Number(input.durationDays)));
  if (!tier) return { ok: false, error: "Pick a rental length." };

  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = (input.email ?? "").trim().toLowerCase();
  if (!name) return { ok: false, error: "Enter the customer's name." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter the customer's email. We send them their booking and the link to pay." };
  const phone = (input.phone ?? "").replace(/\s+/g, " ").trim().slice(0, 30) || null;

  const today = todayIso();
  if (!DATE_RE.test(input.deliveryDate ?? "") || input.deliveryDate < today) return { ok: false, error: "Pick a drop-off day, today or later." };
  if (input.deliveryDate > addDays(today, 365)) return { ok: false, error: "Pick a drop-off day within the next year." };

  const address = (input.address ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null;
  const zip = (input.zip ?? "").trim();
  if (address && !/^\d{5}$/.test(zip)) return { ok: false, error: "Enter the delivery ZIP code." };
  const pickupAddress = (input.pickupAddress ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null;
  const pickupZip = (input.pickupZip ?? "").trim();
  if (pickupAddress && !/^\d{5}$/.test(pickupZip)) return { ok: false, error: "Enter the pickup ZIP code." };
  const windows = (biz.time_windows as string[] | null) ?? [];
  const windowOf = (w?: string) => (w && windows.includes(w) ? w : null);

  const priced = priceBooking({ price_cents: tier.price_cents, tote_count: pkg.tote_count as number, dolly_count: pkg.dolly_count as number, duration_days: tier.duration_days }, readExtras(biz.extras), input.extras);
  const pickupDate = addDays(input.deliveryDate, priced.days);
  const { payOnline } = await payLinkAvailable(biz, priced.totalCents);
  const agreement = await currentAgreement(id);
  if (!agreement) return { ok: false, error: "Couldn't load your rental agreement. Try again." };

  // Booked by the owner, so it's accepted. With an address it's on the
  // schedule now.
  const now = new Date().toISOString();
  const confirmed = !!address;
  const { data: inserted, error } = await supabase
    .from("tote_business_bookings")
    .insert({
      business_id: id,
      package_id: pkg.id,
      package_name: pkg.name,
      tote_count: priced.totes,
      dolly_count: priced.dollies,
      duration_days: priced.days,
      price_cents: priced.totalCents,
      package_price_cents: tier.price_cents,
      extras: priced.lines,
      customer_name: name,
      customer_email: email,
      customer_phone: phone,
      delivery_address: address,
      delivery_zip: address ? zip : null,
      pickup_address: pickupAddress,
      pickup_zip: pickupAddress ? pickupZip : null,
      delivery_window: windowOf(input.deliveryWindow),
      pickup_window: windowOf(input.pickupWindow),
      notes: (input.notes ?? "").trim().slice(0, 500) || null,
      delivery_date: input.deliveryDate,
      pickup_date: pickupDate,
      discount_cents: 0,
      agreement_doc: agreement,
      source: "direct",
      source_detail: "Booked in your dashboard",
      status: confirmed ? "confirmed" : "requested",
      ...(confirmed ? { confirmed_at: now } : {}),
      payment_status: "unpaid",
      platform_fee_cents: 0,
      network_id: biz.network_id ?? null,
      network_cut_cents: biz.network_id ? networkCutCents({ type: biz.network_cut_type as NetworkCutType, value: Number(biz.network_cut_value) }, priced.totalCents) : 0,
      network_collected_cents: 0,
      entered_by_owner: true,
      approved_at: now,
      pay_requested_at: payOnline ? now : null,
    })
    .select(LIST_COLUMNS)
    .single();
  if (error || !inserted) {
    console.error("[ToteBusiness] owner booking insert failed:", error?.message);
    return { ok: false, error: "Couldn't save the booking. Try again." };
  }
  if (confirmed) await recordOwedCut(inserted.id as string).catch((err: unknown) => console.error("[ToteBusiness] owed cut failed:", err));
  await emailBookingReady(
    { ...biz, name: displayName(biz), slug: biz.slug as string },
    { ...(inserted as unknown as Parameters<typeof emailBookingReady>[1]) },
    { kind: "entered", payOnline, mustSign: true },
  ).catch((err: unknown) => console.error("[ToteBusiness] owner booking email failed:", err));
  return { ok: true, booking: inserted as unknown as ToteBusinessBooking, payLink: payOnline };
}

/**
 * Yes to a request that came in when totes were short: it's on, and the
 * customer is emailed their confirmation, with a link to pay when the
 * business takes cards.
 */
export async function approveToteBooking(bookingId: string): Promise<Result<{ booking: ToteBusinessBooking }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const supabase = db();
  const { data: b } = await supabase
    .from("tote_business_bookings")
    .select("id, status, payment_status, price_cents, needs_approval_at, approved_at, delivery_address, agreement_signed_at")
    .eq("id", bookingId)
    .eq("business_id", id)
    .maybeSingle();
  if (!b) return { ok: false, error: "Booking not found." };
  if (b.status !== "requested" || !b.needs_approval_at || b.approved_at) return { ok: false, error: "This booking doesn't need approving." };
  const { data: biz } = await supabase.from("tote_businesses").select(OWNER_BIZ_COLUMNS).eq("id", id).single();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  const { payOnline } = await payLinkAvailable(biz, b.price_cents as number);

  const now = new Date().toISOString();
  const askPay = payOnline && b.payment_status === "unpaid";
  // Nothing to pay online and the address is in: straight onto the schedule.
  const confirm = !askPay && !!b.delivery_address;
  const { data: updated, error } = await supabase
    .from("tote_business_bookings")
    .update({
      approved_at: now,
      updated_at: now,
      ...(askPay ? { pay_requested_at: now } : {}),
      ...(confirm ? { status: "confirmed", confirmed_at: now } : {}),
    })
    .eq("id", bookingId)
    .eq("status", "requested")
    .is("approved_at", null)
    .select(LIST_COLUMNS)
    .maybeSingle();
  if (error || !updated) return { ok: false, error: "Couldn't approve it. Refresh and try again." };
  if (confirm) await recordOwedCut(bookingId).catch((err: unknown) => console.error("[ToteBusiness] owed cut failed:", err));
  await emailBookingReady(
    { ...biz, name: displayName(biz), slug: biz.slug as string },
    { ...(updated as unknown as Parameters<typeof emailBookingReady>[1]) },
    { kind: "approved", payOnline: askPay, mustSign: !b.agreement_signed_at },
  ).catch((err: unknown) => console.error("[ToteBusiness] approval email failed:", err));
  return { ok: true, booking: updated as unknown as ToteBusinessBooking };
}

/**
 * The customer's "Pay" button on their booking page (from the emailed
 * link): a fresh secure checkout for what they owe. Paid, the booking
 * goes through finalizeToteBookingPayment like any other.
 */
export async function startToteBookingPayment(slug: string, token: string): Promise<Result<{ url: string }>> {
  const tooMany = await limit("tote-pay-link", 20, "1 h", "ip");
  if (tooMany) return { ok: false, error: tooMany };
  if (!UUID_RE.test(token ?? "")) return { ok: false, error: "We couldn't find this rental." };
  const supabase = db();
  const { data: b } = await supabase
    .from("tote_business_bookings")
    .select("id, business_id, access_token, status, payment_status, pay_requested_at, agreement_signed_at, price_cents, package_name, tote_count, duration_days, customer_name, customer_email, stripe_checkout_session_id")
    .eq("access_token", token)
    .maybeSingle();
  if (!b) return { ok: false, error: "We couldn't find this rental." };
  const { data: biz } = await supabase.from("tote_businesses").select(OWNER_BIZ_COLUMNS).eq("id", b.business_id).single();
  if (!biz || biz.slug !== (slug ?? "").toLowerCase()) return { ok: false, error: "We couldn't find this rental." };
  if (b.payment_status === "paid") return { ok: false, error: "This rental is already paid. Thank you!" };
  if (b.payment_status !== "unpaid" || !b.pay_requested_at || !["requested", "confirmed", "delivered"].includes(b.status as string)) {
    return { ok: false, error: "There's nothing to pay on this rental." };
  }
  if (!b.agreement_signed_at) return { ok: false, error: "Sign the rental agreement first." };
  const { payOnline } = await payLinkAvailable(biz, b.price_cents as number);
  const stripe = bookingStripe();
  const account = await businessStripeAccount(b.business_id as string);
  if (!payOnline || !stripe || !account) return { ok: false, error: `${displayName(biz)} isn't taking card payments right now. Contact them to pay.` };

  // One open payment page at a time: close the last one first, so two can't both be paid.
  if (b.stripe_checkout_session_id) {
    try {
      const prev = await stripe.checkout.sessions.retrieve(b.stripe_checkout_session_id as string, {}, { stripeAccount: account });
      if (prev.status === "complete") return { ok: false, error: "This rental is already paid. Thank you!" };
      if (prev.status === "open") await stripe.checkout.sessions.expire(prev.id, {}, { stripeAccount: account });
    } catch (err) {
      console.error("[ToteBusiness] expire old pay link failed:", err);
    }
  }
  const totalCents = b.price_cents as number;
  const { data: payBiz } = await supabase.from("tote_businesses").select(PAYDOWN_COLUMNS).eq("id", b.business_id).single();
  const platformFeeCents = payBiz ? await paydownShareFor(payBiz as PaydownBiz, totalCents) : 0;
  const page = `${await storefrontReturnBase(biz.slug as string)}/booking/${token}`;
  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: b.customer_email as string,
        customer_creation: "always",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: totalCents,
              product_data: { name: `${b.package_name as string}: ${b.tote_count as number} totes, ${b.duration_days as number} days` },
            },
          },
        ],
        payment_intent_data: {
          description: `${displayName(biz)} tote rental — ${b.customer_name as string}`.slice(0, 200),
          metadata: { type: "tote_booking", bookingId: b.id as string },
          setup_future_usage: "off_session",
          ...(platformFeeCents > 0 ? { application_fee_amount: platformFeeCents } : {}),
        },
        metadata: { type: "tote_booking", bookingId: b.id as string, businessId: b.business_id as string },
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
        success_url: `${page}?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: page,
      },
      { stripeAccount: account },
    );
    if (!session.url) throw new Error("no checkout url");
    await supabase
      .from("tote_business_bookings")
      .update({ stripe_checkout_session_id: session.id, platform_fee_cents: platformFeeCents, updated_at: new Date().toISOString() })
      .eq("id", b.id)
      .eq("payment_status", "unpaid");
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("[ToteBusiness] pay link checkout failed:", err);
    return { ok: false, error: "We couldn't open payment. Please try again." };
  }
}

/** MAX Marketing (coming soon): whether this business asked for early access. */
export interface MaxMarketingState {
  status: "none" | "trialing" | "active" | "past_due" | "canceled";
  plan: "monthly" | "annual" | null;
  /** A network location: its network pays the plan, so MAX is marketing only */
  networkCovered?: boolean;
  /** Months at half off agreed with this business */
  introMonths?: number | null;
}

/** What this business pays, from Stripe */
export async function getMyPlanBill(): Promise<PlanBill | null> {
  const id = await myBusinessId();
  if (!id) return null;
  const { data } = await db().from("tote_businesses").select(BILL_COLUMNS).eq("id", id).maybeSingle();
  return data ? planBill(data as unknown as BillRow) : null;
}

export async function getMaxMarketingState(): Promise<MaxMarketingState> {
  const id = await myBusinessId();
  if (!id) return { status: "none", plan: null };
  const { data } = await db().from("tote_businesses").select("max_marketing_status, max_marketing_plan, network_covers_plan, max_intro_months").eq("id", id).maybeSingle();
  return {
    status: (data?.max_marketing_status as MaxMarketingState["status"]) ?? "none",
    plan: (data?.max_marketing_plan as MaxMarketingState["plan"]) ?? null,
    networkCovered: data?.network_covers_plan === true,
    introMonths: (data?.max_intro_months as number | null) ?? null,
  };
}

/** Stripe Checkout for MAX with Marketing. goLive: from the Go live button, so the site opens once it's paid. */
export async function startMaxMarketing(plan: "monthly" | "annual", goLive = false): Promise<Result<{ url: string }>> {
  if (plan !== "monthly" && plan !== "annual") return { ok: false, error: "Pick a plan." };
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("id, contact_email, stripe_customer_id, max_marketing_status, network_covers_plan, max_intro_months")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  if (biz.max_marketing_status === "active" || biz.max_marketing_status === "trialing") {
    return { ok: false, error: "MAX with Marketing is already on." };
  }
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const { MAX_MARKETING_MONTHLY_CENTS, MAX_MARKETING_ANNUAL_CENTS, MAX_FIRST_MONTH_PERCENT_OFF, maxFirstMonthEligible } = await import("@/lib/tote-business");
  // Never had it, monthly: the first month half off (once; annual is already 2 months free)
  // or for the months agreed with them
  const agreed = biz.max_intro_months as number | null;
  const halfOff = plan === "monthly" && (!!agreed || maxFirstMonthEligible(biz.max_marketing_status as string | null));
  const coupon = halfOff
    ? await stripe.coupons.create({ 
        percent_off: MAX_FIRST_MONTH_PERCENT_OFF,
        ...(agreed && agreed > 1 ? { duration: "repeating" as const, duration_in_months: agreed } : { duration: "once" as const }),
        max_redemptions: 1,
        name: agreed && agreed > 1 ? `MAX: ${MAX_FIRST_MONTH_PERCENT_OFF}% off ${agreed} months` : `MAX: first month ${MAX_FIRST_MONTH_PERCENT_OFF}% off`,
      })
    : null;
  await db()
    .from("tote_businesses")
    .update({ max_marketing_plan: plan, max_marketing_interest_at: new Date().toISOString() })
    .eq("id", biz.id);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(biz.stripe_customer_id ? { customer: biz.stripe_customer_id as string } : { customer_email: (biz.contact_email as string) || user.email }),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: plan === "annual" ? MAX_MARKETING_ANNUAL_CENTS : MAX_MARKETING_MONTHLY_CENTS,
          recurring: { interval: plan === "annual" ? "year" : "month" },
          product_data: {
            name: "Storage Network — MAX with Marketing",
            description: biz.network_covers_plan
              ? "Social outreach, automated follow-up emails and local pages that bring customers to your booking site"
              : "Your Storage Network plan plus marketing: we find customers and send them to your booking site. Replaces your monthly plan.",
          },
        },
      },
    ],
    ...(coupon ? { discounts: [{ coupon: coupon.id }] } : { allow_promotion_codes: true }),
    metadata: { type: "tote_business_subscription", toteBusinessId: biz.id as string, addon: "max_marketing" },
    subscription_data: { metadata: { toteBusinessId: biz.id as string, addon: "max_marketing" } },
    success_url: `${base}/rentals/dashboard?${goLive ? "billing=success&golive=1" : "max=success"}`,
    cancel_url: `${base}/rentals/dashboard?${goLive ? "billing=cancelled" : "max=open"}`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout." };
  await recordBusinessStep(biz.id as string, "max_checkout", { detail: plan });
  return { ok: true, url: session.url };
}

/** "Mar 4" for a YYYY-MM-DD date. */
function fmtShortDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The storefront calls this when the customer returns from Stripe. */
export async function confirmToteBookingPayment(slug: string, sessionId: string): Promise<{ status: "paid" | "pending" | "unknown"; email?: string; token?: string; totes?: number }> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId ?? "")) return { status: "unknown" };
  const { data: booking } = await db()
    .from("tote_business_bookings")
    .select("business_id, customer_email, access_token, tote_count, tote_businesses!inner ( slug )")
    .eq("stripe_checkout_session_id", sessionId)
    .maybeSingle();
  const bizSlug = (booking?.tote_businesses as unknown as { slug: string } | null)?.slug;
  if (!booking || bizSlug !== (slug ?? "").toLowerCase()) return { status: "unknown" };
  const account = await businessStripeAccount(booking.business_id as string);
  if (!account) return { status: "unknown" };
  const status = await finalizeToteBookingPayment(sessionId, account).catch(() => "unknown" as const);
  return { status, email: booking.customer_email as string, token: booking.access_token as string, totes: booking.tote_count as number };
}

/** The storefront link for the dashboard (subdomain, plus the path fallback). */
export async function getStorefrontLinks(slug: string): Promise<{ subdomain: string; path: string }> {
  const { getAppUrl } = await import("@/lib/url-helper");
  return { subdomain: storefrontUrl(slug), path: `${getAppUrl()}/t/${slug}` };
}

// ── Owner: plan, billing, logo ───────────────────────────────────────────

let _stripe: Stripe | null = null;
function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

/** Switch plans before subscribing (afterwards it goes through support, as the price changes). */
export async function setToteBusinessPlan(plan: ToteBusinessPlan): Promise<Result<{ business: ToteBusiness }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  if (plan !== "network" && plan !== "own_brand") return { ok: false, error: "Pick a plan." };
  const { data: biz } = await db().from("tote_businesses").select("id, subscription_status, city, state, network_id").eq("owner_id", user.id).maybeSingle();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  if (biz.network_id) return { ok: false, error: "Your network sets your brand." };
  if (biz.subscription_status !== "none" && biz.subscription_status !== "canceled") {
    return { ok: false, error: "To change plans on an active subscription, contact support." };
  }
  if (plan === "network" && (!biz.city || !biz.state)) return { ok: false, error: "Add your city and state on the Business tab first." };
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ plan, updated_at: new Date().toISOString() })
    .eq("id", biz.id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't change the plan." };
  return { ok: true, business: data as ToteBusiness };
}

/**
 * Booking pay-down: the share of each card booking that pays toward the
 * operator's plan (null = off). Card payments must be on.
 */
export async function setTotePaydownPercent(percent: number | null): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (percent !== null && !validPaydownPercent(percent)) return { ok: false, error: "Pick a percentage." };
  const { data: biz } = await db().from("tote_businesses").select("payments_enabled, network_covers_plan, max_only").eq("id", id).single();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  if (biz.network_covers_plan) return { ok: false, error: "Your network pays your plan." };
  if (percent !== null && !biz.payments_enabled) return { ok: false, error: "Turn on card payments first: the share comes out of customers' card payments." };
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ paydown_percent: percent, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save." };
  return { ok: true, business: data as ToteBusiness };
}

/** This billing period's pay-down: the plan's next charge and how much bookings have covered. */
export async function getTotePaydown(): Promise<{ nextChargeCents: number; coveredCents: number; periodEnd: string } | null> {
  const id = await myBusinessId();
  if (!id) return null;
  const { data: biz } = await db().from("tote_businesses").select(PAYDOWN_COLUMNS).eq("id", id).single();
  if (!biz) return null;
  try {
    const s = await paydownStatus(biz as PaydownBiz);
    return s ? { nextChargeCents: s.nextChargeCents, coveredCents: Math.min(s.coveredCents, s.nextChargeCents), periodEnd: s.periodEnd } : null;
  } catch (err) {
    console.error("[ToteBusiness] pay-down status failed:", err);
    return null;
  }
}

/** Stripe Checkout for the monthly subscription on the business's plan. */

export async function startToteBusinessSubscription(goLive = false): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("id, plan, name, city, slug, subscription_status, stripe_customer_id, contact_email, billing, status, billing_changed_at, intro_ends_at, installer_rate, network_covers_plan, max_marketing_status, max_only")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  if (biz.network_covers_plan) return { ok: false, error: "Your network pays your plan." };
  if (maxIncludesPlan(biz)) return { ok: false, error: "MAX with Marketing includes your plan." };
  return subscriptionCheckout(biz, user.email ?? null, goLive === true);
}

/** Stripe Checkout for a business's monthly plan (or the installer rate). */
async function subscriptionCheckout(biz: Record<string, unknown>, userEmail: string | null, goLive: boolean): Promise<Result<{ url: string }>> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  if (subscriptionAllowsLive(biz.subscription_status as string)) return { ok: false, error: "Your subscription is already active." };
  const installer = biz.installer_rate === true;
  // The installer rate is already the discount: no intro offer on top.
  const coupon = installer ? null : await introCoupon(stripe, biz.intro_ends_at as string | null);

  const plan = TOTE_BUSINESS_PLANS[biz.plan as ToteBusinessPlan];
  const priceCents = planPriceCents({ plan: biz.plan as ToteBusinessPlan, installer_rate: installer });
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(biz.stripe_customer_id ? { customer: biz.stripe_customer_id as string } : { customer_email: (biz.contact_email as string) || userEmail || undefined }),
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: installer ? "Storage Network — Tote rentals for installers" : `Storage Network — ${plan.name}`,
            description: `${displayName(biz as Parameters<typeof displayName>[0])} · ${biz.slug}.storage-network.app`,
          },
          unit_amount: priceCents,
          recurring: { interval: "month" },
        },
        quantity: 1,
      },
    ],
    ...(coupon ? { discounts: [{ coupon }] } : {}),
    metadata: { type: "tote_business_subscription", toteBusinessId: biz.id as string, plan: biz.plan as string, ...(installer ? { rate: "installer" } : {}) },
    subscription_data: { metadata: { toteBusinessId: biz.id as string, plan: biz.plan as string, ...(installer ? { rate: "installer" } : {}) } },
    success_url: `${base}/rentals/dashboard?billing=success${goLive ? "&golive=1" : ""}`,
    cancel_url: `${base}/rentals/dashboard?billing=cancelled`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout. Please try again." };
  await recordBusinessStep(biz.id as string, "plan_checkout", { detail: installer ? "installer" : (biz.plan as string) });
  return { ok: true, url: session.url };
}

/** Stripe's billing portal: card, invoices, cancel. */
export async function openToteBusinessBillingPortal(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  const { data: biz } = await db().from("tote_businesses").select("stripe_customer_id").eq("owner_id", user.id).maybeSingle();
  if (!biz?.stripe_customer_id) return { ok: false, error: "No subscription yet." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const portal = await stripe.billingPortal.sessions.create({
    customer: biz.stripe_customer_id as string,
    return_url: `${getAppUrl()}/rentals/dashboard`,
  });
  return { ok: true, url: portal.url };
}

const LOGO_BUCKET = "tote-business-branding";
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };

/** Upload a logo (PNG, JPG, WebP or SVG, up to 2 MB) for an own-brand storefront. */
export async function uploadToteBusinessLogo(formData: FormData): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const limited = await limit("tote-business-logo", 10, "1 h", "user-or-ip");
  if (limited) return { ok: false, error: limited };
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Choose an image." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { ok: false, error: "Use a PNG, JPG, WebP or SVG image." };
  if (file.size > 2 * 1024 * 1024) return { ok: false, error: "Keep the logo under 2 MB." };
  const { data: biz } = await db().from("tote_businesses").select("id, network_id").eq("owner_id", user.id).maybeSingle();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  if (biz.network_id) return { ok: false, error: "Your network sets your logo." };

  const storage = db().storage;
  const { data: bucket } = await storage.getBucket(LOGO_BUCKET);
  if (!bucket) await storage.createBucket(LOGO_BUCKET, { public: true, fileSizeLimit: 2 * 1024 * 1024 });
  const path = `${biz.id}/logo-${Date.now()}.${ext}`;
  const { error } = await storage.from(LOGO_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    console.error("[ToteBusiness] logo upload failed:", error.message);
    return { ok: false, error: "Upload failed. Please try again." };
  }
  const url = storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  await db().from("tote_businesses").update({ logo_url: url, updated_at: new Date().toISOString() }).eq("id", biz.id);
  await recordBusinessStep(biz.id as string, "logo_added");
  return { ok: true, url };
}

// ── Owner: service area ──────────────────────────────────────────────────

/** The owner's builder (installer) service area, when they have one. */
async function builderServiceArea(userId: string): Promise<{ homeZip: string; radius: number } | null> {
  const { data } = await db().from("profiles").select("service_zip, service_radius_miles").eq("id", userId).maybeSingle();
  const zip = (data?.service_zip as string | null)?.trim();
  if (!zip || !/^\d{5}$/.test(zip)) return null;
  return { homeZip: zip, radius: clampRadius((data?.service_radius_miles as number | null) ?? 25) };
}

/** For the Business tab: the builder area this owner could copy (null if not a builder). */
export async function getMyBuilderServiceArea(): Promise<{ homeZip: string; radius: number } | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  return builderServiceArea(user.id);
}

/** Save the delivery area: home ZIP + radius; covered ZIPs are computed. */
export async function setToteBusinessServiceArea(input: { homeZip: string; radius: number }): Promise<Result<{ business: ToteBusiness; note: string | null }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const homeZip = (input.homeZip ?? "").trim();
  if (!/^\d{5}$/.test(homeZip)) return { ok: false, error: "Enter a 5-digit home ZIP code." };
  const radius = clampRadius(input.radius);
  if (!zipcodes.lookup(homeZip)) return { ok: false, error: "We don't recognize that ZIP code." };
  const { data: cur } = await db().from("tote_businesses").select("slug, distance_fees").eq("id", id).single();
  // Delivery charges have to start inside the new radius
  const fees = readDistanceFees(cur?.distance_fees).filter((f) => f.over_miles < radius);
  // Their radius minus ZIPs another business was serving first
  let note: string | null = null;
  try {
    note = takenNote(await claimServiceZips(id, (cur?.slug as string) ?? "", zipsInRadius(homeZip, radius)));
  } catch (e) {
    console.error("[ToteBusiness] zip claim failed:", e);
    return { ok: false, error: "Couldn't save the service area." };
  }
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ home_zip: homeZip, service_radius_miles: radius, distance_fees: fees, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save the service area." };
  announceToteBusiness(id);
  return { ok: true, business: data as ToteBusiness, note };
}

/** Save the delivery charges by distance ("More than 30 miles: $30"). */
export async function setToteDistanceFees(raw: unknown): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { data: cur } = await db().from("tote_businesses").select("service_radius_miles").eq("id", id).single();
  const clean = normalizeDistanceFees(raw, (cur?.service_radius_miles as number | null) ?? null);
  if (!clean.ok) return clean;
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ distance_fees: clean.fees, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save the delivery charges." };
  return { ok: true, business: data as ToteBusiness };
}

/**
 * Storefront: delivery to this ZIP. Outside the area: not served. Inside:
 * any charge for the distance (none when within the first distance).
 */
export async function quoteToteDelivery(slug: string, zip: string): Promise<Result<{ feeCents: number; label: string | null }>> {
  const z = (zip ?? "").trim();
  if (!/^\d{5}$/.test(z)) return { ok: false, error: "Enter a 5-digit ZIP code." };
  const { data: biz } = await db().from("tote_businesses").select("name, home_zip, service_zips, distance_fees").eq("slug", (slug ?? "").toLowerCase()).maybeSingle();
  if (!biz) return { ok: false, error: "This business isn't taking bookings right now." };
  const q = deliveryQuote(biz, z);
  return q.ok ? { ok: true, feeCents: q.fee?.price_cents ?? 0, label: q.fee ? distanceFeeLabel(q.fee) : null } : q;
}

/** Delivery to `zip` for a business: served, and its distance charge if any. */
function deliveryQuote(
  biz: { name?: unknown; home_zip?: unknown; service_zips?: unknown; distance_fees?: unknown },
  zip: string,
): { ok: true; fee: ToteDistanceFee | null } | { ok: false; error: string } {
  const zips = (biz.service_zips ?? []) as string[];
  if (zips.length && !zips.includes(zip)) return { ok: false, error: `${(biz.name as string) || "This business"} doesn't deliver to ${zip}.` };
  const home = biz.home_zip as string | null;
  const fees = readDistanceFees(biz.distance_fees);
  if (!home || !fees.length) return { ok: true, fee: null };
  const miles = zipcodes.distance(home, zip);
  return { ok: true, fee: distanceFeeFor(fees, typeof miles === "number" ? miles : null) };
}

// ── Owner: getting paid (Stripe Connect) ─────────────────────────────────

/**
 * Stripe onboarding for taking booking payments. Uses the owner's Connect
 * account (profiles.stripe_account_id, shared with the installer side, so a
 * builder who already connected skips straight through).
 */
export async function connectToteBusinessStripe(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Payments aren't set up yet. Please contact support." };
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const { data: profile } = await db().from("profiles").select("stripe_account_id, email").eq("id", user.id).single();
  let account = profile?.stripe_account_id as string | null;
  if (!account) {
    const created = await stripe.accounts.create({
      type: "standard",
      country: "US",
      email: (profile?.email as string | null) || user.email || undefined,
      metadata: { supabase_user_id: user.id, tote_business_id: id },
    });
    account = created.id;
    await db().from("profiles").update({ stripe_account_id: account, stripe_details_submitted: false }).eq("id", user.id);
  }
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const link = await stripe.accountLinks.create({
    account,
    type: "account_onboarding",
    refresh_url: `${base}/rentals/dashboard?stripe=refresh`,
    return_url: `${base}/rentals/dashboard?stripe=return`,
  });
  return { ok: true, url: link.url };
}

/** Whether the owner's Stripe account can take card payments yet. */
export async function getToteBusinessPaymentStatus(): Promise<{ connected: boolean; chargesEnabled: boolean }> {
  const user = await getAuthenticatedUser();
  if (!user) return { connected: false, chargesEnabled: false };
  const { data: profile } = await db().from("profiles").select("stripe_account_id").eq("id", user.id).single();
  const stripe = getStripe();
  if (!profile?.stripe_account_id || !stripe) return { connected: false, chargesEnabled: false };
  try {
    const acct = await stripe.accounts.retrieve(profile.stripe_account_id as string);
    if (acct.details_submitted) await db().from("profiles").update({ stripe_details_submitted: true }).eq("id", user.id);
    return { connected: true, chargesEnabled: acct.charges_enabled === true };
  } catch (err) {
    console.error("[ToteBusiness] stripe status failed:", err);
    return { connected: true, chargesEnabled: false };
  }
}

/** Turn online booking payments on (Stripe must be able to take charges) or off. */
export async function setToteBusinessPayments(enabled: boolean): Promise<Result<{ business: ToteBusiness }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (enabled && !(await getToteBusinessPaymentStatus()).chargesEnabled) {
    return { ok: false, error: "Finish setting up Stripe first: it isn't ready to take card payments yet." };
  }
  const { data, error } = await db()
    .from("tote_businesses")
    // Pay-down needs card payments: turning them off turns it off
    .update({ payments_enabled: enabled === true, ...(enabled ? {} : { paydown_percent: null }), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save." };
  return { ok: true, business: data as ToteBusiness };
}

// ── Owner: realtor closing-gift jobs ─────────────────────────────────────

/**
 * Join (or leave) the realtor closing-gift routing pool. Jobs inside the
 * service area are routed here when there are enough gift totes on hand and
 * fewer than `capacity` jobs in progress; each pays per completed rental, to
 * the owner's Stripe account.
 */
export async function setToteBusinessGiftSettings(input: { optIn: boolean; stock: number; capacity: number }): Promise<Result<{ business: ToteBusiness }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const { data: biz } = await db().from("tote_businesses").select("id, home_zip").eq("owner_id", user.id).maybeSingle();
  if (!biz) return { ok: false, error: "Sign in to your rental business account." };
  const stock = Math.round(Number(input.stock));
  const capacity = Math.round(Number(input.capacity));
  if (!(stock >= 0 && stock <= 100_000)) return { ok: false, error: "Enter how many totes you have for gift jobs." };
  if (!(capacity >= 0 && capacity <= 100)) return { ok: false, error: "Jobs at once must be 0–100." };
  if (input.optIn) {
    if (!biz.home_zip) return { ok: false, error: "Set your delivery area in Settings first. Gift jobs are matched inside it." };
    const { data: profile } = await db().from("profiles").select("stripe_account_id").eq("id", user.id).single();
    if (!profile?.stripe_account_id) return { ok: false, error: "Turn on card payments in Settings first. That's how gift jobs pay you." };
  }
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ realtor_gifts_opt_in: input.optIn === true, gift_tote_stock: stock, gift_capacity: capacity, updated_at: new Date().toISOString() })
    .eq("id", biz.id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save." };
  return { ok: true, business: data as ToteBusiness };
}
