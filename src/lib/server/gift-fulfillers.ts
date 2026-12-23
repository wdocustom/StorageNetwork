import "server-only";
import zipcodes from "@/lib/zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { giftQuote, type GiftQuote, type PricedPackage } from "@/lib/gift-pricing";
import { plannedWeekCents, resolveTerms } from "@/lib/tote-agreement";
import { readDistanceFees } from "@/lib/tote-distance-fees";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";

// Who can deliver a realtor's closing gift: tote rental businesses with gifts
// switched on, a paid-up plan, a Stripe account to be paid into, enough gift
// totes, and the delivery (and pickup) ZIP in their area. The same list
// prices the gift at checkout and picks who gets the job, so a realtor is
// never charged for a gift nobody can deliver.

export interface GiftBusiness {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  homeZip: string | null;
  stock: number;
  capacity: number;
  slug: string;
  miles: number | null;
  packages: PricedPackage[];
  extraWeekCents: number;
  distanceFees: ReturnType<typeof readDistanceFees>;
}

type Row = {
  id: string;
  owner_id: string;
  slug: string;
  plan: string;
  name: string;
  city: string | null;
  contact_email: string | null;
  home_zip: string | null;
  gift_tote_stock: number;
  gift_capacity: number;
  agreement_terms: unknown;
  distance_fees: unknown;
  profiles: { first_name: string | null; last_name: string | null; email: string | null; stripe_account_id: string | null } | null;
  tote_business_packages: (PricedPackage & { active: boolean | null })[] | null;
};

const ACTIVE_GIFT_STATUSES = ["assigned", "delivered"];

/** Businesses that could deliver a gift of `totes` totes to these ZIPs (closest first) */
export async function giftBusinessesFor(zips: string[], totes: number, opts: { checkCapacity?: boolean } = {}): Promise<GiftBusiness[]> {
  const db = getServiceClient();
  const required = Array.from(new Set(zips.filter((z) => /^\d{5}$/.test(z))));
  if (!required.length) return [];
  const { data } = await db
    .from("tote_businesses")
    .select(
      "id, owner_id, slug, plan, name, city, contact_email, home_zip, gift_tote_stock, gift_capacity, agreement_terms, distance_fees, profiles!tote_businesses_owner_id_fkey ( first_name, last_name, email, stripe_account_id ), tote_business_packages ( tote_count, pricing_tiers, active )",
    )
    .eq("realtor_gifts_opt_in", true)
    .in("subscription_status", ["active", "trialing", "past_due"])
    .gte("gift_tote_stock", totes)
    .contains("service_zips", required)
    .not("owner_id", "is", null)
    .limit(20);

  const out: GiftBusiness[] = [];
  for (const b of (data ?? []) as unknown as Row[]) {
    const owner = b.profiles;
    if (!owner?.stripe_account_id) continue;
    if (opts.checkCapacity) {
      const { count } = await db.from("tote_rental_gifts").select("id", { count: "exact", head: true }).eq("fulfiller_business_id", b.id).in("status", ACTIVE_GIFT_STATUSES);
      if ((count ?? 0) >= b.gift_capacity) continue;
    }
    const miles = b.home_zip ? zipcodes.distance(b.home_zip, required[0]) : null;
    out.push({
      id: b.id,
      ownerId: b.owner_id,
      name: displayName({ plan: b.plan as ToteBusinessPlan, name: b.name, city: b.city }),
      email: (b.contact_email || owner.email || "") as string,
      firstName: owner.first_name,
      lastName: owner.last_name,
      homeZip: b.home_zip,
      stock: b.gift_tote_stock,
      capacity: b.gift_capacity,
      slug: b.slug,
      miles: miles == null ? null : Math.round(miles),
      packages: (b.tote_business_packages ?? []).filter((p) => p.active !== false),
      extraWeekCents: plannedWeekCents(resolveTerms(b.agreement_terms)),
      distanceFees: readDistanceFees(b.distance_fees),
    });
  }
  return out.sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999));
}

export function quoteFor(b: GiftBusiness, totes: number, days: number): GiftQuote | null {
  return giftQuote({ packages: b.packages, totes, days, extraWeekCents: b.extraWeekCents, distanceFees: b.distanceFees, miles: b.miles });
}

/**
 * The gift's price at this address: the business that would deliver it (the
 * one asked for when it covers the address, otherwise the closest) and its quote.
 */
export async function quoteGift(input: {
  deliveryZip: string;
  pickupZip?: string | null;
  totes: number;
  days: number;
  preferSlug?: string | null;
}): Promise<{ business: GiftBusiness; quote: GiftQuote } | null> {
  const zips = [input.deliveryZip, ...(input.pickupZip && input.pickupZip !== input.deliveryZip ? [input.pickupZip] : [])];
  const all = await giftBusinessesFor(zips, input.totes);
  const ordered = input.preferSlug ? [...all.filter((b) => b.slug === input.preferSlug), ...all.filter((b) => b.slug !== input.preferSlug)] : all;
  for (const business of ordered) {
    const quote = quoteFor(business, input.totes, input.days);
    if (quote) return { business, quote };
  }
  return null;
}
