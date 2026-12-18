"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental networks: the parent company's dashboard, its invites, and a
// location joining (see migration 205, lib/tote-network, lib/server/tote-networks).
// ═══════════════════════════════════════════════════════════════════════════

import { ANALYTICS_DAYS, networkAnalytics, type AnalyticsBooking, type NetworkAnalytics } from "@/lib/network-analytics";
import { randomBytes } from "crypto";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { subscriptionAllowsLive } from "@/lib/tote-business";
import {
  cleanCut,
  cutProblem,
  describeNetworkCut,
  locationSlugIdea,
  networkLocationName,
  NETWORK_SEAT_PRICE_CENTS,
  type NetworkCut,
  type NetworkCutType,
} from "@/lib/tote-network";
import {
  coveredCount,
  mirrorNetworkPlan,
  networkStripe,
  processDueNetworkPayouts,
  syncNetworkBranding,
  syncNetworkSeats,
} from "@/lib/server/tote-networks";
import { onboardToteBusiness } from "@/app/actions/tote-business";

const db = () => getServiceClient();
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const now = () => new Date().toISOString();

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function limit(action: string, n: number, identify: "ip" | "user-or-ip"): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window: "1 h", identify });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

// ── Types ────────────────────────────────────────────────────────────────

export interface ToteNetwork {
  id: string;
  name: string;
  logo_url: string | null;
  brand_color: string;
  website_url: string | null;
  contact_email: string | null;
  default_cut_type: NetworkCutType;
  default_cut_value: number;
  default_covers_plan: boolean;
  subscription_status: string;
  stripe_customer_id: string | null;
  /** The network's own rental terms: apply first on every location's bookings */
  terms: string | null;
  terms_updated_at: string | null;
}

const NETWORK_COLUMNS =
  "id, name, logo_url, brand_color, website_url, contact_email, default_cut_type, default_cut_value, default_covers_plan, subscription_status, stripe_customer_id, terms, terms_updated_at";

const NETWORK_TERMS_MAX = 20_000;

export interface NetworkLocation {
  businessId: string;
  location: string;
  name: string;
  slug: string;
  status: "draft" | "live";
  /** Paid up to take bookings (its own plan, ours, or per booking) */
  paidUp: boolean;
  cut: NetworkCut;
  coversPlan: boolean;
  joinedAt: string | null;
  bookings30: number;
  revenue30Cents: number;
  /** Onboarding: how far its setup has got */
  setup: { packages: number; payments: boolean; totes: number; bookingsEver: number };
}

export interface NetworkInvite {
  id: string;
  token: string;
  url: string;
  location: string;
  email: string | null;
  cut: NetworkCut;
  coversPlan: boolean;
  createdAt: string;
  /** When they first opened the link (onboarding) */
  openedAt: string | null;
}

export interface NetworkEarning {
  id: string;
  location: string;
  bookingCents: number;
  amountCents: number;
  kind: "collected" | "owed";
  status: "held" | "processing" | "paid" | "owed" | "void";
  date: string;
}

export interface NetworkDashboard {
  network: ToteNetwork;
  locations: NetworkLocation[];
  invites: NetworkInvite[];
  earnings: NetworkEarning[];
  totals: { paidCents: number; pendingCents: number; owedCents: number };
  payouts: { connected: boolean; ready: boolean };
  plan: { covered: number; seatCents: number; active: boolean; status: string };
  /** The owner also runs a rental business of their own */
  ownBusiness: boolean;
  /** Growth, network-wide bookings and where they come from */
  analytics: NetworkAnalytics;
}

// ── Helpers ──────────────────────────────────────────────────────────────

async function myNetwork(): Promise<ToteNetwork | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_networks").select(NETWORK_COLUMNS).eq("owner_id", user.id).maybeSingle();
  return (data as ToteNetwork | null) ?? null;
}

async function inviteUrl(token: string): Promise<string> {
  const { getAppUrl } = await import("@/lib/url-helper");
  return `${getAppUrl()}/rentals/network/join/${token}`;
}

function readCut(type: unknown, value: unknown): NetworkCut {
  return cleanCut({ type, value });
}

/** A location of `networkId` by business id (null if it isn't one). */
async function locationOf(networkId: string, businessId: string) {
  const { data } = await db()
    .from("tote_businesses")
    .select("id, status, subscription_status, stripe_subscription_id, billing, payments_enabled, network_covers_plan")
    .eq("id", businessId)
    .eq("network_id", networkId)
    .maybeSingle();
  return data;
}

