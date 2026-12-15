// ═══════════════════════════════════════════════════════════════════════════
// Tote rental networks: shared rules (client + server safe). A parent
// company runs its locations on the platform; each location pays the parent
// a cut of every booking. See migration 205.
// ═══════════════════════════════════════════════════════════════════════════

import { TOTE_BUSINESS_PLANS } from "@/lib/tote-business";

export type NetworkCutType = "percent" | "flat";

export interface NetworkCut {
  type: NetworkCutType;
  /** Percent (10 = 10%) or dollars per booking (25 = $25) */
  value: number;
}

/** The most a parent can take: our own 10% still has to fit inside a booking. */
export const NETWORK_CUT_LIMITS = { maxPercent: 50, maxFlatDollars: 500 } as const;

/** What a location's plan costs the parent, a month, when the parent covers it. */
export const NETWORK_SEAT_PRICE_CENTS = TOTE_BUSINESS_PLANS.own_brand.priceCents;

/** Days a collected cut waits before it's paid to the parent (card money has to clear). */
export const NETWORK_PAYOUT_HOLD_DAYS = 3;

/** Null when the cut is usable, else why not. */
export function cutProblem(cut: { type: unknown; value: unknown }): string | null {
  if (cut.type !== "percent" && cut.type !== "flat") return "Pick a percent or a flat amount.";
  const v = Number(cut.value);
  if (!Number.isFinite(v) || v < 0) return "Enter a cut of 0 or more.";
  if (cut.type === "percent" && v > NETWORK_CUT_LIMITS.maxPercent) return `A percent cut can be up to ${NETWORK_CUT_LIMITS.maxPercent}%.`;
  if (cut.type === "flat" && v > NETWORK_CUT_LIMITS.maxFlatDollars) return `A flat cut can be up to $${NETWORK_CUT_LIMITS.maxFlatDollars} per booking.`;
  return null;
}

/** Round a cut's value to what's stored: whole cents, or two-place percents. */
export function cleanCut(cut: { type: unknown; value: unknown }): NetworkCut {
  const type: NetworkCutType = cut.type === "flat" ? "flat" : "percent";
  return { type, value: Math.round(Math.max(0, Number(cut.value) || 0) * 100) / 100 };
}

/** The parent's cut of a booking that came to `totalCents` (never more than the booking). */
export function networkCutCents(cut: NetworkCut, totalCents: number): number {
  const total = Math.max(0, Math.round(totalCents));
  const v = Math.max(0, Number(cut.value) || 0);
  const cents = cut.type === "percent" ? Math.round((total * v) / 100) : Math.round(v * 100);
  return Math.min(total, cents);
}

/**
 * How much of the cut can ride on the card payment: the application fee
 * (our fee + the cut) can't exceed the charge. The rest is owed.
 */
export function collectibleNetworkCutCents(params: { totalCents: number; platformFeeCents: number; cutCents: number }): number {
  const room = Math.max(0, params.totalCents - Math.max(0, params.platformFeeCents));
  return Math.max(0, Math.min(params.cutCents, room));
}

/** "10% of each booking" / "$25 per booking" */
export function describeNetworkCut(cut: NetworkCut): string {
  const v = Number(cut.value) || 0;
  if (cut.type === "percent") return `${trim(v)}% of each booking`;
  return `$${trim(v)} per booking`;
}

function trim(v: number): string {
  return v.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

/** What customers see a location as: "Acme Totes Dallas". */
export function networkLocationName(networkName: string, location: string | null | undefined): string {
  const n = networkName.replace(/\s+/g, " ").trim();
  const l = (location ?? "").replace(/\s+/g, " ").trim();
  if (!l || n.toLowerCase().endsWith(l.toLowerCase())) return n.slice(0, 80);
  return `${n} ${l}`.slice(0, 80);
}

/** Subdomain idea for a location: "acme-totes-dallas". */
export function locationSlugIdea(networkName: string, location: string): string {
  return `${networkName} ${location}`
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 40)
    .replace(/-+$/g, "");
}
