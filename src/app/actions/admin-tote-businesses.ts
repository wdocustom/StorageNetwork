"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { mergeDetails, reportedDetails } from "@/lib/pack-details";
import { blank, FILLED_FIELDS, readPrefilled } from "@/lib/pack-prefilled";
import { fillBusiness, gatherDetails } from "@/lib/server/pack-details";
import type { PlanBill } from "@/lib/plan-bill";
import { BILL_COLUMNS, mainPlan, planBill, type BillRow } from "@/lib/server/plan-bill";
import { MAX_FIRST_MONTH_PERCENT_OFF } from "@/lib/tote-business";
import { bookingStripe } from "@/lib/server/tote-booking-payments";

// ═══════════════════════════════════════════════════════════════════════════
// Admin: every tote rental business, with its owner, setup, billing, Stripe
// and activity. Admin only (profiles.is_admin): every function checks.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const DAY = 86_400_000;

async function isAdmin(): Promise<boolean> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return false;
  const { data } = await db().from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  return data?.is_admin === true;
}

export type StripeState = "not_started" | "incomplete" | "ready" | "unknown";

export interface AdminToteBusiness {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  billing: string | null;
  installerRate: boolean;
  subscriptionStatus: string;
  /** What they pay us, from Stripe */
  bill: PlanBill;
  /** Where half-off months go: their subscription, or saved for MAX with Marketing */
  halfOff: "now" | "later" | null;
  totesAddonStatus: string | null;
  city: string | null;
  state: string | null;
  homeZip: string | null;
  serviceRadiusMiles: number | null;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  legalName: string | null;
  createdAt: string;
  realtorGifts: boolean;
  owner: { id: string; name: string; email: string | null; phone: string | null; isInstaller: boolean };
  stripe: StripeState;
  cardPaymentsOn: boolean;
  setup: { label: string; done: boolean }[];
  /** What we filled in for them (labels), or null */
  filledIn: string[] | null;
  /** Settings we could fill in for them that are still blank */
  blanks: string[];
  packages: number;
  totes: number;
  bookings: { total: number; last30: number; upcoming: number; paidCents: number; lastAt: string | null };
  messages: number;
  reviews: { count: number; avg: number | null };
  contacts: number;
  launchCall: { date: string; time: string } | null;
  lastActivityAt: string | null;
}

export interface ToteActivityEvent {
  at: string;
  businessId: string;
  businessName: string;
  kind: "signup" | "booking" | "message" | "review" | "launch_call";
  text: string;
}

async function stripeStates(accounts: string[]): Promise<Map<string, StripeState>> {
  const out = new Map<string, StripeState>();
  const stripe = bookingStripe();
  await Promise.all(
    accounts.map(async (acct) => {
      if (!stripe) return out.set(acct, "unknown");
      try {
        const a = await stripe.accounts.retrieve(acct);
        out.set(acct, a.charges_enabled ? "ready" : "incomplete");
      } catch {
        out.set(acct, "unknown");
      }
    }),
  );
  return out;
}

/** Paying a plan of ours now, or could start MAX with Marketing later. Free and network-paid: neither. */
const halfOffWhere = (b: BillRow): AdminToteBusiness["halfOff"] => {
  const p = mainPlan(b);
  if (b.max_comped || (b.network_covers_plan && !p.max)) return null;
  if (!b.max_only && p.status === "active") return p.subId ? "now" : null;
  return p.status === "past_due" ? null : "later";
};

const countBy = (rows: { business_id: string }[] | null) => {
  const m = new Map<string, number>();
  for (const r of rows ?? []) m.set(r.business_id, (m.get(r.business_id) ?? 0) + 1);
  return m;
};

const latest = (...dates: (string | null | undefined)[]) => dates.filter(Boolean).sort().at(-1) ?? null;