/**
 * The parent starts (covers = true) or stops paying a location's plan.
 * Covering a location that pays for itself needs the parent's plan running
 * first, so the location is never left without one; its own plan is then
 * cancelled at the end of what it paid for. Stopping hands the plan back:
 * its own plan if one is still running, else per-booking pricing (if it
 * takes cards) or offline until it picks a plan.
 */
async function setCoverage(networkId: string, businessId: string, covers: boolean): Promise<Result> {
  const biz = await locationOf(networkId, businessId);
  if (!biz) return { ok: false, error: "That location isn't in your network." };
  if (!!biz.network_covers_plan === covers) return { ok: true };
  const { data: net } = await db().from("tote_networks").select("subscription_status").eq("id", networkId).single();
  const netActive = subscriptionAllowsLive((net?.subscription_status as string) ?? "none");
  const stripe = networkStripe();

  if (covers) {
    const paysItself = subscriptionAllowsLive((biz.subscription_status as string) ?? "none") || (biz.billing === "per_booking" && biz.status === "live");
    if (paysItself && !netActive) {
      return { ok: false, error: "This location pays for its own plan. Start your network plan first, then cover it." };
    }
    if (biz.stripe_subscription_id && subscriptionAllowsLive((biz.subscription_status as string) ?? "none") && stripe) {
      try {
        await stripe.subscriptions.update(biz.stripe_subscription_id as string, { cancel_at_period_end: true });
      } catch (err) {
        console.error("[ToteNetwork] cancel location plan failed:", err);
        return { ok: false, error: "Couldn't move this location's plan over. Please try again." };
      }
    }
    await db().from("tote_businesses").update({ network_covers_plan: true, updated_at: now() }).eq("id", businessId);
    await mirrorNetworkPlan(networkId, businessId);
  } else {
    let status = "none";
    // Its own plan, if it's still running: keep it going.
    if (biz.stripe_subscription_id && stripe) {
      try {
        const sub = await stripe.subscriptions.retrieve(biz.stripe_subscription_id as string);
        if (sub.status === "active" || sub.status === "trialing" || sub.status === "past_due") {
          if (sub.cancel_at_period_end) await stripe.subscriptions.update(sub.id, { cancel_at_period_end: false });
          status = sub.status === "past_due" ? "past_due" : sub.status;
        }
      } catch (err) {
        console.error("[ToteNetwork] location plan lookup failed:", err);
      }
    }
    const update: Record<string, unknown> = { network_covers_plan: false, subscription_status: status, updated_at: now() };
    if (!subscriptionAllowsLive(status)) {
      if (biz.payments_enabled) {
        update.billing = "per_booking";
        update.billing_changed_at = now();
      } else if (biz.status === "live") {
        update.status = "draft";
      }
    }
    await db().from("tote_businesses").update(update).eq("id", businessId);
  }
  await syncNetworkSeats(networkId);
  return { ok: true };
}

/**
 * The tote manager comes with the network rate: a location's own add-on
 * subscription stops at the end of what it paid for when it joins, and
 * carries on if it leaves before then.
 */
async function setOwnToteManager(businessId: string, keep: boolean): Promise<void> {
  const { data: b } = await db().from("tote_businesses").select("totes_subscription_id, totes_addon_status").eq("id", businessId).maybeSingle();
  const subId = b?.totes_subscription_id as string | null;
  const stripe = networkStripe();
  if (!subId || !stripe || !subscriptionAllowsLive((b?.totes_addon_status as string) ?? "none")) return;
  try {
    await stripe.subscriptions.update(subId, { cancel_at_period_end: !keep });
  } catch (err) {
    console.error("[ToteNetwork] tote manager subscription update failed:", err);
  }
}

/** Put a business into a network on an invite's terms. */
async function attachToNetwork(businessId: string, invite: Record<string, unknown>): Promise<Result> {
  const { data: biz } = await db().from("tote_businesses").select("id, network_id").eq("id", businessId).single();
  if (!biz) return { ok: false, error: "Business not found." };
  if (biz.network_id && biz.network_id !== invite.network_id) return { ok: false, error: "Your business is already part of another network." };
  const { error } = await db()
    .from("tote_businesses")
    .update({
      network_id: invite.network_id,
      network_location: invite.location_name,
      network_cut_type: invite.cut_type,
      network_cut_value: invite.cut_value,
      network_joined_at: now(),
      updated_at: now(),
    })
    .eq("id", businessId);
  if (error) return { ok: false, error: "Couldn't join the network. Please try again." };
  await db().from("tote_network_invites").update({ business_id: businessId, accepted_at: now() }).eq("id", invite.id as string);
  await syncNetworkBranding(invite.network_id as string, businessId);
  await setOwnToteManager(businessId, false);
  if (invite.covers_plan) {
    // Can't take over a self-paying location's plan before the parent's is running: left to the parent.
    await setCoverage(invite.network_id as string, businessId, true).catch(() => null);
  }
  return { ok: true };
}

