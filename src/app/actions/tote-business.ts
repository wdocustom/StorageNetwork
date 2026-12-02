"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental businesses — signup, the owner's dashboard, and the public
// storefront (see src/lib/tote-business.ts and migration 171).
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import {
  NEXT_BOOKING_STATUSES,
  STARTER_PACKAGES,
  TOTE_BUSINESS_LIMITS,
  formatCents,
  normalizeTiers,
  parseZips,
  slugProblem,
  storefrontUrl,
  type BookingStatus,
  type PricingTier,
} from "@/lib/tote-business";

const db = () => getServiceClient();
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── Types ────────────────────────────────────────────────────────────────

export interface ToteBusiness {
  id: string;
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
  min_notice_days: number;
  status: "draft" | "live";
  subscription_status: string;
  realtor_gifts_opt_in: boolean;
}

export interface ToteBusinessPackage {
  id: string;
  name: string;
  description: string | null;
  tote_count: number;
  pricing_tiers: PricingTier[];
  active: boolean;
}

export interface ToteBusinessBooking {
  id: string;
  package_name: string;
  tote_count: number;
  duration_days: number;
  price_cents: number;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  delivery_address: string;
  delivery_zip: string;
  delivery_date: string;
  pickup_date: string;
  notes: string | null;
  status: BookingStatus;
  created_at: string;
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const BUSINESS_COLUMNS =
  "id, name, slug, tagline, logo_url, brand_color, contact_email, contact_phone, city, state, service_zips, min_notice_days, status, subscription_status, realtor_gifts_opt_in";
const PACKAGE_COLUMNS = "id, name, description, tote_count, pricing_tiers, active";

async function limit(action: string, n: number, window: "1 h" | "60 s", identify: "ip" | "user-or-ip"): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit: n, window, identify });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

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
 * New tote rental business. Signed out: creates the account (email +
 * password). Signed in (e.g. an installer adding a rental business):
 * attaches the business to the current account.
 */