/** Every business, or just one */
export async function getAdminToteBusinesses(onlyId?: string): Promise<{ ok: true; businesses: AdminToteBusiness[] } | { ok: false; error: string }> {
  if (!(await isAdmin())) return { ok: false, error: "Admins only." };
  const d = db();
  if (onlyId !== undefined && !/^[0-9a-f-]{36}$/i.test(onlyId)) return { ok: true, businesses: [] };
  let q = d
    .from("tote_businesses")
    .select(
      "id, owner_id, name, slug, plan, status, billing, installer_rate, subscription_status, stripe_subscription_id, network_covers_plan, max_only, max_comped, max_marketing_status, max_marketing_subscription_id, max_intro_months, intro_ends_at, totes_addon_status, city, state, home_zip, service_radius_miles, service_zips, contact_email, contact_phone, website_url, legal_name, logo_url, tagline, instagram_url, facebook_url, google_url, prefilled, agreement_updated_at, payments_enabled, realtor_gifts_opt_in, created_at, updated_at",
    )
    .order("created_at", { ascending: false });
  if (onlyId) q = q.eq("id", onlyId);
  const { data: bizRows, error } = await q;
  if (error || !bizRows) return { ok: false, error: error?.message ?? "Couldn't load businesses." };
  const ids = bizRows.map((b) => b.id as string);
  const ownerIds = bizRows.map((b) => b.owner_id as string | null).filter((id): id is string => !!id);
  if (!ids.length) return { ok: true, businesses: [] };

  const [owners, bookings, packages, totes, messages, reviews, contacts, calls] = await Promise.all([
    d.from("profiles").select("id, email, first_name, last_name, phone, slug, service_zip, stripe_account_id").in("id", ownerIds),
    d.from("tote_business_bookings").select("business_id, status, price_cents, payment_status, delivery_date, created_at").in("business_id", ids).eq("is_seed", false),
    d.from("tote_business_packages").select("business_id").eq("active", true).in("business_id", ids),
    d.from("totes").select("business_id").is("retired_at", null).eq("is_seed", false).in("business_id", ids),
    d.from("tote_business_messages").select("business_id, created_at").in("business_id", ids),
    d.from("tote_business_reviews").select("business_id, rating, created_at").in("business_id", ids),
    d.from("tote_business_contacts").select("business_id").in("business_id", ids).eq("is_seed", false),
    d.from("demo_bookings").select("business_id, date, time, created_at").eq("topic", "tote_launch").eq("status", "confirmed").in("business_id", ids).order("date", { ascending: false }),
  ]);

  const ownerById = new Map((owners.data ?? []).map((o) => [o.id as string, o]));
  const accounts = [...new Set((owners.data ?? []).map((o) => o.stripe_account_id as string | null).filter((a): a is string => !!a))];
  const [stripe, bills] = await Promise.all([stripeStates(accounts), Promise.all(bizRows.map((b) => planBill(b as unknown as BillRow)))]);
  const pkgCount = countBy(packages.data as { business_id: string }[]);
  const toteCount = countBy(totes.data as { business_id: string }[]);
  const msgCount = countBy(messages.data as { business_id: string }[]);
  const contactCount = countBy(contacts.data as { business_id: string }[]);
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  const businesses: AdminToteBusiness[] = bizRows.map((b, i) => {
    const id = b.id as string;
    const o = ownerById.get(b.owner_id as string);
    const acct = (o?.stripe_account_id as string | null) ?? null;
    const bks = (bookings.data ?? []).filter((x) => x.business_id === id);
    const live = bks.filter((x) => x.status !== "cancelled");
    const revs = (reviews.data ?? []).filter((x) => x.business_id === id);
    const msgs = (messages.data ?? []).filter((x) => x.business_id === id);
    const call = (calls.data ?? []).find((x) => x.business_id === id);
    const hasArea = !!(b.home_zip && b.service_radius_miles) || ((b.service_zips as string[] | null)?.length ?? 0) > 0;
    const stripeState: StripeState = acct ? (stripe.get(acct) ?? "unknown") : "not_started";
    return {
      id,
      name: b.name as string,
      slug: b.slug as string,
      plan: b.plan as string,
      status: b.status as string,
      billing: (b.billing as string | null) ?? null,
      installerRate: b.installer_rate === true,
      subscriptionStatus: (b.subscription_status as string) ?? "none",
      bill: bills[i],
      halfOff: halfOffWhere(b as unknown as BillRow),
      totesAddonStatus: (b.totes_addon_status as string | null) ?? null,
      city: (b.city as string | null) ?? null,
      state: (b.state as string | null) ?? null,
      homeZip: (b.home_zip as string | null) ?? null,
      serviceRadiusMiles: (b.service_radius_miles as number | null) ?? null,
      contactEmail: (b.contact_email as string | null) ?? null,
      contactPhone: (b.contact_phone as string | null) ?? null,
      websiteUrl: (b.website_url as string | null) ?? null,
      legalName: (b.legal_name as string | null) ?? null,
      createdAt: b.created_at as string,
      realtorGifts: b.realtor_gifts_opt_in === true,
      owner: {
        id: b.owner_id as string,
        name: [o?.first_name, o?.last_name].filter(Boolean).join(" ") || "—",
        email: (o?.email as string | null) ?? null,
        phone: (o?.phone as string | null) ?? null,
        isInstaller: Boolean((o?.slug as string | null)?.trim() || (o?.service_zip as string | null)?.trim()),
      },
      stripe: stripeState,
      cardPaymentsOn: b.payments_enabled === true,
      setup: [
        { label: "Logo", done: !!b.logo_url },
        { label: "Service area", done: hasArea },
        { label: "Packages", done: (pkgCount.get(id) ?? 0) > 0 },
        { label: "Rental agreement", done: !!(b.legal_name && b.agreement_updated_at) },
        { label: "Stripe connected", done: stripeState === "ready" },
        { label: "Subscription", done: ["free", "network", "promo", "full", "past_due", "ending"].includes(bills[i].kind) },
        { label: "Live", done: b.status === "live" },
      ],
      filledIn: readPrefilled(b.prefilled)?.fields.map((k) => FILLED_FIELDS[k].label) ?? null,
      blanks: ["contact_phone", "home_zip", "legal_name", "instagram_url", "facebook_url", "google_url", ...(b.plan === "own_brand" ? ["website_url", "tagline"] : [])].filter((k) => blank((b as Record<string, unknown>)[k])),
      packages: pkgCount.get(id) ?? 0,
      totes: toteCount.get(id) ?? 0,
      bookings: {
        total: live.length,
        last30: live.filter((x) => now - new Date(x.created_at as string).getTime() < 30 * DAY).length,
        upcoming: live.filter((x) => (x.delivery_date as string) >= today && ["requested", "confirmed"].includes(x.status as string)).length,
        paidCents: live.filter((x) => x.payment_status === "paid").reduce((s, x) => s + ((x.price_cents as number) ?? 0), 0),
        lastAt: latest(...bks.map((x) => x.created_at as string)),
      },
      messages: msgCount.get(id) ?? 0,
      reviews: { count: revs.length, avg: revs.length ? Math.round((revs.reduce((s, r) => s + (r.rating as number), 0) / revs.length) * 10) / 10 : null },
      contacts: contactCount.get(id) ?? 0,
      launchCall: call ? { date: call.date as string, time: (call.time as string).slice(0, 5) } : null,
      lastActivityAt: latest(b.updated_at as string, ...bks.map((x) => x.created_at as string), ...msgs.map((x) => x.created_at as string), ...revs.map((x) => x.created_at as string)),
    };
  });
  return { ok: true, businesses };
}