async function openInvite(token: string) {
  if (!/^[a-f0-9]{24,64}$/.test(token ?? "")) return null;
  const { data } = await db()
    .from("tote_network_invites")
    .select("id, network_id, location_name, email, cut_type, cut_value, covers_plan, business_id, accepted_at, revoked_at, opened_at")
    .eq("token", token)
    .maybeSingle();
  return data;
}

// ── Parent: setup ────────────────────────────────────────────────────────

export async function getMyNetwork(): Promise<ToteNetwork | null> {
  return myNetwork();
}

/**
 * Start a network. Signed out: creates the account too (the page signs in
 * after). Signed in: the network is added to the current account.
 */
export async function createToteNetwork(input: { name: string; ownerName?: string; email?: string; password?: string }): Promise<Result<{ redirectUrl: string }>> {
  const limited = await limit("create-tote-network", 5, "ip");
  if (limited) return { ok: false, error: limited };
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return { ok: false, error: "Enter your company's name." };

  const supabase = db();
  let userId: string;
  let email: string;
  let created = false;
  const current = await getAuthenticatedUser();
  if (current) {
    userId = current.id;
    email = (current.email ?? "").toLowerCase();
    const { data: existing } = await supabase.from("tote_networks").select("id").eq("owner_id", userId).maybeSingle();
    if (existing) return { ok: true, redirectUrl: "/rentals/network" };
  } else {
    email = (input.email ?? "").trim().toLowerCase();
    const ownerName = (input.ownerName ?? "").replace(/\s+/g, " ").trim();
    if (!ownerName) return { ok: false, error: "Enter your name." };
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email." };
    if (!input.password || input.password.length < 8) return { ok: false, error: "Use a password of at least 8 characters." };
    if (getBlockedEmailDomain(email)) return { ok: false, error: "Please use a real business or personal email address." };
    const { data: auth, error } = await supabase.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error || !auth.user) {
      if (error?.message?.includes("already been registered")) return { ok: false, error: "An account with this email already exists. Sign in first." };
      return { ok: false, error: error?.message ?? "Signup failed. Please try again." };
    }
    userId = auth.user.id;
    created = true;
    const [first, ...rest] = ownerName.split(" ");
    const { error: profileError } = await supabase.from("profiles").upsert({ id: userId, first_name: first, last_name: rest.join(" "), business_name: name });
    if (profileError) {
      await supabase.auth.admin.deleteUser(userId);
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }
  }
  const { error } = await supabase.from("tote_networks").insert({ owner_id: userId, name, contact_email: email || null });
  if (error) {
    if (created) await supabase.auth.admin.deleteUser(userId);
    return { ok: false, error: "We couldn't set up your network. Please try again." };
  }
  return { ok: true, redirectUrl: "/rentals/network" };
}

export async function updateToteNetwork(input: {
  name: string;
  brandColor: string;
  websiteUrl: string;
  contactEmail: string;
  defaultCutType: NetworkCutType;
  defaultCutValue: number;
  defaultCoversPlan: boolean;
}): Promise<Result<{ network: ToteNetwork }>> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return { ok: false, error: "Enter your company's name." };
  const brandColor = /^#[0-9a-f]{6}$/i.test(input.brandColor) ? input.brandColor.toUpperCase() : null;
  if (!brandColor) return { ok: false, error: "Pick a brand color." };
  const websiteUrl = (input.websiteUrl ?? "").trim();
  if (websiteUrl && !/^https?:\/\/[^\s/]+\.\S+$/i.test(websiteUrl)) return { ok: false, error: "Enter your website as https://…" };
  const contactEmail = (input.contactEmail ?? "").trim().toLowerCase();
  if (contactEmail && !EMAIL_RE.test(contactEmail)) return { ok: false, error: "Enter a valid contact email." };
  const problem = cutProblem({ type: input.defaultCutType, value: input.defaultCutValue });
  if (problem) return { ok: false, error: problem };
  const cut = readCut(input.defaultCutType, input.defaultCutValue);
  const { data, error } = await db()
    .from("tote_networks")
    .update({
      name,
      brand_color: brandColor,
      website_url: websiteUrl || null,
      contact_email: contactEmail || null,
      default_cut_type: cut.type,
      default_cut_value: cut.value,
      default_covers_plan: input.defaultCoversPlan === true,
      updated_at: now(),
    })
    .eq("id", net.id)
    .select(NETWORK_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
  await syncNetworkBranding(net.id);
  return { ok: true, network: data as ToteNetwork };
}

