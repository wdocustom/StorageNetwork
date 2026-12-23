import zipcodes from "@/lib/zipcodes";

// Outside MAX Marketing clients: a tote rental with its own website that we
// find and warm up customers for. Added by an admin; no account, no booking
// site here. See supabase/migrations/224_max_clients_audiences.sql.

export const MAX_CLIENT_ZIP_CAP = 300;

/** "Totes 4 U, LLC" → "max-totes-4-u-llc" (fits the slug rule: 3–40 chars, no double dashes) */
export function maxClientSlug(name: string, suffix = ""): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/g, "");
  return ["max", base || "client", suffix].filter(Boolean).join("-").replace(/-{2,}/g, "-");
}

/** Service ZIPs: the home ZIP and every ZIP within the radius, nearest first, capped. */
export function zipsWithin(homeZip: string, miles: number): string[] {
  if (!zipcodes.lookup(homeZip)) return [];
  const r = Math.max(1, Math.min(100, Math.round(miles)));
  const found = (zipcodes.radius(homeZip, r) as (string | { zip: string })[]).map((z) => (typeof z === "string" ? z : z.zip));
  const dist = (z: string) => zipcodes.distance(homeZip, z) ?? 0;
  return [...new Set([homeZip, ...found.filter((z) => /^\d{5}$/.test(z)).sort((a, b) => dist(a) - dist(b))])].slice(0, MAX_CLIENT_ZIP_CAP);
}

/** Starting price "$99" / "99.50" → cents, or null */
export function parsePrice(raw: string): number | null {
  const m = raw.replace(/[$,\s]/g, "").match(/^\d+(\.\d{1,2})?$/);
  if (!m) return null;
  const cents = Math.round(parseFloat(m[0]) * 100);
  return cents > 0 && cents < 10_000_000 ? cents : null;
}

/** MAX Marketing on its own, for a business with its own website */
export const MAX_CLIENT_MONTHLY_CENTS = 17900;
export const MAX_CLIENT_PRICE_LABEL = "$179/month";
/** A client's first subscription: half off its first 3 months */
export const MAX_CLIENT_INTRO = { percentOff: 50, months: 3 } as const;
export const MAX_CLIENT_INTRO_LABEL = `${MAX_CLIENT_INTRO.percentOff}% off your first ${MAX_CLIENT_INTRO.months} months`;
/** Never subscribed: gets the intro */
export const maxClientIntroEligible = (status: string | null | undefined) => !status || status === "none";

export type ClientBilling = "paid" | "free";

/** Where a client stands, for the admin list and their page */
export function clientBillingState(status: string | null | undefined, comped: boolean): { on: boolean; label: string; needsPayment: boolean } {
  const s = status ?? "none";
  const on = s === "active" || s === "trialing";
  if (comped) return { on, label: on ? "Free, on" : "Free, paused", needsPayment: false };
  if (on) return { on, label: `Paid ${MAX_CLIENT_PRICE_LABEL}`, needsPayment: false };
  if (s === "past_due") return { on, label: "Payment failed", needsPayment: true };
  if (s === "canceled") return { on, label: "Canceled", needsPayment: true };
  return { on, label: "Waiting for payment", needsPayment: true };
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export interface MaxClientFieldsInput {
  name: string;
  email: string;
  phone?: string;
  website?: string;
  homeZip: string;
  radiusMiles: number | string;
  fromPrice?: string;
}

/** The tote_businesses columns for a client, or what to fix (shared by the admin form and /max sign-up). */
export function maxClientFields(
  input: MaxClientFieldsInput,
  opts: { requireWebsite?: boolean } = {}
): { ok: true; fields: Record<string, unknown> } | { ok: false; error: string } {
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) return { ok: false, error: "Enter the business name." };
  const email = (input.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "Enter the email where leads should go." };
  const website = (input.website ?? "").trim();
  const url = website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : "";
  if (url && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return { ok: false, error: "Enter a valid website, like yourtotes.com." };
  if (!url && opts.requireWebsite) return { ok: false, error: "Enter your website, where customers book." };
  const homeZip = (input.homeZip ?? "").trim();
  const place = zipcodes.lookup(homeZip);
  if (!place) return { ok: false, error: "Enter a valid 5-digit ZIP code." };
  const radius = Math.max(1, Math.min(100, Math.round(Number(input.radiusMiles) || 15)));
  const priceRaw = (input.fromPrice ?? "").trim();
  const fromCents = priceRaw ? parsePrice(priceRaw) : null;
  if (priceRaw && fromCents === null) return { ok: false, error: "Enter a starting price like 99, or leave it blank." };
  return {
    ok: true,
    fields: {
      name,
      contact_email: email,
      contact_phone: (input.phone ?? "").trim().slice(0, 30) || null,
      external_url: url || null,
      home_zip: homeZip,
      city: place.city,
      state: place.state,
      service_zips: zipsWithin(homeZip, radius),
      max_from_cents: fromCents,
      max_radius_miles: radius,
    },
  };
}
