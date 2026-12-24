// ═══════════════════════════════════════════════════════════════════════════
// Tote rental businesses — shared rules (client + server safe).
// A business has a subdomain storefront: <slug>.storage-network.app, also
// reachable at /t/<slug> (previews and before the wildcard DNS is set up).
// ═══════════════════════════════════════════════════════════════════════════

export const TOTE_BUSINESS_ROOT_DOMAIN = "storage-network.app";

/** What a booking needs beyond what's free: "3 totes", "1 dolly", "3 totes and 1 dolly" */
export const shortText = (s: { totes: number; dollies: number }) =>
  [s.totes > 0 ? `${s.totes} ${s.totes === 1 ? "tote" : "totes"}` : "", s.dollies > 0 ? `${s.dollies} ${s.dollies === 1 ? "dolly" : "dollies"}` : ""].filter(Boolean).join(" and ");

/** Subdomains a business can't take (ours, or confusable with ours). */
const RESERVED_SLUGS = new Set([
  "www", "app", "api", "admin", "dashboard", "mail", "email", "smtp", "ftp", "cdn", "static", "assets",
  "help", "support", "status", "blog", "docs", "dev", "staging", "preview", "test", "demo", "beta",
  "login", "signup", "join", "account", "billing", "pay", "payments", "checkout", "stripe",
  "storage", "storagenetwork", "storage-network", "network", "official", "team", "staff", "security",
  "rentals", "rental", "totes", "tote", "plans", "partners", "partner", "realtors", "installers",
  // Where Cloudflare sends businesses' own domains (docs/custom-domains.md)
  "sites", "domains",
]);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

/** "Acme Tote Co." → "acme-tote-co" (a starting suggestion; may still be taken). */
export function suggestSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** Null when the subdomain is usable (format-wise), else why not. */
export function slugProblem(slug: string): string | null {
  if (!SLUG_RE.test(slug) || slug.includes("--")) {
    return "Use 3–40 lowercase letters, numbers and single hyphens (not at the start or end).";
  }
  if (RESERVED_SLUGS.has(slug) || isDemoSlug(slug)) return "That name is reserved. Try another.";
  return null;
}

/**
 * Demo businesses (ours, for showing the product): "demo-…" subdomains. They
 * work as booking sites but stay out of every public listing, the sitemap,
 * and search (noindex). New businesses can't take the prefix.
 */
export function isDemoSlug(slug: string): boolean {
  return slug === "demo" || slug.startsWith("demo-");
}

/**
 * The business slug a request host points at, or null for the main site.
 * "acme.storage-network.app" → "acme"; "www.…", the apex, other hosts → null.
 */
export function slugFromHost(host: string | null | undefined): string | null {
  if (!host) return null;
  const h = host.toLowerCase().split(":")[0];
  const suffix = `.${TOTE_BUSINESS_ROOT_DOMAIN}`;
  if (!h.endsWith(suffix)) return null;
  const sub = h.slice(0, -suffix.length);
  if (!sub || sub.includes(".") || sub === "www") return null;
  return SLUG_RE.test(sub) ? sub : null;
}