/**
 * The network's own rental terms. Every location's customers sign them with
 * the platform's standard agreement: the network's terms apply first, and
 * the standard terms fill whatever they don't cover. Empty: standard only.
 * Bookings already signed keep the version they signed.
 */
export async function updateNetworkTerms(terms: string): Promise<Result<{ network: ToteNetwork }>> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const text = (terms ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length > NETWORK_TERMS_MAX) return { ok: false, error: `Keep your terms under ${NETWORK_TERMS_MAX.toLocaleString()} characters.` };
  const { data, error } = await db()
    .from("tote_networks")
    .update({ terms: text || null, terms_updated_at: now(), updated_at: now() })
    .eq("id", net.id)
    .select(NETWORK_COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: "Couldn't save your terms. Please try again." };
  return { ok: true, network: data as ToteNetwork };
}

const LOGO_BUCKET = "tote-business-branding";
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };

/** The network's logo (PNG, JPG, WebP or SVG, up to 2 MB): on every location's site. */
export async function uploadToteNetworkLogo(formData: FormData): Promise<Result<{ url: string }>> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const limited = await limit("tote-network-logo", 10, "user-or-ip");
  if (limited) return { ok: false, error: limited };
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Choose an image." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { ok: false, error: "Use a PNG, JPG, WebP or SVG image." };
  if (file.size > 2 * 1024 * 1024) return { ok: false, error: "Keep the logo under 2 MB." };
  const storage = db().storage;
  const { data: bucket } = await storage.getBucket(LOGO_BUCKET);
  if (!bucket) await storage.createBucket(LOGO_BUCKET, { public: true, fileSizeLimit: 2 * 1024 * 1024 });
  const path = `network-${net.id}/logo-${Date.now()}.${ext}`;
  const { error } = await storage.from(LOGO_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { ok: false, error: "Upload failed. Please try again." };
  const url = storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  await db().from("tote_networks").update({ logo_url: url, updated_at: now() }).eq("id", net.id);
  await syncNetworkBranding(net.id);
  return { ok: true, url };
}

// ── Parent: dashboard ────────────────────────────────────────────────────

