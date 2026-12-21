import zipcodes from "zipcodes";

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