export interface ToteActivityReport {
  totals: { businesses: number; newInRange: number; live: number; paying: number; stripeReady: number; launchCalls: number; bookingsInRange: number; paidCentsInRange: number };
  feed: ToteActivityEvent[];
}

export async function getToteBusinessActivity(rangeDays: number): Promise<{ ok: true; report: ToteActivityReport } | { ok: false; error: string }> {
  const res = await getAdminToteBusinesses();
  if (!res.ok) return res;
  const since = new Date(Date.now() - rangeDays * DAY).toISOString();
  const d = db();
  const name = new Map(res.businesses.map((b) => [b.id, b.name]));
  const ids = res.businesses.map((b) => b.id);
  const [bookings, messages, reviews, calls] = ids.length
    ? await Promise.all([
        d.from("tote_business_bookings").select("business_id, package_name, tote_count, price_cents, payment_status, status, created_at").in("business_id", ids).eq("is_seed", false).gte("created_at", since),
        d.from("tote_business_messages").select("business_id, name, created_at").in("business_id", ids).gte("created_at", since),
        d.from("tote_business_reviews").select("business_id, rating, created_at").in("business_id", ids).gte("created_at", since),
        d.from("demo_bookings").select("business_id, date, time, created_at").eq("topic", "tote_launch").in("business_id", ids).gte("created_at", since),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const feed: ToteActivityEvent[] = [];
  const push = (businessId: string, at: string, kind: ToteActivityEvent["kind"], text: string) =>
    feed.push({ at, businessId, businessName: name.get(businessId) ?? "Unknown", kind, text });
  for (const b of res.businesses) if (b.createdAt >= since) push(b.id, b.createdAt, "signup", `Signed up${b.owner.isInstaller ? " (installer)" : ""}`);
  for (const x of bookings.data ?? [])
    push(x.business_id as string, x.created_at as string, "booking", `Booking: ${x.package_name}, ${x.tote_count} totes, $${Math.round(((x.price_cents as number) ?? 0) / 100)}${x.payment_status === "paid" ? " paid" : ""}${x.status === "cancelled" ? " (cancelled)" : ""}`);
  for (const x of messages.data ?? []) push(x.business_id as string, x.created_at as string, "message", `Message from ${x.name}`);
  for (const x of reviews.data ?? []) push(x.business_id as string, x.created_at as string, "review", `${x.rating}-star review`);
  for (const x of calls.data ?? []) push(x.business_id as string, x.created_at as string, "launch_call", `Booked a launch call for ${x.date} ${(x.time as string).slice(0, 5)} CT`);
  feed.sort((a, b) => b.at.localeCompare(a.at));

  const inRange = (bookings.data ?? []).filter((x) => x.status !== "cancelled");
  return {
    ok: true,
    report: {
      totals: {
        businesses: res.businesses.length,
        newInRange: res.businesses.filter((b) => b.createdAt >= since).length,
        live: res.businesses.filter((b) => b.status === "live").length,
        paying: res.businesses.filter((b) => ["promo", "full", "past_due", "ending"].includes(b.bill.kind)).length,
        stripeReady: res.businesses.filter((b) => b.stripe === "ready").length,
        launchCalls: (calls.data ?? []).length,
        bookingsInRange: inRange.length,
        paidCentsInRange: inRange.filter((x) => x.payment_status === "paid").reduce((s, x) => s + ((x.price_cents as number) ?? 0), 0),
      },
      feed: feed.slice(0, 60),
    },
  };
}

// ── Half off ──────────────────────────────────────────────────────────────

/**
 * Give a business half off. Paying already: its next `months` bills (this
 * replaces any discount it has). Not on the platform's plans yet, or on Leads
 * Only: saved for when it starts MAX with Marketing; 0 takes that back.
 */
export async function adminSetHalfOff(businessId: string, months: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await isAdmin())) return { ok: false, error: "Admin only." };
  if (!Number.isInteger(months) || months < 0 || months > 12) return { ok: false, error: "Pick 1 to 12 months." };
  const { data } = await db().from("tote_businesses").select(BILL_COLUMNS).eq("id", businessId).maybeSingle();
  if (!data) return { ok: false, error: "Not found." };
  const b = data as unknown as BillRow;
  const where = halfOffWhere(b);
  if (!where) return { ok: false, error: "There's nothing to discount on this plan." };
  if (where === "later") {
    const { error } = await db().from("tote_businesses").update({ max_intro_months: months || null, updated_at: new Date().toISOString() }).eq("id", businessId);
    return error ? { ok: false, error: "Couldn't save." } : { ok: true };
  }
  if (!months) return { ok: false, error: "Pick 1 to 12 months." };
  const stripe = bookingStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up." };
  try {
    const sub = await stripe.subscriptions.retrieve(mainPlan(b).subId!);
    const item = sub.items.data[0];
    if (sub.status !== "active" || !item || sub.cancel_at_period_end) return { ok: false, error: "Their plan isn't active, or it's set to cancel." };
    if (item.price.recurring?.interval !== "month") return { ok: false, error: "They pay by the year. Change that in Stripe." };
    const coupon = await stripe.coupons.create(
      { percent_off: MAX_FIRST_MONTH_PERCENT_OFF, duration: "repeating", duration_in_months: months, max_redemptions: 1, name: `${MAX_FIRST_MONTH_PERCENT_OFF}% off ${months} ${months === 1 ? "month" : "months"}` },
    );
    // Only the discount changes: nothing is charged now
    await stripe.subscriptions.update(sub.id, { discounts: [{ coupon: coupon.id }], proration_behavior: "none" });
    return { ok: true };
  } catch (e) {
    console.error("[admin-tote-businesses] half off failed:", businessId, (e as Error)?.message ?? e);
    return { ok: false, error: "Stripe didn't take that. Nothing changed." };
  }
}