export async function getNetworkDashboard(): Promise<NetworkDashboard | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data: netRow } = await db().from("tote_networks").select(NETWORK_COLUMNS).eq("owner_id", user.id).maybeSingle();
  if (!netRow) return null;
  const network = netRow as ToteNetwork;

  // Anything due gets paid while they look.
  await processDueNetworkPayouts({ networkIds: [network.id], limit: 20 }).catch(() => null);

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: locs }, { data: invites }, { data: earnings }, { data: profile }, { data: own }] = await Promise.all([
    db()
      .from("tote_businesses")
      .select("id, name, slug, status, subscription_status, billing, payments_enabled, network_location, network_cut_type, network_cut_value, network_covers_plan, network_joined_at")
      .eq("network_id", network.id)
      .order("network_joined_at"),
    db()
      .from("tote_network_invites")
      .select("id, token, location_name, email, cut_type, cut_value, covers_plan, created_at, opened_at")
      .eq("network_id", network.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    db()
      .from("tote_network_earnings")
      .select("id, business_id, booking_cents, amount_cents, kind, status, created_at")
      .eq("network_id", network.id)
      .order("created_at", { ascending: false })
      .limit(500),
    db().from("profiles").select("stripe_account_id").eq("id", user.id).maybeSingle(),
    db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle(),
  ]);
  const ids = (locs ?? []).map((l) => l.id as string);
  // 90 days of bookings (12 weeks for the trend): the 30-day stats and the analytics.
  const since90 = new Date(Date.now() - ANALYTICS_DAYS * 86_400_000).toISOString();
  const { data: bookings90 } = ids.length
    ? await db()
        .from("tote_business_bookings")
        .select("business_id, price_cents, status, created_at, source, source_detail")
        .in("business_id", ids)
        .gte("created_at", since90)
        .neq("status", "cancelled")
        .limit(20_000)
    : { data: [] };
  const bookings = (bookings90 ?? []).filter((b) => (b.created_at as string) >= since);
  const setup = await locationSetup(ids);
  const stats = new Map<string, { n: number; cents: number }>();
  for (const b of bookings) {
    const s = stats.get(b.business_id as string) ?? { n: 0, cents: 0 };
    s.n++;
    s.cents += (b.price_cents as number) ?? 0;
    stats.set(b.business_id as string, s);
  }
  const names = new Map((locs ?? []).map((l) => [l.id as string, (l.network_location as string) || (l.name as string)]));

  let payouts = { connected: false, ready: false };
  const stripe = networkStripe();
  if (profile?.stripe_account_id) {
    payouts = { connected: true, ready: false };
    if (stripe) {
      try {
        const acct = await stripe.accounts.retrieve(profile.stripe_account_id as string);
        payouts.ready = acct.details_submitted === true && acct.payouts_enabled === true;
      } catch {
        /* shows as not ready */
      }
    }
  }

  const totals = { paidCents: 0, pendingCents: 0, owedCents: 0 };
  for (const e of earnings ?? []) {
    const c = e.amount_cents as number;
    if (e.status === "paid") totals.paidCents += c;
    else if (e.status === "held" || e.status === "processing") totals.pendingCents += c;
    else if (e.status === "owed") totals.owedCents += c;
  }
  const urls = await Promise.all((invites ?? []).map((i) => inviteUrl(i.token as string)));
  const covered = (locs ?? []).filter((l) => l.network_covers_plan).length;

  return {
    network,
    locations: (locs ?? []).map((l) => ({
      businessId: l.id as string,
      location: (l.network_location as string) || "",
      name: l.name as string,
      slug: l.slug as string,
      status: l.status as "draft" | "live",
      paidUp: l.billing === "per_booking" ? l.payments_enabled === true : subscriptionAllowsLive((l.subscription_status as string) ?? "none"),
      cut: readCut(l.network_cut_type, l.network_cut_value),
      coversPlan: l.network_covers_plan === true,
      joinedAt: (l.network_joined_at as string | null) ?? null,
      bookings30: stats.get(l.id as string)?.n ?? 0,
      revenue30Cents: stats.get(l.id as string)?.cents ?? 0,
      setup: { ...(setup.get(l.id as string) ?? { packages: 0, totes: 0, bookingsEver: 0 }), payments: l.payments_enabled === true },
    })),
    invites: (invites ?? []).map((i, n) => ({
      id: i.id as string,
      token: i.token as string,
      url: urls[n],
      location: i.location_name as string,
      email: (i.email as string | null) ?? null,
      cut: readCut(i.cut_type, i.cut_value),
      coversPlan: i.covers_plan === true,
      createdAt: i.created_at as string,
      openedAt: (i.opened_at as string | null) ?? null,
    })),
    earnings: (earnings ?? []).slice(0, 40).map((e) => ({
      id: e.id as string,
      location: names.get(e.business_id as string) ?? "Former location",
      bookingCents: (e.booking_cents as number) ?? 0,
      amountCents: e.amount_cents as number,
      kind: e.kind as "collected" | "owed",
      status: e.status as NetworkEarning["status"],
      date: e.created_at as string,
    })),
    totals,
    payouts,
    plan: { covered, seatCents: NETWORK_SEAT_PRICE_CENTS, active: subscriptionAllowsLive(network.subscription_status), status: network.subscription_status },
    ownBusiness: !!own,
    analytics: networkAnalytics(
      (bookings90 ?? []) as AnalyticsBooking[],
      (locs ?? []).map((l) => ({ id: l.id as string, name: (l.network_location as string) || (l.name as string), joinedAt: (l.network_joined_at as string | null) ?? null })),
    ),
  };
}

