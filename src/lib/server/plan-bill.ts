import "server-only";

import type Stripe from "stripe";
import { bookingStripe } from "@/lib/server/tote-booking-payments";
import { MAX_CLIENT_INTRO, MAX_CLIENT_MONTHLY_CENTS, maxClientIntroEligible } from "@/lib/max-clients";
import { billFromSubscription, billMoney, billDay, type PlanBill, type SubLike } from "@/lib/plan-bill";
import { MAX_MARKETING_MONTHLY_CENTS, TOTE_BUSINESS_PLANS, inIntro, introCents, introMonthsLeft, planPriceCents, subscriptionAllowsLive, type ToteBusinessPlan } from "@/lib/tote-business";

// What each rental business pays us, read from Stripe (rules: src/lib/plan-bill.ts).

export const BILL_COLUMNS =
  "plan, installer_rate, subscription_status, stripe_subscription_id, network_covers_plan, max_only, max_comped, max_marketing_status, max_marketing_subscription_id, max_intro_months, intro_ends_at";

export interface BillRow {
  plan: string;
  installer_rate?: boolean | null;
  subscription_status?: string | null;
  stripe_subscription_id?: string | null;
  network_covers_plan?: boolean | null;
  max_only?: boolean | null;
  max_comped?: boolean | null;
  max_marketing_status?: string | null;
  max_marketing_subscription_id?: string | null;
  max_intro_months?: number | null;
  intro_ends_at?: string | null;
}

const on = (s: string | null | undefined) => subscriptionAllowsLive(s ?? "none") || s === "past_due";

/** The plan they're on and the subscription that pays for it */
export function mainPlan(b: BillRow): { name: string; status: string; subId: string | null; cents: number; max: boolean } {
  if (b.max_only) return { name: "Leads Only", status: b.max_marketing_status ?? "none", subId: b.max_marketing_subscription_id ?? null, cents: MAX_CLIENT_MONTHLY_CENTS, max: false };
  if (on(b.max_marketing_status)) return { name: "MAX with Marketing", status: b.max_marketing_status!, subId: b.max_marketing_subscription_id ?? null, cents: MAX_MARKETING_MONTHLY_CENTS, max: true };
  const plan = b.plan as ToteBusinessPlan;
  return { name: b.installer_rate ? "Installer rate" : TOTE_BUSINESS_PLANS[plan].name, status: b.subscription_status ?? "none", subId: b.stripe_subscription_id ?? null, cents: planPriceCents({ plan, installer_rate: b.installer_rate }), max: false };
}

function offerFor(b: BillRow, status: string): string | null {
  // Already on MAX: any deal is on the subscription
  const months = !b.max_only && on(b.max_marketing_status) ? null : b.max_intro_months;
  const deal = months ? `${months === 1 ? "1 month" : `${months} months`} of MAX with Marketing at half off is saved, and starts when they switch to it.` : null;
  if (deal) return deal;
  if (on(status)) return null;
  if (b.max_only) return maxClientIntroEligible(status) ? `Half off the first ${MAX_CLIENT_INTRO.months} months when it starts.` : null;
  if (b.installer_rate || !inIntro(b.intro_ends_at)) return null;
  const n = introMonthsLeft(b.intro_ends_at);
  return `Half off is waiting: ${billMoney(introCents(planPriceCents({ plan: b.plan as ToteBusinessPlan })))}/month for ${n === 1 ? "1 month" : `${n} months`} if started today. The offer ends ${billDay(b.intro_ends_at!)}.`;
}

export async function planBill(b: BillRow, stripe: Stripe | null = bookingStripe()): Promise<PlanBill> {
  const p = mainPlan(b);
  const flat = (kind: PlanBill["kind"], fullCents: number | null = p.cents): PlanBill => ({
    plan: p.name, kind, fullCents, per: "month", percentOff: null, lastPaid: null, upcoming: [], fullFrom: null, endsAt: null, offer: offerFor(b, p.status),
  });
  if ((b.max_only || p.max) && b.max_comped) return flat(subscriptionAllowsLive(p.status) ? "free" : "none", 0);
  if (b.network_covers_plan && !p.max) return flat(on(p.status) ? "network" : "none");
  // On, with nothing billing it: we gave it to them
  if (!p.subId) return flat(on(p.status) ? "free" : p.status === "canceled" ? "canceled" : "none");
  if (p.status === "canceled" || p.status === "none") return flat(p.status);
  if (!stripe) return flat("unknown");
  try {
    const sub = await stripe.subscriptions.retrieve(p.subId, { expand: ["latest_invoice", "discounts.source.coupon"] });
    return { ...billFromSubscription(p.name, sub as unknown as SubLike), offer: offerFor(b, p.status) };
  } catch (e) {
    console.error("[plan-bill] Stripe read failed:", (e as Error)?.message ?? e);
    return flat("unknown");
  }
}