/** The storefront's public URL: their own domain once it's connected (custom_domain), else the subdomain. Both work. */
export function storefrontUrl(slug: string, customDomain?: string | null): string {
  return `https://${customDomain || `${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`}`;
}

// ── Plans ─────────────────────────────────────────────────────────────────

export type ToteBusinessPlan = "network" | "own_brand";

export const TOTE_BUSINESS_PLANS: Record<ToteBusinessPlan, { name: string; priceCents: number; pitch: string; points: string[] }> = {
  network: {
    name: "Storage Network city site",
    priceCents: 11900,
    pitch: "Run under the Storage Network name in your city. No branding to set up.",
    points: ["yourcity.storage-network.app", "Branded “Storage Network <City>”"],
  },
  own_brand: {
    name: "Your own brand",
    priceCents: 8900,
    pitch: "Your business name, logo and colors on your own booking site.",
    points: ["yourname.storage-network.app", "Your logo and brand color", "Link your own website"],
  },
};

/**
 * What every plan includes besides the booking site, payments and
 * scheduling. The sales page (/rentals), its plan cards and signup's plan
 * cards (/rentals/join) all list these, word for word.
 */
export const PLAN_INCLUDES = [
  "Featured on your city's main page from day one",
  "Automated marketing that reaches locals and refers you to realtors and movers",
  "Guided Google Business Profile setup (home address stays hidden)",
  "Automatic review requests after every pickup",
  "A book-now form where customers add move details after booking",
] as const;

/** The add-on business, offered alongside either plan. */
export const TOTE_RACK_ADDON = "Add-on business: build and install tote racks for your customers";

/**
 * Installers (builders already on the network) get tote rentals for this a
 * month: realtor gift jobs plus the whole tote rental dashboard.
 */
export const INSTALLER_TOTE_PRICE_CENTS = 5900;

/** What a business's monthly plan bills: the installer rate, or its plan's price. */
export function planPriceCents(b: { plan: ToteBusinessPlan; installer_rate?: boolean | null }): number {
  return b.installer_rate ? INSTALLER_TOTE_PRICE_CENTS : TOTE_BUSINESS_PLANS[b.plan].priceCents;
}

/**
 * The tote manager (QR codes per tote, tracking, scan photos, damage
 * charges, customer move inventory). Included free with every plan since
 * Dec 2026; this is what it's worth, shown as "$14.99/month value, free".
 */
export const TOTES_ADDON_PRICE_CENTS = 1499;

/**
 * MAX with Marketing: the third package. $249 a month, or a year for the
 * price of 10 months, and it includes the Storage Network plan: once it's
 * on, the business's own monthly plan stops
 * (maxIncludesPlan; tote-business-billing hands the plan over and back).
 */
export const MAX_MARKETING_MONTHLY_CENTS = 24900;
export const MAX_MARKETING_ANNUAL_CENTS = MAX_MARKETING_MONTHLY_CENTS * 10;
/**
 * A business's first MAX checkout, monthly: the first month half off (once).
 * Not the 3-month intro offer, which is the Core plans'.
 */
export const MAX_FIRST_MONTH_PERCENT_OFF = 50;
/** Whether a business with this MAX Marketing status gets the first month half off */
export const maxFirstMonthEligible = (status: string | null | undefined) => MAX_FIRST_MONTH_PERCENT_OFF > 0 && (!status || status === "none");
/**
 * MAX with Marketing is paying this business's plan: it's on (or retrying a
 * card), and it isn't an outside MAX-only client or a network location
 * (whose parent pays its plan).
 */
export function maxIncludesPlan(b: { max_marketing_status?: string | null; max_only?: boolean | null; network_covers_plan?: boolean | null }): boolean {
  return !b.max_only && !b.network_covers_plan && subscriptionAllowsLive(b.max_marketing_status ?? "none");
}
/** What a customer pays, once per move, to inventory their totes. */
export const MOVE_INVENTORY_PRICE_CENTS = 500;

/** Storage Network's own colors, used for city sites. */
export const NETWORK_BRAND = { color: "#FFC42E", navy: "#0E1A2B" } as const;

/** "dallas" → "Dallas"; "san antonio" → "San Antonio" */
export function titleCase(s: string): string {
  return s.trim().toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** What customers see as the business's name: "Storage Network Dallas" on a city site. */
export function displayName(b: { plan: ToteBusinessPlan; name: string; city: string | null }): string {
  return b.plan === "network" ? `Storage Network${b.city ? ` ${titleCase(b.city)}` : ""}` : b.name;
}

/** Subdomain ideas for a city site: "dallas", then "dallas-tx". */
export function citySlugSuggestions(city: string, state: string): string[] {
  const c = suggestSlug(city);
  const st = suggestSlug(state).slice(0, 2);
  return [c, st ? `${c}-${st}` : "", st ? `${c}-${st}-totes` : ""].filter((x, i, a) => x && a.indexOf(x) === i && !slugProblem(x));
}

/** "Omaha, NE" → { city: "Omaha", state: "NE" } (a city typed on /rentals may carry its state) */
export function splitCity(raw: string): { city: string; state: string } {
  const m = /^(.+?),?\s*,\s*([A-Za-z]{2})\.?$/.exec(raw.trim());
  return m ? { city: m[1].trim(), state: m[2].toUpperCase() } : { city: raw.replace(/[\s,]+$/, "").trim(), state: "" };
}

/** Signup's "Where are you today?" (tote_businesses.signup_stage) */
export const SIGNUP_STAGES = [
  { stage: "starting", title: "I'm starting a tote rental business", detail: "Starter packages and prices, ready to edit" },
  { stage: "messages", title: "I take bookings by text, DM or phone", detail: "Keep your prices. Add them in a minute" },
  { stage: "website", title: "I have a website or booking software", detail: "Keep it. Point its Book button at us" },
] as const;
export type SignupStage = (typeof SIGNUP_STAGES)[number]["stage"];
export function readSignupStage(v: unknown): SignupStage | null {
  return SIGNUP_STAGES.find((s) => s.stage === v)?.stage ?? null;
}

/** Can this business go live / show its storefront on its subscription? */
export function subscriptionAllowsLive(status: string): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

/**
 * The tote manager (QR labels, tracking, dispatch scanning, customer move
 * inventory) is on: its own add-on, or included with a tote network's rate.
 */
export function toteManagerOn(_b?: { totes_addon_status?: string | null; network_id?: string | null }): boolean {
  // Included with every plan. The old add-on
  // subscription columns stay for history; they no longer gate anything.
  return true;
}

/** Customers of a tote network's locations get move inventory free. */
export function moveInventoryFree(b: { network_id?: string | null }): boolean {
  return !!b.network_id;
}

// ── Billing: monthly plan, or a cut of each booking ───────────────────────

/** How a business pays Storage Network. Always "monthly" now: per-booking pricing was retired (old rows keep the value). */
export type ToteBilling = "monthly" | "per_booking";

// ── Booking pay-down ───────────────────────────────────────────────────────
// An operator can have a share of each card booking pay toward their plan.
// The share comes out of the customer's card payment and is credited to their
// Storage Network billing account, so it comes off their next plan charge.
// Shares stop once they cover that charge; after that, no booking share.

/** The percentages an operator can pick. */
export const PAYDOWN_PERCENTS = [5, 10, 15, 20, 25] as const;

export function validPaydownPercent(p: unknown): p is number {
  return typeof p === "number" && Number.isInteger(p) && p >= 1 && p <= 50;
}

/** This booking's share toward the plan: its percentage, but never past what's left of the next charge. */
export function paydownShareCents(totalCents: number, percent: number | null | undefined, remainingCents: number): number {
  if (!percent || !validPaydownPercent(percent) || remainingCents <= 0 || totalCents <= 0) return 0;
  return Math.min(Math.round((totalCents * percent) / 100), Math.floor(remainingCents));
}


// ── Intro offer: 50% off a new business's first 3 months ──────────────────
// Monthly plans and the tote manager: half price (a Stripe coupon). Per
// booking: half the percentage. The window starts at signup.

export const INTRO_OFFER = { percentOff: 50, months: 3 } as const;

/**
 * The intro offer is for a limited number of new businesses: this many
 * signups from INTRO_SPOTS_SINCE get it (introSpotsLeft counts them), then
 * new businesses pay full price.
 */
export const INTRO_SPOTS = 22;
export const INTRO_SPOTS_SINCE = "2026-12-05T00:00:00Z";

/** Half price, rounded to the cent ($14.99 → $7.50). */
export function introCents(cents: number): number {
  return Math.round((cents * (100 - INTRO_OFFER.percentOff)) / 100);
}

/** When a business signing up now gets its intro offer until. */
export function introEndsFrom(start: Date): Date {
  const d = new Date(start);
  d.setUTCMonth(d.getUTCMonth() + INTRO_OFFER.months);
  return d;
}
export function inIntro(introEndsAt: string | null | undefined, now = new Date()): boolean {
  return !!introEndsAt && new Date(introEndsAt).getTime() > now.getTime();
}
/** Whole months of the offer left, rounding up (subscribe in month 2 → 2 discounted months). */
export function introMonthsLeft(introEndsAt: string | null | undefined, now = new Date()): number {
  if (!inIntro(introEndsAt, now)) return 0;
  const end = new Date(introEndsAt!);
  let months = (end.getUTCFullYear() - now.getUTCFullYear()) * 12 + (end.getUTCMonth() - now.getUTCMonth());
  const probe = new Date(now);
  probe.setUTCMonth(probe.getUTCMonth() + months);
  if (probe.getTime() < end.getTime()) months++;
  return Math.max(1, Math.min(INTRO_OFFER.months, months));
}

/**
 * Is this business paid up to be live and listed? An active plan.
 */
export function billingAllowsLive(b: { billing?: string | null; subscription_status: string; payments_enabled?: boolean | null }): boolean {
  // Every business is on a flat plan (pay-per-booking was retired)
  return subscriptionAllowsLive(b.subscription_status);
}

export interface PricingTier {
  duration_days: number;
  price_cents: number;
}

export const TOTE_BUSINESS_LIMITS = {
  maxPackages: 12,
  maxTiers: 6,
  maxDurationDays: 90,
  maxPriceCents: 1_000_000,
  maxToteCount: 500,
  maxServiceZips: 300,
} as const;

/** Clean and validate pricing tiers: whole days, whole cents, unique durations, sorted. */
export function normalizeTiers(raw: unknown): PricingTier[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > TOTE_BUSINESS_LIMITS.maxTiers) return null;
  const tiers: PricingTier[] = [];
  for (const t of raw) {
    const d = Math.round(Number((t as PricingTier)?.duration_days));
    const p = Math.round(Number((t as PricingTier)?.price_cents));
    if (!(d >= 1 && d <= TOTE_BUSINESS_LIMITS.maxDurationDays)) return null;
    if (!(p >= 0 && p <= TOTE_BUSINESS_LIMITS.maxPriceCents)) return null;
    if (tiers.some((x) => x.duration_days === d)) return null;
    tiers.push({ duration_days: d, price_cents: p });
  }
  return tiers.sort((a, b) => a.duration_days - b.duration_days);
}

/** "75201, 75202 75203" → ["75201","75202","75203"] (unique, 5-digit only). */
export function parseZips(raw: string): string[] {
  return Array.from(new Set(raw.match(/\b\d{5}\b/g) ?? [])).slice(0, TOTE_BUSINESS_LIMITS.maxServiceZips);
}

export const formatCents = (c: number) =>
  `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const BOOKING_STATUSES = ["requested", "confirmed", "delivered", "returned", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Which status changes a business may make from each status. */
export const NEXT_BOOKING_STATUSES: Record<BookingStatus, BookingStatus[]> = {
  requested: ["confirmed", "cancelled"],
  confirmed: ["delivered", "cancelled"],
  delivered: ["returned"],
  returned: [],
  cancelled: [],
};

/** A starter catalog so a new business isn't empty (they edit prices). */
/** What one moving tote costs a new business (before sales tax): the earnings math on /rentals. */
export const TOTE_UNIT_CENTS = 697;

export const STARTER_PACKAGES: { name: string; description: string; tote_count: number; pricing_tiers: PricingTier[] }[] = [
  { name: "Studio", description: "Studio or 1-bedroom move", tote_count: 15, pricing_tiers: [{ duration_days: 7, price_cents: 7900 }, { duration_days: 14, price_cents: 9900 }] },
  { name: "Home", description: "2–3 bedroom home", tote_count: 30, pricing_tiers: [{ duration_days: 7, price_cents: 12900 }, { duration_days: 14, price_cents: 15900 }] },
  { name: "Large home", description: "4+ bedrooms", tote_count: 50, pricing_tiers: [{ duration_days: 7, price_cents: 18900 }, { duration_days: 14, price_cents: 22900 }] },
];

/** Readable text color on a brand-colored background (dark on light colors, white on dark). */
export function brandInk(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast vs white (1.05/(L+0.05)) against contrast vs near-black #0F172A (L≈0.0089)
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0589 ? "#FFFFFF" : "#0F172A";
}