/** Onboarding counts per location: active packages, totes in the tote manager, bookings ever. */
async function locationSetup(ids: string[]): Promise<Map<string, { packages: number; totes: number; bookingsEver: number }>> {
  const out = new Map<string, { packages: number; totes: number; bookingsEver: number }>();
  if (!ids.length) return out;
  const [{ data: packages }, { data: totes }, booked] = await Promise.all([
    db().from("tote_business_packages").select("business_id").eq("active", true).in("business_id", ids).limit(5000),
    db().from("totes").select("business_id").is("retired_at", null).eq("is_seed", false).in("business_id", ids).limit(50_000),
    // Bookings ever (not cancelled): a head count per location
    Promise.all(
      ids.map((id) =>
        db()
          .from("tote_business_bookings")
          .select("id", { count: "exact", head: true })
          .eq("business_id", id)
          .neq("status", "cancelled")
          .then((r) => [id, r.count ?? 0] as const),
      ),
    ),
  ]);
  for (const id of ids) out.set(id, { packages: 0, totes: 0, bookingsEver: 0 });
  for (const p of packages ?? []) out.get(p.business_id as string)!.packages++;
  for (const t of totes ?? []) out.get(t.business_id as string)!.totes++;
  for (const [id, n] of booked) out.get(id)!.bookingsEver = n;
  return out;
}

// ── Parent: invites ──────────────────────────────────────────────────────

export async function createNetworkInvite(input: {
  location: string;
  email?: string;
  cutType: NetworkCutType;
  cutValue: number;
  coversPlan: boolean;
}): Promise<Result<{ invite: NetworkInvite }>> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const limited = await limit("tote-network-invite", 60, "user-or-ip");
  if (limited) return { ok: false, error: limited };
  const location = (input.location ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!location) return { ok: false, error: "Name the location (a city or area, like “Dallas”)." };
  const email = (input.email ?? "").trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email, or leave it blank." };
  const problem = cutProblem({ type: input.cutType, value: input.cutValue });
  if (problem) return { ok: false, error: problem };
  const cut = readCut(input.cutType, input.cutValue);
  const token = randomBytes(18).toString("hex");
  const { data, error } = await db()
    .from("tote_network_invites")
    .insert({ network_id: net.id, token, location_name: location, email: email || null, cut_type: cut.type, cut_value: cut.value, covers_plan: input.coversPlan === true })
    .select("id, created_at")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't create the invite. Please try again." };
  return {
    ok: true,
    invite: { id: data.id as string, token, url: await inviteUrl(token), location, email: email || null, cut, coversPlan: input.coversPlan === true, createdAt: data.created_at as string, openedAt: null },
  };
}

export async function revokeNetworkInvite(inviteId: string): Promise<Result> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  await db().from("tote_network_invites").update({ revoked_at: now() }).eq("id", inviteId).eq("network_id", net.id).is("accepted_at", null);
  return { ok: true };
}

// ── Parent: locations ────────────────────────────────────────────────────

/** Rename a location, change its cut, or start / stop paying its plan. */
export async function updateNetworkLocation(
  businessId: string,
  input: { location: string; cutType: NetworkCutType; cutValue: number; coversPlan: boolean },
): Promise<Result> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const biz = await locationOf(net.id, businessId);
  if (!biz) return { ok: false, error: "That location isn't in your network." };
  const location = (input.location ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!location) return { ok: false, error: "Name the location." };
  const problem = cutProblem({ type: input.cutType, value: input.cutValue });
  if (problem) return { ok: false, error: problem };
  const cut = readCut(input.cutType, input.cutValue);
  await db()
    .from("tote_businesses")
    .update({ network_location: location, network_cut_type: cut.type, network_cut_value: cut.value, updated_at: now() })
    .eq("id", businessId);
  await syncNetworkBranding(net.id, businessId);
  return setCoverage(net.id, businessId, input.coversPlan === true);
}

/** Take a location out of the network (it keeps its site and its bookings). */
export async function removeNetworkLocation(businessId: string): Promise<Result> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  return detach(net.id, businessId);
}

async function detach(networkId: string, businessId: string): Promise<Result> {
  const biz = await locationOf(networkId, businessId);
  if (!biz) return { ok: false, error: "That location isn't in your network." };
  if (biz.network_covers_plan) {
    const r = await setCoverage(networkId, businessId, false);
    if (!r.ok) return r;
  }
  await db()
    .from("tote_businesses")
    .update({ network_id: null, network_location: null, network_cut_value: 0, network_covers_plan: false, network_joined_at: null, updated_at: now() })
    .eq("id", businessId);
  await setOwnToteManager(businessId, true);
  await syncNetworkSeats(networkId);
  return { ok: true };
}

// ── Parent: billing and payouts ──────────────────────────────────────────

