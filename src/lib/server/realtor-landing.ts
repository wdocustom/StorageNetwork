import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { giftQuote, type PricedPackage } from "@/lib/gift-pricing";
import { plannedWeekCents, resolveTerms } from "@/lib/tote-agreement";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";

// What /realtors shows: the gift sizes, priced by real local businesses (their
// own price plus 15%). With ?from=<slug>, that business's prices and name.

export const GIFT_SIZES = [20, 30, 40, 50] as const;
export const GIFT_DAYS = [7, 14] as const;

export interface LocalGift {
  name: string;
  slug: string;
  area: string | null;
  color: string | null;
  /** "<totes>-<days>" → what the realtor pays */
  prices: Record<string, number>;
}

type Row = {
  slug: string;
  plan: string;
  name: string;
  city: string | null;
  state: string | null;
  brand_color: string | null;
  agreement_terms: unknown;
  tote_business_packages: (PricedPackage & { active: boolean | null })[] | null;
};

const SELECT = "slug, plan, name, city, state, brand_color, agreement_terms, tote_business_packages ( tote_count, pricing_tiers, active )";

function pricesFor(b: Row): Record<string, number> {
  const packages = (b.tote_business_packages ?? []).filter((p) => p.active !== false);
  const extra = plannedWeekCents(resolveTerms(b.agreement_terms));
  const out: Record<string, number> = {};
  for (const totes of GIFT_SIZES)
    for (const days of GIFT_DAYS) {
      const q = giftQuote({ packages, totes, days, extraWeekCents: extra });
      if (q) out[`${totes}-${days}`] = q.realtorCents;
    }
  return out;
}

const giftBusinesses = () =>
  getServiceClient()
    .from("tote_businesses")
    .select(SELECT)
    .eq("realtor_gifts_opt_in", true)
    .eq("status", "live")
    .in("subscription_status", ["active", "trialing", "past_due"]);

/** The business a realtor came from, when it takes gift jobs */
export async function localGiftBusiness(slug: string | null | undefined): Promise<LocalGift | null> {
  if (!slug || !/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const { data } = await giftBusinesses().eq("slug", slug).maybeSingle();
  if (!data) return null;
  const b = data as unknown as Row;
  const prices = pricesFor(b);
  if (!Object.keys(prices).length) return null;
  return {
    name: displayName({ plan: b.plan as ToteBusinessPlan, name: b.name, city: b.city }),
    slug: b.slug,
    area: [b.city, b.state].filter(Boolean).join(", ") || null,
    color: b.brand_color && /^#[0-9a-f]{6}$/i.test(b.brand_color) ? b.brand_color : null,
    prices,
  };
}

/** Each size's lowest and highest price across the businesses that take gifts (for the page without ?from) */
export async function giftPriceRanges(): Promise<Record<string, { low: number; high: number }>> {
  const { data } = await giftBusinesses().limit(200);
  const out: Record<string, { low: number; high: number }> = {};
  for (const b of (data ?? []) as unknown as Row[]) {
    for (const [k, v] of Object.entries(pricesFor(b))) {
      const r = out[k];
      out[k] = r ? { low: Math.min(r.low, v), high: Math.max(r.high, v) } : { low: v, high: v };
    }
  }
  return out;
}