export async function onboardToteBusiness(input: {
  businessName: string;
  slug: string;
  ownerName?: string;
  email?: string;
  password?: string;
  city?: string;
  state?: string;
}): Promise<Result<{ redirectUrl: string }>> {
  const limited = await limit("onboard-tote-business", 5, "1 h", "ip");
  if (limited) return { ok: false, error: limited };

  const name = (input.businessName ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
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

  const { data: biz, error: bizError } = await supabase
    .from("tote_businesses")
    .insert({
      owner_id: userId,
      name,
      slug,
      contact_email: ownerEmail || null,
      city: input.city?.trim().slice(0, 60) || null,
      state: input.state?.trim().slice(0, 30) || null,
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
  await seedStarterPackages(biz.id as string);
  return { ok: true, redirectUrl: "/rentals/dashboard" };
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
  serviceZips: string;
  minNoticeDays: number;
  realtorGiftsOptIn: boolean;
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
  const contactEmail = (input.contactEmail ?? "").trim().toLowerCase();
  if (contactEmail && !EMAIL_RE.test(contactEmail)) return { ok: false, error: "Enter a valid contact email." };
  const notice = Math.round(Number(input.minNoticeDays));
  if (!(notice >= 0 && notice <= 30)) return { ok: false, error: "Notice must be 0–30 days." };

  const { data, error } = await db()
    .from("tote_businesses")
    .update({
      name,
      slug,
      tagline: (input.tagline ?? "").trim().slice(0, 140) || null,
      logo_url: logoUrl || null,
      brand_color: brandColor,
      contact_email: contactEmail || null,
      contact_phone: (input.contactPhone ?? "").trim().slice(0, 30) || null,
      city: (input.city ?? "").trim().slice(0, 60) || null,
      state: (input.state ?? "").trim().slice(0, 30) || null,
      service_zips: parseZips(input.serviceZips ?? ""),
      min_notice_days: notice,
      realtor_gifts_opt_in: input.realtorGiftsOptIn === true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(BUSINESS_COLUMNS)
    .single();
  if (error || !data) {
    return { ok: false, error: error?.code === "23505" ? "That subdomain is taken." : "Couldn't save. Please try again." };
  }
  return { ok: true, business: data as ToteBusiness };
}

/** Publish or unpublish the storefront. Live needs a contact email and an active package. */
export async function setToteBusinessLive(live: boolean): Promise<Result<{ status: "draft" | "live" }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (live) {
    const { data: biz } = await db().from("tote_businesses").select("contact_email").eq("id", id).single();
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
  packages: { id?: string; name: string; description?: string; tote_count: number; pricing_tiers: PricingTier[]; active: boolean }[],
): Promise<Result<{ packages: ToteBusinessPackage[] }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  if (!Array.isArray(packages) || packages.length > TOTE_BUSINESS_LIMITS.maxPackages) {
    return { ok: false, error: `Up to ${TOTE_BUSINESS_LIMITS.maxPackages} packages.` };
  }
  const rows = [];
  for (const [i, p] of packages.entries()) {
    const name = (p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) return { ok: false, error: `Package ${i + 1} needs a name.` };
    const totes = Math.round(Number(p.tote_count));
    if (!(totes >= 1 && totes <= TOTE_BUSINESS_LIMITS.maxToteCount)) return { ok: false, error: `${name}: totes must be 1–${TOTE_BUSINESS_LIMITS.maxToteCount}.` };
    const tiers = normalizeTiers(p.pricing_tiers);
    if (!tiers) return { ok: false, error: `${name}: each rental length needs a different number of days (1–${TOTE_BUSINESS_LIMITS.maxDurationDays}) and a price.` };
    rows.push({
      id: p.id,
      business_id: id,
      name,
      description: (p.description ?? "").trim().slice(0, 140) || null,
      tote_count: totes,
      pricing_tiers: tiers,
      active: p.active !== false,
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

  // A live storefront needs something to book.
  if (!rows.some((r) => r.active)) {
    await supabase.from("tote_businesses").update({ status: "draft" }).eq("id", id);
  }
  return { ok: true, packages: await listMyPackages() };
}

// ── Owner: bookings ──────────────────────────────────────────────────────

export async function listMyBookings(): Promise<ToteBusinessBooking[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db()
    .from("tote_business_bookings")
    .select(
      "id, package_name, tote_count, duration_days, price_cents, customer_name, customer_email, customer_phone, delivery_address, delivery_zip, delivery_date, pickup_date, notes, status, created_at",
    )
    .eq("business_id", id)
    .order("delivery_date", { ascending: true })
    .limit(500);
  return (data ?? []) as ToteBusinessBooking[];
}

export async function setBookingStatus(bookingId: string, next: BookingStatus): Promise<Result<{ status: BookingStatus }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: "Sign in to your rental business account." };
  const supabase = db();
  const { data: b } = await supabase
    .from("tote_business_bookings")
    .select("status, customer_name, customer_email, package_name, tote_count, delivery_date, pickup_date")
    .eq("id", bookingId)
    .eq("business_id", id)
    .maybeSingle();
  if (!b) return { ok: false, error: "Booking not found." };
  const current = b.status as BookingStatus;
  if (!NEXT_BOOKING_STATUSES[current].includes(next)) return { ok: false, error: `A ${current} booking can't be marked ${next}.` };

  const now = new Date().toISOString();
  const stamp = { confirmed: "confirmed_at", delivered: "delivered_at", returned: "returned_at", cancelled: "cancelled_at" } as const;
  const { error } = await supabase
    .from("tote_business_bookings")
    .update({ status: next, updated_at: now, ...(next !== "requested" ? { [stamp[next]]: now } : {}) })
    .eq("id", bookingId)
    .eq("business_id", id)
    .eq("status", current);
  if (error) return { ok: false, error: "Couldn't update the booking." };

  if (next === "confirmed" || next === "cancelled") {
    const { data: biz } = await supabase.from("tote_businesses").select("name, contact_email, contact_phone").eq("id", id).single();
    if (biz) {
      await emailCustomerStatus(biz, b, next).catch((err: unknown) => console.error("[ToteBusiness] status email failed:", err));
    }
  }
  return { ok: true, status: next };
}

// ── Public: storefront + booking request ─────────────────────────────────

export interface Storefront {
  business: Pick<ToteBusiness, "name" | "slug" | "tagline" | "logo_url" | "brand_color" | "contact_email" | "contact_phone" | "city" | "state" | "min_notice_days" | "status"> & {
    servesZips: boolean;
  };
  packages: ToteBusinessPackage[];
  /** The owner is looking at their own draft storefront */
  preview: boolean;
}

/** A storefront by slug: live ones for everyone, drafts only for their owner. */
export async function getStorefront(slug: string): Promise<Storefront | null> {
  const s = (slug ?? "").toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(s)) return null;
  const { data: biz } = await db()
    .from("tote_businesses")
    .select(`${BUSINESS_COLUMNS}, owner_id`)
    .eq("slug", s)
    .maybeSingle();
  if (!biz) return null;
  let preview = false;
  if (biz.status !== "live") {
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user || user.id !== biz.owner_id) return null;
    preview = true;
  }
  const { data: pkgs } = await db()
    .from("tote_business_packages")
    .select(PACKAGE_COLUMNS)
    .eq("business_id", biz.id)
    .eq("active", true)
    .order("sort_order");
  return {
    business: {
      name: biz.name,
      slug: biz.slug,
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
    },
    packages: (pkgs ?? []) as ToteBusinessPackage[],
    preview,
  };
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function requestToteBooking(input: {
  slug: string;
  packageId: string;
  durationDays: number;
  name: string;
  email: string;
  phone?: string;
  address: string;
  zip: string;
  deliveryDate: string;
  notes?: string;
}): Promise<Result<{ pickupDate: string }>> {
  const limited = await limit("tote-booking-request", 5, "1 h", "ip");
  if (limited) return { ok: false, error: limited };

  const supabase = db();
  const { data: biz } = await supabase
    .from("tote_businesses")
    .select("id, name, slug, status, service_zips, min_notice_days, contact_email, contact_phone, owner_id")
    .eq("slug", (input.slug ?? "").toLowerCase())
    .maybeSingle();
  if (!biz) return { ok: false, error: "This business isn't taking bookings right now." };
  if (biz.status !== "live") {
    const user = await getAuthenticatedUser().catch(() => null);
    if (!user || user.id !== biz.owner_id) return { ok: false, error: "This business isn't taking bookings right now." };
  }

  const { data: pkg } = await supabase
    .from("tote_business_packages")
    .select("id, name, tote_count, pricing_tiers, active")
    .eq("id", input.packageId)
    .eq("business_id", biz.id)
    .maybeSingle();
  if (!pkg || !pkg.active) return { ok: false, error: "Pick a package." };
  const tier = (pkg.pricing_tiers as PricingTier[]).find((t) => t.duration_days === Math.round(Number(input.durationDays)));
  if (!tier) return { ok: false, error: "Pick a rental length." };

  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = (input.email ?? "").trim().toLowerCase();
  const address = (input.address ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const zip = (input.zip ?? "").trim();
  if (!name) return { ok: false, error: "Enter your name." };
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email." };
  if (!address) return { ok: false, error: "Enter the delivery address." };
  if (!/^\d{5}$/.test(zip)) return { ok: false, error: "Enter a 5-digit ZIP code." };
  const zips = (biz.service_zips ?? []) as string[];
  if (zips.length && !zips.includes(zip)) return { ok: false, error: `${biz.name} doesn't deliver to ${zip} yet.` };

  if (!DATE_RE.test(input.deliveryDate ?? "")) return { ok: false, error: "Pick a delivery date." };
  const earliest = addDays(new Date().toISOString().slice(0, 10), biz.min_notice_days as number);
  if (input.deliveryDate < earliest) return { ok: false, error: `The earliest delivery date is ${earliest}.` };
  if (input.deliveryDate > addDays(earliest, 365)) return { ok: false, error: "Pick a date within the next year." };
  const pickupDate = addDays(input.deliveryDate, tier.duration_days);

  const row = {
    business_id: biz.id,
    package_id: pkg.id,
    package_name: pkg.name,
    tote_count: pkg.tote_count,
    duration_days: tier.duration_days,
    price_cents: tier.price_cents,
    customer_name: name,
    customer_email: email,
    customer_phone: (input.phone ?? "").trim().slice(0, 30) || null,
    delivery_address: address,
    delivery_zip: zip,
    delivery_date: input.deliveryDate,
    pickup_date: pickupDate,
    notes: (input.notes ?? "").trim().slice(0, 500) || null,
  };
  const { error } = await supabase.from("tote_business_bookings").insert(row);
  if (error) {
    console.error("[ToteBusiness] booking insert failed:", error.message);
    return { ok: false, error: "We couldn't send your request. Please try again." };
  }

  await emailNewBooking(biz, row).catch((err: unknown) => console.error("[ToteBusiness] booking emails failed:", err));
  return { ok: true, pickupDate };
}

// ── Emails ───────────────────────────────────────────────────────────────

const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function detailsTable(rows: [string, string][]): string {
  return `<table style="width:100%;font-size:14px;color:#cbd5e1;border-collapse:collapse;">${rows
    .map(
      ([k, v]) =>
        `<tr style="border-top:1px solid #1e293b;"><td style="padding:8px 0;color:#94a3b8;">${k}</td><td style="padding:8px 0;text-align:right;color:#e2e8f0;">${v}</td></tr>`,
    )
    .join("")}</table>`;
}

type BookingRow = {
  package_name: string;
  tote_count: number;
  duration_days?: number;
  price_cents?: number;
  customer_name: string;
  customer_email: string;
  customer_phone?: string | null;
  delivery_address?: string;
  delivery_date: string;
  pickup_date: string;
  notes?: string | null;
};
type BizRow = { name: string; slug?: string; contact_email: string | null; contact_phone: string | null };

async function emailNewBooking(biz: BizRow, b: BookingRow) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const rows: [string, string][] = [
    ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
    ["Delivery", fmtDate(b.delivery_date)],
    ["Pickup", fmtDate(b.pickup_date)],
    ["Price", formatCents(b.price_cents ?? 0)],
  ];
  const sends = [];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        subject: `New booking request: ${b.customer_name}, ${fmtDate(b.delivery_date)}`,
        html: emailShell(
          "New booking request",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> requested a rental.</p>
          ${detailsTable([
            ...rows,
            ["Address", escapeHtml(b.delivery_address ?? "")],
            ["Email", escapeHtml(b.customer_email)],
            ...(b.customer_phone ? ([["Phone", escapeHtml(b.customer_phone)]] as [string, string][]) : []),
            ...(b.notes ? ([["Notes", escapeHtml(b.notes)]] as [string, string][]) : []),
          ])}
          <div style="text-align:center;margin:24px 0;"><a href="${getAppUrl()}/rentals/dashboard" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;">Confirm it in your dashboard &rarr;</a></div>`,
        ),
        replyTo: b.customer_email,
      }),
    );
  }
  sends.push(
    sendTransactionalEmail({
      to: b.customer_email,
      toName: b.customer_name,
      senderName: biz.name,
      replyTo: biz.contact_email ?? undefined,
      subject: `We got your tote rental request — ${biz.name}`,
      html: emailShell(
        "Request received",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, thanks for booking with <strong>${escapeHtml(biz.name)}</strong>. We'll confirm your dates shortly.</p>
        ${detailsTable(rows)}
        ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
      ),
    }),
  );
  await Promise.all(sends);
}

async function emailCustomerStatus(biz: BizRow, b: BookingRow, status: "confirmed" | "cancelled") {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const confirmed = status === "confirmed";
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: confirmed ? `Your tote rental is confirmed — ${biz.name}` : `Your tote rental was cancelled — ${biz.name}`,
    html: emailShell(
      confirmed ? "You're booked" : "Booking cancelled",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, ${
        confirmed
          ? `<strong>${escapeHtml(biz.name)}</strong> confirmed your rental.`
          : `<strong>${escapeHtml(biz.name)}</strong> cancelled your rental request. Reply to this email if you have questions.`
      }</p>
      ${detailsTable([
        ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
        ["Delivery", fmtDate(b.delivery_date)],
        ["Pickup", fmtDate(b.pickup_date)],
      ])}`,
    ),
  });
}

/** The storefront link for the dashboard (subdomain, plus the path fallback). */
export async function getStorefrontLinks(slug: string): Promise<{ subdomain: string; path: string }> {
  const { getAppUrl } = await import("@/lib/url-helper");
  return { subdomain: storefrontUrl(slug), path: `${getAppUrl()}/t/${slug}` };
}