/** Checkout for the plan that covers the parent's covered locations (one seat each). */
export async function startNetworkSubscription(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  const net = await myNetwork();
  if (!user || !net) return { ok: false, error: "Sign in to your network account." };
  const stripe = networkStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet. Please contact support." };
  if (subscriptionAllowsLive(net.subscription_status)) return { ok: false, error: "Your network plan is already active." };
  const seats = await coveredCount(net.id);
  if (!seats) return { ok: false, error: "Choose at least one location to cover first (or invite one with its plan covered)." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    ...(net.stripe_customer_id ? { customer: net.stripe_customer_id } : { customer_email: net.contact_email || user.email || undefined }),
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: "Storage Network: network locations", description: `${net.name}: one booking site per location` },
          unit_amount: NETWORK_SEAT_PRICE_CENTS,
          recurring: { interval: "month" },
        },
        quantity: seats,
      },
    ],
    metadata: { type: "tote_network_subscription", toteNetworkId: net.id },
    subscription_data: { metadata: { toteNetworkId: net.id } },
    success_url: `${base}/rentals/network?billing=success`,
    cancel_url: `${base}/rentals/network?billing=cancelled`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout. Please try again." };
  return { ok: true, url: session.url };
}

export async function openNetworkBillingPortal(): Promise<Result<{ url: string }>> {
  const net = await myNetwork();
  if (!net) return { ok: false, error: "Sign in to your network account." };
  const stripe = networkStripe();
  if (!stripe || !net.stripe_customer_id) return { ok: false, error: "No network plan yet." };
  const { getAppUrl } = await import("@/lib/url-helper");
  const portal = await stripe.billingPortal.sessions.create({ customer: net.stripe_customer_id, return_url: `${getAppUrl()}/rentals/network` });
  return { ok: true, url: portal.url };
}

/** Stripe onboarding so the network's cut can be paid out (shares the account's Connect account). */
export async function connectNetworkStripe(): Promise<Result<{ url: string }>> {
  const user = await getAuthenticatedUser();
  const net = await myNetwork();
  if (!user || !net) return { ok: false, error: "Sign in to your network account." };
  const stripe = networkStripe();
  if (!stripe) return { ok: false, error: "Payments aren't set up yet. Please contact support." };
  const { data: profile } = await db().from("profiles").select("stripe_account_id, email").eq("id", user.id).single();
  let account = profile?.stripe_account_id as string | null;
  if (!account) {
    const created = await stripe.accounts.create({
      type: "standard",
      country: "US",
      email: (profile?.email as string | null) || user.email || undefined,
      metadata: { supabase_user_id: user.id, tote_network_id: net.id },
    });
    account = created.id;
    await db().from("profiles").update({ stripe_account_id: account, stripe_details_submitted: false }).eq("id", user.id);
  }
  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const link = await stripe.accountLinks.create({
    account,
    type: "account_onboarding",
    refresh_url: `${base}/rentals/network?stripe=refresh`,
    return_url: `${base}/rentals/network?stripe=return`,
  });
  return { ok: true, url: link.url };
}

// ── Locations: joining and leaving ───────────────────────────────────────

export interface InviteView {
  state: "open" | "used" | "revoked";
  network: { name: string; logoUrl: string | null; brandColor: string };
  location: string;
  /** "Acme Totes Dallas" */
  siteName: string;
  slugIdea: string;
  cutLabel: string;
  coversPlan: boolean;
  /** Who's looking: signed in, with a rental business, already in this network */
  viewer: { signedIn: boolean; hasBusiness: boolean; inThisNetwork: boolean; inOtherNetwork: boolean };
}

export async function getNetworkInvite(token: string): Promise<InviteView | null> {
  const invite = await openInvite(token);
  if (!invite) return null;
  const { data: net } = await db().from("tote_networks").select("name, logo_url, brand_color, owner_id").eq("id", invite.network_id).maybeSingle();
  if (!net) return null;
  const user = await getAuthenticatedUser().catch(() => null);
  // Onboarding status: the invitee opened it (not the network owner checking the link)
  if (!invite.opened_at && !invite.accepted_at && !invite.revoked_at && user?.id !== net.owner_id) {
    await db().from("tote_network_invites").update({ opened_at: new Date().toISOString() }).eq("id", invite.id).is("opened_at", null);
  }
  const { data: biz } = user ? await db().from("tote_businesses").select("network_id").eq("owner_id", user.id).maybeSingle() : { data: null };
  return {
    state: invite.revoked_at ? "revoked" : invite.accepted_at ? "used" : "open",
    network: { name: net.name as string, logoUrl: (net.logo_url as string | null) ?? null, brandColor: net.brand_color as string },
    location: invite.location_name as string,
    siteName: networkLocationName(net.name as string, invite.location_name as string),
    slugIdea: locationSlugIdea(net.name as string, invite.location_name as string),
    cutLabel: describeNetworkCut(readCut(invite.cut_type, invite.cut_value)),
    coversPlan: invite.covers_plan === true,
    viewer: {
      signedIn: !!user,
      hasBusiness: !!biz,
      inThisNetwork: !!biz && biz.network_id === invite.network_id,
      inOtherNetwork: !!biz?.network_id && biz.network_id !== invite.network_id,
    },
  };
}

