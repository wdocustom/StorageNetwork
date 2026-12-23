// ═══════════════════════════════════════════════════════════════════════════
// Realtor closing gift pricing. A gift is delivered by the local tote rental
// business that covers the address, so it costs what that business charges
// its own customers for that many totes and that many days (plus its own
// delivery charge for the distance, if it has one). The business is paid
// exactly that; the realtor pays that plus Storage Network's 15%.
// ═══════════════════════════════════════════════════════════════════════════

import { distanceFeeFor, type ToteDistanceFee } from "@/lib/tote-distance-fees";

export const GIFT_MARGIN = 0.15;

export interface PricedPackage {
  tote_count: number;
  pricing_tiers: { duration_days: number; price_cents: number }[];
}

/** A package's price for this many days, or null if it can't cover them */
function tierPrice(p: PricedPackage, days: number, extraWeekCents: number): number | null {
  const tiers = (p.pricing_tiers ?? []).filter((t) => t.duration_days > 0 && t.price_cents > 0).sort((a, b) => a.duration_days - b.duration_days);
  if (!tiers.length) return null;
  const exact = tiers.find((t) => t.duration_days === days);
  if (exact) return exact.price_cents;
  const longer = tiers.find((t) => t.duration_days > days);
  const shorter = [...tiers].reverse().find((t) => t.duration_days < days);
  // A shorter rental plus extra weeks, if that's what they charge
  const viaWeeks = shorter && extraWeekCents > 0 ? shorter.price_cents + Math.ceil((days - shorter.duration_days) / 7) * extraWeekCents : null;
  const options = [longer?.price_cents ?? null, viaWeeks].filter((x): x is number => x != null);
  return options.length ? Math.min(...options) : null;
}

/**
 * What the business would charge for `totes` totes for `days` days: its
 * cheapest package with enough totes. When none is that big, its largest
 * package priced per tote. Null when it has no usable prices.
 */
export function businessPriceCents(packages: PricedPackage[], totes: number, days: number, extraWeekCents = 0): number | null {
  const priced = packages.map((p) => ({ p, price: tierPrice(p, days, extraWeekCents) })).filter((x): x is { p: PricedPackage; price: number } => x.price != null && x.p.tote_count > 0);
  if (!priced.length) return null;
  const bigEnough = priced.filter((x) => x.p.tote_count >= totes);
  if (bigEnough.length) return Math.min(...bigEnough.map((x) => x.price));
  const largest = priced.reduce((a, b) => (b.p.tote_count > a.p.tote_count ? b : a));
  return Math.ceil((largest.price * totes) / largest.p.tote_count);
}

export interface GiftQuote {
  /** What the business is paid: its own price plus its delivery charge */
  businessCents: number;
  /** Its delivery charge for this distance (in businessCents) */
  deliveryCents: number;
  /** What the realtor pays, rounded up to a whole dollar */
  realtorCents: number;
}

export function giftQuote(opts: {
  packages: PricedPackage[];
  totes: number;
  days: number;
  extraWeekCents?: number;
  distanceFees?: ToteDistanceFee[];
  miles?: number | null;
}): GiftQuote | null {
  const base = businessPriceCents(opts.packages, opts.totes, opts.days, opts.extraWeekCents ?? 0);
  if (base == null) return null;
  const deliveryCents = distanceFeeFor(opts.distanceFees ?? [], opts.miles)?.price_cents ?? 0;
  const businessCents = base + deliveryCents;
  return { businessCents, deliveryCents, realtorCents: Math.ceil((businessCents * (1 + GIFT_MARGIN)) / 100) * 100 };
}
