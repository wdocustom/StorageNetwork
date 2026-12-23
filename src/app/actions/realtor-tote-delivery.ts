"use server";

import { giftBusinessesFor, quoteFor, quoteGift, type GiftBusiness } from "@/lib/server/gift-fulfillers";

// ═══════════════════════════════════════════════════════════════════════════
// Gift delivery preview: which local tote rental business would deliver a
// realtor's gift to an address, and (given a size) what it costs there. Uses
// the same list as the job assignment (src/lib/server/gift-fulfillers.ts).
// The "surcharge" and "inquire" tiers are kept for older screens; delivery
// within a business's area is always included now.
// ═══════════════════════════════════════════════════════════════════════════

export type DeliveryTier = "free" | "surcharge" | "inquire" | "no_coverage";

export interface DeliveryPreview {
  tier: DeliveryTier;
  distanceMiles: number | null;
  surchargeCents: number;
  installer: null | {
    id: string;
    displayName: string;
    email: string;
  };
  /** The local business that would deliver it */
  business: null | { name: string; slug: string };
  /** With a gift size: what the realtor pays here (the business's own price plus 15%) */
  priceCents: number | null;
  /** UI copy describing the tier, prebuilt so the client doesn't drift. */
  message: string;
}

const none = (message: string): DeliveryPreview => ({ tier: "no_coverage", distanceMiles: null, surchargeCents: 0, installer: null, business: null, priceCents: null, message });

/**
 * Who would deliver a gift to this ZIP, from the same list that gets the job
 * (src/lib/server/gift-fulfillers.ts). Delivery and pickup are included in
 * the business's area; its own charge for farther addresses is in the price.
 * Give totes and days to get the price at this address.
 */
export async function previewToteGiftDelivery(input: {
  deliveryZip: string;
  pickupZip?: string | null;
  totes?: number;
  days?: number;
  preferSlug?: string | null;
}): Promise<DeliveryPreview> {
  const zip = (input.deliveryZip ?? "").trim();
  if (!/^\d{5}$/.test(zip)) return none("Enter a 5-digit delivery ZIP to see the price there.");
  const pickup = input.pickupZip && /^\d{5}$/.test(input.pickupZip.trim()) ? input.pickupZip.trim() : null;
  const totes = input.totes && input.totes > 0 ? Math.round(input.totes) : 10;

  if (input.days) {
    const q = await quoteGift({ deliveryZip: zip, pickupZip: pickup, totes, days: input.days, preferSlug: input.preferSlug });
    if (!q) return none(NO_COVERAGE);
    return found(q.business, q.quote.realtorCents);
  }
  const list = await giftBusinessesFor(pickup && pickup !== zip ? [zip, pickup] : [zip], totes);
  if (!list.length) return none(NO_COVERAGE);
  const pick = (input.preferSlug && list.find((b) => b.slug === input.preferSlug)) || list[0];
  return found(pick, null);
}

const NO_COVERAGE =
  "No local tote rental business delivers there yet, so we can't send a gift to this address. Try a different ZIP, or write to us and we'll tell you when we're there.";

function found(b: GiftBusiness, priceCents: number | null): DeliveryPreview {
  return {
    tier: "free",
    distanceMiles: b.miles,
    surchargeCents: 0,
    installer: { id: b.ownerId, displayName: b.name, email: b.email },
    business: { name: b.name, slug: b.slug },
    priceCents,
    message: `${b.name} delivers here. Delivery and pickup are included.`,
  };
}

export interface GiftPriceOptions {
  business: { name: string; slug: string } | null;
  /** "<totes>-<days>" → what the realtor pays there, in cents */
  prices: Record<string, number>;
  message: string | null;
}

/** Prices for each gift size and length at an address, from the business that would deliver it */
export async function previewGiftPrices(input: {
  deliveryZip: string;
  pickupZip?: string | null;
  preferSlug?: string | null;
  options: { totes: number; days: number }[];
}): Promise<GiftPriceOptions> {
  const zip = (input.deliveryZip ?? "").trim();
  if (!/^\d{5}$/.test(zip)) return { business: null, prices: {}, message: null };
  const pickup = input.pickupZip && /^\d{5}$/.test(input.pickupZip.trim()) ? input.pickupZip.trim() : null;
  const options = (input.options ?? []).slice(0, 12).filter((o) => o.totes > 0 && o.totes <= 500 && o.days > 0 && o.days <= 60);
  if (!options.length) return { business: null, prices: {}, message: null };
  const smallest = Math.min(...options.map((o) => o.totes));
  const list = await giftBusinessesFor(pickup && pickup !== zip ? [zip, pickup] : [zip], smallest);
  if (!list.length) return { business: null, prices: {}, message: NO_COVERAGE };
  const ordered = input.preferSlug ? [...list.filter((b) => b.slug === input.preferSlug), ...list.filter((b) => b.slug !== input.preferSlug)] : list;
  // One business prices every option (the one that can price the most of them), so the page reads as one shop
  let best: { b: GiftBusiness; prices: Record<string, number> } | null = null;
  for (const b of ordered) {
    const prices: Record<string, number> = {};
    for (const o of options) {
      if (b.stock < o.totes) continue;
      const q = quoteFor(b, o.totes, o.days);
      if (q) prices[`${o.totes}-${o.days}`] = q.realtorCents;
    }
    if (!best || Object.keys(prices).length > Object.keys(best.prices).length) best = { b, prices };
  }
  if (!best || !Object.keys(best.prices).length) return { business: null, prices: {}, message: NO_COVERAGE };
  return { business: { name: best.b.name, slug: best.b.slug }, prices: best.prices, message: null };
}