// ── Helping them set up ───────────────────────────────────────────────────

type Fill = { ok: true; filled: string[] } | { ok: false; error: string };

/** Read their website again and fill in whatever is still blank */
export async function adminFillFromWebsite(businessId: string): Promise<Fill> {
  if (!(await isAdmin())) return { ok: false, error: "Admin only." };
  const { data: b } = await db().from("tote_businesses").select("id, name, city, state, website_url").eq("id", businessId).maybeSingle();
  if (!b) return { ok: false, error: "Not found." };
  if (!b.website_url) return { ok: false, error: "No website saved. Add it below first." };
  const d = await gatherDetails({ name: b.name as string, website: b.website_url as string, area: [b.city, b.state].filter(Boolean).join(", ") }, b.id as string).catch(() => null);
  if (!d) return { ok: false, error: "Their website didn't answer. Try again in a minute." };
  return { ok: true, filled: await fillBusiness(businessId, d, { area: d.zip ?? false }) };
}

/** Fill in blanks by hand. Anything the owner already set is left alone. */
export async function adminFillBlanks(businessId: string, input: Record<string, string>): Promise<Fill> {
  if (!(await isAdmin())) return { ok: false, error: "Admin only." };
  const text = (k: string, max: number) => (input[k] ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  const d = mergeDetails(reportedDetails({ phone: input.phone, instagram: input.instagram, facebook: input.facebook, google: input.google, zip: (input.zip ?? "").trim(), radiusMiles: input.radius }), {
    tagline: text("tagline", 140),
    legalName: text("legalName", 100),
  });
  const typed = (k: string) => !!(input[k] ?? "").trim();
  const bad = (["phone", "instagram", "facebook", "google", "zip"] as const).find((k) => typed(k) && !d[k]);
  if (bad) return { ok: false, error: `Check the ${bad === "zip" ? "ZIP code" : bad}.` };
  let website = text("website", 200);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s/]+\.\S+$/i.test(website)) return { ok: false, error: "Check the website." };
  return { ok: true, filled: await fillBusiness(businessId, d, { website, area: d.zip ?? false }) };
}
