// ═══════════════════════════════════════════════════════════════════════════
// Affiliate Cut Calculator
//
// Pure functions only. No DB, no I/O — given an agreement config + invoice
// context + current active-recruit count, returns the cents owed to the
// affiliate. Called by:
//   • The Stripe invoice.payment_succeeded webhook (Phase 5) when a recruit
//     pays a subscription invoice.
//   • The admin "preview cut" UI (potential future use, not built yet).
//
// Two distinct payouts can come out of a single invoice:
//   1. A recurring cut — applies to every recruit invoice. The shape
//      depends on agreement.type (flat / percentage / tiered).
//   2. A one-time signup bonus — only on the recruit's FIRST invoice, and
//      only when the agreement has signup_bonus_cents set.
//
// Tiered rule: each recruit earns the rate of the tier their own place falls
// in, so passing a cutoff never lowers what earlier recruits pay. Places go by
// join date among the recruits active right now; when one leaves, everyone
// after them moves up. The last tier must have max_active = null (= unlimited),
// checked when the agreement is proposed.
//
//   Example: tiers = [{max:25, $35}, {max:null, $25}] with 26 active recruits
//     recruits 1 to 25 → $35 each, recruit 26 → $25: $900 a month
//
// ═══════════════════════════════════════════════════════════════════════════

import type {
  AgreementConfig,
  AgreementConfigTier,
} from "@/types/affiliate";

export interface ComputeCutInput {
  config: AgreementConfig;
  /** The invoice's amount_paid in cents. Used for percentage cuts. */
  invoiceAmountCents: number;
  /** This recruit's place among the affiliate's active recruits, oldest
   *  first, starting at 1. Picks the tier; other shapes ignore it. */
  recruitPlace: number;
  /** True when the recruit whose invoice this is has not previously
   *  generated a signup_bonus payout under this agreement. Caller is
   *  responsible for the lookup; the calculator just trusts the flag. */
  isFirstInvoiceForRecruit: boolean;
}

export interface ComputeCutResult {
  /** Recurring cut owed for this single invoice. */
  recurringCents: number;
  /** Signup bonus owed (only non-zero on first invoice for this recruit). */
  signupBonusCents: number;
  /** Audit-log breadcrumb describing how the recurring cut was computed.
   *  Stored in affiliate_payouts.notes by the webhook. */
  recurringNote: string;
}

export function computeAffiliateCut(input: ComputeCutInput): ComputeCutResult {
  const { config, invoiceAmountCents, recruitPlace, isFirstInvoiceForRecruit } = input;

  let recurringCents = 0;
  let recurringNote = "";

  if (config.type === "flat") {
    recurringCents = config.flat_amount_cents;
    recurringNote = `Flat ${centsToDollars(config.flat_amount_cents)} (${config.flat_basis})`;
  } else if (config.type === "percentage") {
    // Round to nearest cent. Stripe Connect transfers are integer cents.
    recurringCents = Math.round(invoiceAmountCents * (config.percent / 100));
    recurringNote = `${config.percent}% of ${centsToDollars(invoiceAmountCents)} = ${centsToDollars(recurringCents)}`;
  } else if (config.type === "tiered") {
    const tier = resolveTier(config.tiers, recruitPlace);
    recurringCents = tier.amount_cents;
    const tierIdx = config.tiers.indexOf(tier);
    recurringNote = `Tier ${tierIdx + 1} of ${config.tiers.length} @ ${centsToDollars(tier.amount_cents)} (recruit number ${recruitPlace})`;
  }

  const signupBonusCents =
    isFirstInvoiceForRecruit && config.signup_bonus_cents
      ? config.signup_bonus_cents
      : 0;

  return { recurringCents, signupBonusCents, recurringNote };
}

/** First tier the place fits in. Tiers run from the lowest cutoff up. */
function resolveTier(tiers: AgreementConfigTier[], place: number): AgreementConfigTier {
  for (const tier of tiers) if (tier.max_active === null || place <= tier.max_active) return tier;
  // Defensive — validator should prevent this, but if every tier has a
  // bounded max_active and count exceeds them all, fall back to the last
  // tier so we never throw at payout time.
  return tiers[tiers.length - 1];
}

function centsToDollars(c: number): string {
  const d = c / 100;
  return d % 1 === 0 ? `$${d.toFixed(0)}` : `$${d.toFixed(2)}`;
}

/** What a tiered deal pays in a month with this many active recruits */
export function tieredMonthlyCents(tiers: AgreementConfigTier[], active: number): number {
  let sum = 0;
  for (let place = 1; place <= active; place++) sum += resolveTier(tiers, place).amount_cents;
  return sum;
}

/** A recruit's place by join date, starting at 1 */
export function placeAmong(me: { id: string; created_at: string }, others: { id: string; created_at: string }[]): number {
  const mine = Date.parse(me.created_at);
  return 1 + others.filter((o) => Date.parse(o.created_at) < mine || (Date.parse(o.created_at) === mine && o.id < me.id)).length;
}