/** A signed-in owner joins their existing rental business to the network. */
export async function acceptNetworkInvite(token: string): Promise<Result<{ redirectUrl: string }>> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const invite = await openInvite(token);
  if (!invite || invite.revoked_at) return { ok: false, error: "This invite is no longer active. Ask for a new link." };
  if (invite.accepted_at) return { ok: false, error: "This invite has already been used." };
  const { data: biz } = await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle();
  if (!biz) return { ok: false, error: "Set up your booking site first." };
  const r = await attachToNetwork(biz.id as string, invite);
  if (!r.ok) return r;
  return { ok: true, redirectUrl: "/rentals/dashboard" };
}

/**
 * A new location: creates the rental business (and the account, signed
 * out) under the network's brand, then joins it. The page signs in after.
 */
export async function joinNetworkWithNewBusiness(
  token: string,
  input: { slug: string; city: string; state: string; ownerName?: string; email?: string; password?: string },
): Promise<Result<{ redirectUrl: string }>> {
  const invite = await openInvite(token);
  if (!invite || invite.revoked_at) return { ok: false, error: "This invite is no longer active. Ask for a new link." };
  if (invite.accepted_at) return { ok: false, error: "This invite has already been used." };
  const { data: net } = await db().from("tote_networks").select("name").eq("id", invite.network_id).maybeSingle();
  if (!net) return { ok: false, error: "This invite is no longer active." };
  const current = await getAuthenticatedUser().catch(() => null);
  if (current) {
    const { data: mine } = await db().from("tote_businesses").select("id").eq("owner_id", current.id).maybeSingle();
    if (mine) return { ok: false, error: "You already have a booking site: join with it instead." };
  }
  const slug = (input.slug ?? "").trim().toLowerCase();
  const res = await onboardToteBusiness({
    plan: "own_brand",
    businessName: networkLocationName(net.name as string, invite.location_name as string),
    slug,
    ownerName: input.ownerName,
    email: input.email,
    password: input.password,
    city: input.city,
    state: input.state,
  });
  if (!res.ok) return res;
  // The business just created on this slug (and, signed in, owned by them)
  let q = db().from("tote_businesses").select("id, network_id").eq("slug", slug);
  if (current) q = q.eq("owner_id", current.id);
  const { data: biz } = await q.maybeSingle();
  if (!biz || biz.network_id) return { ok: false, error: "Your site was created, but joining the network failed. Open the invite link again." };
  const r = await attachToNetwork(biz.id as string, invite);
  if (!r.ok) return r;
  return { ok: true, redirectUrl: "/rentals/dashboard" };
}

export interface MyNetworkMembership {
  name: string;
  location: string;
  cutLabel: string;
  coversPlan: boolean;
}

/** For a location's own dashboard: the network it's in. */
export async function getMyNetworkMembership(): Promise<MyNetworkMembership | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data: biz } = await db()
    .from("tote_businesses")
    .select("network_id, network_location, network_cut_type, network_cut_value, network_covers_plan")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!biz?.network_id) return null;
  const { data: net } = await db().from("tote_networks").select("name").eq("id", biz.network_id).maybeSingle();
  if (!net) return null;
  return {
    name: net.name as string,
    location: (biz.network_location as string) || "",
    cutLabel: describeNetworkCut(readCut(biz.network_cut_type, biz.network_cut_value)),
    coversPlan: biz.network_covers_plan === true,
  };
}

/** A location leaves its network (keeps its site, bookings and Stripe). */
export async function leaveToteNetwork(): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your rental business account." };
  const { data: biz } = await db().from("tote_businesses").select("id, network_id").eq("owner_id", user.id).maybeSingle();
  if (!biz?.network_id) return { ok: false, error: "You're not in a network." };
  return detach(biz.network_id as string, biz.id as string);
}
