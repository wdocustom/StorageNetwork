"use server";

import Stripe from "stripe";
import { cookies } from "next/headers";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { siteConfig } from "@/config/site";
import { z } from "zod/v4";
import { incrementDiscountCodeUsage } from "./discount-codes";
import { getAddonDepositAmount, getDepositAmount, getEstimatedSalesTax, getSalesTax } from "./fee-engine";
import { currencySymbol, localizeMoneyText, normalizeCurrency, type CurrencyCode } from "@/lib/geo/currency";
import { currencyForInstaller, currencyForLead } from "@/lib/server/currency-lookup";

// ═══════════════════════════════════════════════════════════════════════════
// Payment Server Action — Black Box
//
// All fee calculations and Stripe API calls happen here.
// The client NEVER sees fee formulas, API keys, or session internals.
// It only receives a redirect URL.
//
// CHARGE MODEL — DIRECT CHARGES
// ─────────────────────────────────────────────────────────────────────────
// Customer charges are created ON the installer's connected account (see
// @/lib/stripe/direct-charges), not on the platform. The installer is the
// merchant of record, so Stripe debits THEM for disputes, dispute fees and
// card processing fees. The platform's cut arrives as application_fee_amount.
//
// This replaced destination charges, under which the platform was debited for
// every chargeback plus a $15 dispute fee while the installer kept the funds
// already transferred to them. (`on_behalf_of` does NOT fix that — Stripe
// debits the platform for destination-charge disputes with or without it.)
//
// The split percentages below are unchanged, but note the installer now also
// bears Stripe's ~2.9% + 30¢ processing fee on each charge, which the
// platform used to absorb.
//
// FEE STRUCTURE (fees calculated on BUILD PRICE, not deposit or tax):
// ─────────────────────────────────────────────────────────────────────────
// First 3 Jobs:     0% → Platform (waived), 15% → Installer (new user promo)
// Network Lead:     15% of build → Platform (source="platform" — /design,
//                   waitlist activation, anonymous quote completion, etc.)
// Direct Lead:      3% of build → Platform (maintenance fee, source is
//                   "partner_link" or "installer_manual" — installer's own
//                   booking link or installer-built manual quote)
// No Stripe:        15% of build → Platform keeps full deposit
// Fee Override (0): 0% → Platform, 15% → Installer (Founder accounts)
// ─────────────────────────────────────────────────────────────────────────
//
// SALES TAX HANDLING:
// ─────────────────────────────────────────────────────────────────────────
// - Tax is calculated on FULL BUILD PRICE (not deposit, before any discounts)
// - Tax is ALWAYS collected by the installer at installation (with balance)
// - Deposit payment is deposit only — NO tax collected upfront
// - This keeps tax handling simple and uniform for all scenarios
//
// DISCOUNT CODE HANDLING:
// ─────────────────────────────────────────────────────────────────────────
// - Discount codes only affect the REMAINING BALANCE (not deposit)
// - Deposit stays at the installer-configured rate (min 15%)
// - Installer absorbs the discount (reduced balance collection)
// - Tax is always on the full subtotal BEFORE any discounts
// - Platform first-order discounts are permanently deactivated
//
// Example: $1000 build, 6% tax ($60), 15% deposit ($150), $50 discount
// ─────────────────────────────────────────────────────────────────────────
//
// Without Stripe connected:
//   Customer pays today: $150 (deposit — unchanged)
//   Platform keeps: $150 (full deposit until Stripe connected)
//   Balance at install: $860 ($800 remaining + $60 tax → installer collects)
//
// With Stripe connected (NETWORK lead, source="platform"):
//   Customer pays today: $150 (deposit — unchanged)
//   Platform keeps: $150 (15% network fee — entire deposit on a 15% rate)
//   Installer receives via Stripe: $0 of the deposit
//   Balance at install: $860 ($800 remaining + $60 tax → installer collects)
//
// With Stripe connected (DIRECT lead, source="partner_link"/"installer_manual"):
//   Customer pays today: $150 (deposit — unchanged)
//   Platform keeps: $30 (3% maintenance fee)
//   Installer receives via Stripe: $120 (12%)
//   Balance at install: $860 ($800 remaining + $60 tax → installer collects)
// ─────────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { escapeHtml } from "@/utils/escapeHtml";
import {
  onAccount,
  assertDirectChargeReady,
  resolveCardForAccount,
  PAD_INTENT_PARAMS,
  canAcceptPad,
  createDirectCheckoutSession,
} from "@/lib/stripe/direct-charges";
import { computeBalanceDue, describeAddon, parseTipCents, quoteTotals } from "@/lib/lead-money";
import {
  listAddons,
  listPendingAddons,
  pendingAddonFeeCents,
  settlePendingAddons,
  type LeadAddon,
} from "@/lib/server/lead-addons";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { roundMoney } from "@/utils/mathHelpers";
import { isDirectLeadSource, isLockedPlatformSource, platformFeeRateForSource, type LeadSource } from "@/lib/lead-source";
import { collectibleCutCents, PARTNER_REF_COOKIE } from "@/lib/referral-partners";
import { attributeLeadToPartner, settleReferralCommission } from "@/lib/server/referral-partners";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  ...stripeConfig(),
  apiVersion: "2025-12-15.clover",
});

const supabase = getServiceClient();

// ── Saved-card lookup (account-scoped) ─────────────────────────────────────
// A Stripe Customer/PaymentMethod pair belongs to exactly one account, so the
// two ids and the account that owns them must travel together — mixing a
// customer id from one row with a payment method id from another would build
// a pair that exists on no account at all. Prefer the lead's own complete
// pair, then fall back to the customer's pair from a previous quote with this
// installer (customers table — see migration 134).
interface SavedCard {
  customerId: string;
  paymentMethodId: string;
  savedAccountId: string | null; // null = platform account (pre-migration 137)
}

async function findSavedCard(
  lead: {
    stripe_customer_id?: string | null;
    stripe_payment_method_id?: string | null;
    stripe_customer_account_id?: string | null;
    customer_id?: string | null;
  }
): Promise<SavedCard | null> {
  if (lead.stripe_customer_id && lead.stripe_payment_method_id) {
    return {
      customerId: lead.stripe_customer_id,
      paymentMethodId: lead.stripe_payment_method_id,
      savedAccountId: lead.stripe_customer_account_id || null,
    };
  }
  if (!lead.customer_id) return null;

  const { data: customerRow } = await supabase
    .from("customers")
    .select("stripe_customer_id, stripe_payment_method_id, stripe_customer_account_id")
    .eq("id", lead.customer_id)
    .maybeSingle();

  if (customerRow?.stripe_customer_id && customerRow?.stripe_payment_method_id) {
    return {
      customerId: customerRow.stripe_customer_id as string,
      paymentMethodId: customerRow.stripe_payment_method_id as string,
      savedAccountId: (customerRow.stripe_customer_account_id as string | null) || null,
    };
  }
  return null;
}

// ── Auth Helper: Verify caller owns the lead ────────────────────────────
async function requireLeadOwnership(
  leadId: string
): Promise<{ userId: string } | { error: string }> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Not authenticated." };

  const { data: lead } = await supabase
    .from("leads")
    .select("installer_id")
    .eq("id", leadId)
    .single();

  if (!lead) return { error: "Lead not found." };
  if (lead.installer_id !== user.id) return { error: "Not authorized." };
  return { userId: user.id };
}

// ── Fee Constants ────────────────────────────────────────────────────────
// Deposit rate is now installer-configurable (min 15%) via fee-engine.ts.
// The deposit amount is passed in by callers who resolve it from getDepositAmount().
const PRO_INSTALLER_RATE = 0.12;     // 12% to installer for Pro (from the 15%)
// Note: Balance payments have NO platform fee — platform already took their cut from deposit
//
// Fee rate by lead source (3% direct / 15% network) lives in
// src/lib/lead-source.ts — platformFeeRateForSource(). Platform-sent
// marketing ("platform_campaign") is a network lead. fee-engine.ts uses the
// same helper to project the installer's expected take-home.

// ── First 3 Jobs: Zero Platform Fees ─────────────────────────────────────
// New installers get their first 3 committed jobs with zero platform fees.
// A job counts once a deposit is paid (deposit_paid = true) — NOT by status
// string. This prevents gaming by leaving jobs in open/scheduled/active
// status indefinitely to avoid hitting the 3-job limit.
const FREE_JOBS_LIMIT = 3;

async function getCompletedJobCount(installerId: string): Promise<number> {
  const { count } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .eq("installer_id", installerId)
    .eq("deposit_paid", true);
  return count ?? 0;
}

// ── Backfill customers.email when it's learned after the customer row was
// created without one ─────────────────────────────────────────────────────
// `customers.email` is nullable (a quote can be created with no email — a
// guest/phone-only lead). If that email only becomes known later, e.g. at
// checkout, nothing previously wrote it back onto the `customers` row — so
// a LATER quote for the same person, now WITH an email, can never match
// this row (`NULL` never equals a string in SQL) and creates a duplicate
// `customers` row instead of reusing it. That duplicate is exactly what
// silently breaks cross-quote card reuse for that person going forward.
//
// Deliberately conservative: skips (no-op, just logs) if another customers
// row for this installer already owns that exact email — that's an
// existing, already-diverged duplicate that needs a reviewed manual merge,
// not a silent automatic one.
export async function backfillCustomerEmailIfMissing(params: {
  dbCustomerId: string;
  installerId: string;
  email: string;
}): Promise<void> {
  const { dbCustomerId, installerId, email } = params;
  const { data: customerRow } = await supabase
    .from("customers")
    .select("email")
    .eq("id", dbCustomerId)
    .maybeSingle();
  if (!customerRow || customerRow.email) return;

  const { data: conflict } = await supabase
    .from("customers")
    .select("id")
    .eq("email", email)
    .eq("installer_id", installerId)
    .neq("id", dbCustomerId)
    .maybeSingle();
  if (conflict) {
    console.warn(`[Customers] Skipping email backfill for customer ${dbCustomerId} — ${email} already belongs to customer ${conflict.id} for this installer. Needs a manual merge.`);
    return;
  }

  await supabase.from("customers").update({ email }).eq("id", dbCustomerId);
}

// ── Stripe Customer for off-session balance charging ────────────────────
// Resolves the platform Stripe Customer to attach to the deposit
// PaymentIntent. Without a Customer attached, setup_future_usage cannot
// persist the PaymentMethod, and the balance can't be auto-charged later.
//
// Order: existing lead.stripe_customer_id → the same person's saved Stripe
// Customer from a PREVIOUS quote (via customers.stripe_customer_id) → search
// by email → create. Checking `customers` first is what lets a card saved on
// one quote get reused (both by the checkout UI and by the installer's
// "Charge Card on File" action) on a later quote for the same person.
//
// ACCOUNT SCOPE: under direct charges the PaymentIntent is created on the
// installer's connected account, and a Stripe Customer belongs to exactly one
// account — so a Customer saved on the platform (or on a DIFFERENT installer's
// account) can't back this charge. `accountId` says which account the Customer
// must live on (null = platform, for installers with no Stripe connected), and
// only ids recorded against that same account are reused.
async function getOrCreateStripeCustomerForLead(
  leadId: string,
  email: string | undefined,
  name: string | undefined,
  accountId: string | null
): Promise<string | null> {
  const reqOpts = accountId ? onAccount(accountId) : undefined;

  const { data: lead } = await supabase
    .from("leads")
    .select("stripe_customer_id, stripe_customer_account_id, customer_id, installer_id")
    .eq("id", leadId)
    .maybeSingle();

  const dbCustomerId = (lead?.customer_id as string | null) ?? null;
  const installerId = (lead?.installer_id as string | null) ?? null;

  if (dbCustomerId && installerId && email) {
    await backfillCustomerEmailIfMissing({ dbCustomerId, installerId, email });
  }

  const existingLeadStripeId = (lead?.stripe_customer_id as string | null) ?? null;
  const existingLeadAccountId = (lead?.stripe_customer_account_id as string | null) ?? null;
  if (existingLeadStripeId && existingLeadAccountId === accountId) {
    return existingLeadStripeId;
  }

  if (dbCustomerId) {
    const { data: customerRow } = await supabase
      .from("customers")
      .select(
        "stripe_customer_id, stripe_customer_account_id, stripe_payment_method_id, stripe_payment_method_brand, stripe_payment_method_last4"
      )
      .eq("id", dbCustomerId)
      .maybeSingle();
    const existingPersonStripeId = (customerRow?.stripe_customer_id as string | null) ?? null;
    const existingPersonAccountId =
      (customerRow?.stripe_customer_account_id as string | null) ?? null;
    if (existingPersonStripeId && existingPersonAccountId === accountId) {
      // Carry the person's payment method across with their customer id. The
      // two must stay a matched pair: copying only the customer id would
      // leave whatever pm id this lead already had — possibly one from a
      // different account — tagged as belonging to this one.
      await supabase
        .from("leads")
        .update({
          stripe_customer_id: existingPersonStripeId,
          stripe_customer_account_id: accountId,
          stripe_payment_method_id: customerRow?.stripe_payment_method_id ?? null,
          stripe_payment_method_brand: customerRow?.stripe_payment_method_brand ?? null,
          stripe_payment_method_last4: customerRow?.stripe_payment_method_last4 ?? null,
        })
        .eq("id", leadId);
      return existingPersonStripeId;
    }
  }

  let stripeCustomerId: string | null = null;
  if (email) {
    try {
      const found = await stripe.customers.list({ email, limit: 1 }, reqOpts);
      stripeCustomerId = found.data[0]?.id ?? null;
    } catch (err) {
      console.warn("[Deposit] Customer lookup by email failed:", err);
    }
  }

  if (!stripeCustomerId) {
    const created = await stripe.customers.create(
      {
        email: email || undefined,
        name: name || undefined,
        metadata: { leadId },
      },
      reqOpts
    );
    stripeCustomerId = created.id;
  }

  // Persist the owning account alongside the id — see migration 137. Without
  // it a later off-session charge can't tell a platform Customer from a
  // connected-account one, and would charge against an account that has no
  // such Customer.
  //
  // Clearing the saved payment method is load-bearing, not tidiness: we've
  // just replaced the Customer with one on a DIFFERENT account, and any
  // stored PaymentMethod belongs to the old account. Leaving it would pair a
  // new customer id with a stale pm id under the new account tag — a pair
  // that exists on no account — and findSavedCard would hand that to an
  // off-session charge as if it were directly chargeable, skipping the
  // payment-link fallback. The webhook repopulates these after the next
  // successful payment.
  const cardScope = {
    stripe_customer_id: stripeCustomerId,
    stripe_customer_account_id: accountId,
    stripe_payment_method_id: null,
    stripe_payment_method_brand: null,
    stripe_payment_method_last4: null,
  };

  await supabase.from("leads").update(cardScope).eq("id", leadId);

  if (dbCustomerId) {
    await supabase.from("customers").update(cardScope).eq("id", dbCustomerId);
  }

  return stripeCustomerId;
}

// ── Customer Session for the checkout Payment Element ────────────────────
// Lets the on-session checkout (BookingModal, /pay/[leadId]) show the
// customer's saved card(s) as selectable options instead of a blank card
// form. Safe/cheap to create even when no card is saved yet — the Payment
// Element just shows nothing extra in that case.
// The session must be created on the SAME account as the Customer it names.
async function createCustomerSessionSecret(
  stripeCustomerId: string | null,
  accountId: string | null
): Promise<string | null> {
  if (!stripeCustomerId) return null;
  try {
    const session = await stripe.customerSessions.create(
      {
        customer: stripeCustomerId,
        components: {
          payment_element: {
            enabled: true,
            features: { payment_method_redisplay: "enabled" },
          },
        },
      },
      accountId ? onAccount(accountId) : undefined
    );
    return session.client_secret;
  } catch (err) {
    console.warn("[Deposit] Customer Session creation failed:", err);
    return null;
  }
}

// ── Helper: Check if installer is Pro ────────────────────────────────────
async function isInstallerPro(installerId: string): Promise<boolean> {
  const { data } = await supabase
    .from("profiles")
    .select("is_pro")
    .eq("id", installerId)
    .single();
  return data?.is_pro === true;
}

// ── Helper: Get installer profile with Stripe account ────────────────────
async function getInstallerProfile(installerId: string) {
  const { data } = await supabase
    .from("profiles")
    .select("stripe_account_id, is_pro, platform_fee_override, stripe_subscription_id, currency")
    .eq("id", installerId)
    .single();
  return data;
}

// ── Helper: currency every charge for this installer is presented in ─────
// Direct charges settle on the installer's own account, so they must be in
// that account's currency (USD for US installers, CAD for Canadian ones) —
// see @/lib/geo/currency. Platform-side charges for installers without
// Stripe use the same currency so the customer sees one consistent price.
/**
 * Checkout Session for a lead payment. With a connected installer it is a
 * direct charge on their account, with Canadian bank debit offered next to
 * cards where the account supports it (see direct-charges.ts); otherwise it
 * is a plain platform session.
 */
function createLeadCheckoutSession(
  params: Stripe.Checkout.SessionCreateParams,
  installerStripeId: string | null | undefined
): Promise<Stripe.Checkout.Session> {
  return installerStripeId
    ? createDirectCheckoutSession(stripe, params, installerStripeId)
    : stripe.checkout.sessions.create(params);
}

function chargeCurrency(profile: { currency?: string | null } | null | undefined): CurrencyCode {
  return normalizeCurrency(profile?.currency);
}

type InstallerFeeProfile = Pick<
  NonNullable<Awaited<ReturnType<typeof getInstallerProfile>>>,
  "is_pro" | "platform_fee_override" | "stripe_subscription_id"
> | null | undefined;

// ── Helper: Compute the platform's maintenance/network fee in cents ──────
// Shared by every code path that may need to take the platform's cut when
// it hasn't already been taken from a deposit: createPaymentSession (manual
// card entry), createBalanceCheckout (payment link), and markLeadAsPaid
// (cash/Venmo/check). Keeping this in one place avoids the rate logic
// drifting between callers (see PR history — it already did once).
async function computePlatformFeeCents(params: {
  installerId: string;
  profile: InstallerFeeProfile;
  totalPriceCents: number;
  leadSource: string | null | undefined;
  capCents: number; // never take a larger fee than the amount actually changing hands
}): Promise<number> {
  const { installerId, profile, totalPriceCents, leadSource, capCents } = params;
  if (profile?.is_pro !== true) return 0;

  const completedJobs = await getCompletedJobCount(installerId);
  const hasActiveSubscription = !!profile?.stripe_subscription_id;
  const qualifiesForFreeJob = completedJobs < FREE_JOBS_LIMIT && !hasActiveSubscription;
  if (qualifiesForFreeJob) return 0;

  const feeOverride = profile?.platform_fee_override;
  const hasFeeOverride = feeOverride !== null && feeOverride !== undefined;

  let feeCents: number;
  if (hasFeeOverride) {
    const overrideRate = Math.max(0, Math.min(Number(feeOverride), 0.25));
    feeCents = Math.round(totalPriceCents * overrideRate);
  } else {
    feeCents = Math.round(totalPriceCents * platformFeeRateForSource(leadSource));
  }

  return Math.min(feeCents, capCents);
}

// ── Helper: platform fee still owed by post-deposit add-ons ──────────────
// An add-on's platform fee is normally taken from its own add-on deposit.
// If the customer pays the final balance before that deposit is collected,
// the fee comes out of the balance charge instead. Returns the fee (capped at
// the charge) and the add-on ids it covers, so the webhook can mark exactly
// those add-ons settled — not one added after this charge was created.
async function pendingAddonFeeForBalance(
  leadId: string,
  capCents: number
): Promise<{ feeCents: number; addonIds: string[] }> {
  const pending = await listPendingAddons(leadId);
  return {
    feeCents: Math.min(pendingAddonFeeCents(pending), capCents),
    addonIds: pending.map((a) => a.id),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// createPaymentSession — Generates a Stripe Checkout URL
// ═══════════════════════════════════════════════════════════════════════════

export interface PaymentSessionInput {
  leadId: string;
  amount: number; // dollars (e.g., 1200)
  installerStripeId?: string; // Optional — server looks it up from DB if not provided
  customerEmail?: string;
  description?: string;
}

export interface PaymentSessionResult {
  success: boolean;
  url?: string;
  error?: string;
}

export async function createPaymentSession(
  input: PaymentSessionInput
): Promise<PaymentSessionResult> {
  const { leadId, amount, customerEmail, description } = input;

  // ── Validation ──────────────────────────────────────────────────────────
  if (!leadId || !amount) {
    return { success: false, error: "Missing required payment parameters." };
  }

  if (amount <= 0) {
    return { success: false, error: "Payment amount must be positive." };
  }

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // ── Look up installer's Stripe account from DB (source of truth) ──────
  // Client may pass installerStripeId as a hint, but we always verify server-side
  const profile = await getInstallerProfile(auth.userId);
  const installerStripeId = profile?.stripe_account_id;
  if (!installerStripeId) {
    return { success: false, error: "Stripe account not connected. Please connect Stripe in Settings." };
  }

  // ── Server-side balance sanity check ─────────────────────────────────
  // Verify the client-passed amount is within a reasonable range of what
  // the DB expects. Prevents tampered clients from overcharging customers.
  const { data: lead } = await supabase
    .from("leads")
    .select("estimated_price, deposit_amount, deposit_paid, sales_tax_amount, source")
    .eq("id", leadId)
    .single();

  // Only credit the configured deposit if it was actually collected. A job
  // with no deposit on file (e.g. an installer-built on-the-spot quote
  // collected in full) owes its entire price as "balance" — crediting an
  // un-paid deposit_amount here makes the expected balance too small and
  // rejects the real, full-amount charge.
  const depositCredit = lead?.deposit_paid ? (lead.deposit_amount || 0) : 0;

  if (lead) {
    const expectedBalance = (lead.estimated_price || 0) - depositCredit + (lead.sales_tax_amount || 0);
    // Allow tolerance for discounts (client can charge LESS than expected, not MORE)
    if (amount > expectedBalance + 0.01) {
      console.warn(`[Payment] Amount exceeds expected balance: client=$${amount}, expected=$${expectedBalance} for lead ${leadId}`);
      return { success: false, error: "Payment amount exceeds balance due. Please refresh and try again." };
    }
  }

  try {
    const amountCents = Math.round(amount * 100);

    // ── Platform fee ──────────────────────────────────────────────────
    // If a deposit was already collected, the platform took its cut
    // (3% direct / 15% network) from that deposit — this payment is the
    // remaining balance and goes 100% to the installer. But if no deposit
    // was ever collected (full amount charged in one shot, e.g. an
    // on-the-spot quote with no deposit configured), the platform's fee
    // has never been taken, so it must be deducted here instead.
    let applicationFeeCents = 0;
    let addonIds: string[] = [];
    if (lead && !lead.deposit_paid) {
      applicationFeeCents = await computePlatformFeeCents({
        installerId: auth.userId,
        profile,
        totalPriceCents: Math.round((lead.estimated_price || 0) * 100),
        leadSource: lead.source,
        capCents: amountCents,
      });
    } else if (lead) {
      // Post-deposit add-ons whose own deposit was never collected still owe
      // their platform fee — take it from this balance charge instead.
      const addonFee = await pendingAddonFeeForBalance(leadId, amountCents);
      applicationFeeCents = addonFee.feeCents;
      addonIds = addonFee.addonIds;
    }

    const baseUrl = siteConfig.baseUrl;

    // ── Create Stripe Checkout Session as a DIRECT charge ───────────────
    // Created on the installer's connected account, so they are the merchant
    // of record and Stripe debits THEM — not the platform — for disputes,
    // dispute fees and processing fees. The platform's cut still arrives via
    // application_fee_amount. See @/lib/stripe/direct-charges.
    const ready = await assertDirectChargeReady(stripe, installerStripeId);
    if (!ready.ready) return { success: false, error: ready.reason };

    const session = await createLeadCheckoutSession(
      {
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: chargeCurrency(profile),
              product_data: {
                name: description || "Storage Unit — Remaining Balance",
                description: `Job #${leadId.slice(0, 8)}`,
              },
              unit_amount: amountCents,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          ...(applicationFeeCents > 0 && { application_fee_amount: applicationFeeCents }),
        },
        customer_email: customerEmail || undefined,
        success_url: `${baseUrl}/payment/success?job=${leadId}`,
        cancel_url: `${baseUrl}/payment/cancelled?job=${leadId}`,
        metadata: {
          lead_id: leadId,
          type: "final_payment",
          installer_stripe_id: installerStripeId,
          platform_fee_cents: String(applicationFeeCents),
          ...(addonIds.length > 0 && { addon_ids: addonIds.join(",") }),
        },
      },
      installerStripeId
    );

    if (!session.url) {
      return { success: false, error: "Failed to create checkout session." };
    }

    // ── Update lead status to "payment_pending" ─────────────────────────
    await supabase
      .from("leads")
      .update({
        payout_status: "payment_link_sent",
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId);

    return { success: true, url: session.url };
  } catch (err) {
    console.error("[Payment] Stripe session error:", err);
    return {
      success: false,
      error: "Failed to create payment session. Please try again.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// createDepositCheckoutSession — Installer-initiated "Manual Card Entry"
// for the DEPOSIT on a lead that has never been paid. Same Checkout Session
// redirect shape as createPaymentSession, but the amount is always derived
// server-side from getDepositAmount (no client-supplied amount — nothing
// to tamper with), and metadata.type is "deposit" so it lands in the SAME
// "BOOKING (Deposit)" checkout.session.completed webhook branch
// createQuote's original checkout flow already uses — no webhook changes.
// ═══════════════════════════════════════════════════════════════════════════

export interface DepositCheckoutSessionInput {
  leadId: string;
  customerEmail?: string;
}

export async function createDepositCheckoutSession(
  input: DepositCheckoutSessionInput
): Promise<PaymentSessionResult> {
  const { leadId, customerEmail } = input;
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase
    .from("leads")
    .select("estimated_price, deposit_paid, status, payout_status, source, installer_id, discount_code, discount_amount, customer_email")
    .eq("id", leadId)
    .single();

  if (!lead) return { success: false, error: "Order not found." };
  if (lead.deposit_paid || lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, error: "This order already has a deposit or payment on file." };
  }

  const totalPrice = lead.estimated_price || 0;
  if (totalPrice <= 0) {
    return { success: false, error: "No price set for this quote." };
  }

  try {
    const depositAmount = await getDepositAmount(totalPrice, lead.installer_id || undefined);
    const depositAmountCents = Math.round(depositAmount * 100);
    const totalPriceCents = Math.round(totalPrice * 100);
    const source = (lead.source as LeadSource | null) || "platform";
    const partner = await attributeLeadToPartner({
      leadId,
      installerId: lead.installer_id,
      discountCode: lead.discount_code,
      customerEmail: customerEmail || lead.customer_email,
      totalPriceCents,
      discountCents: Math.round((Number(lead.discount_amount) || 0) * 100),
    });
    const split = await resolveDepositFeeSplit({
      installerId: lead.installer_id,
      totalPriceCents,
      depositAmountCents,
      source,
      partnerCutCents: partner?.collectCents,
      referralPartnerId: partner?.partnerId,
    });

    const baseUrl = siteConfig.baseUrl;

    // Installers with no connected account keep taking the deposit on the
    // platform (the "No Stripe" split, where the platform keeps the whole
    // deposit anyway) — there is no connected account to direct-charge, and
    // the platform is genuinely the merchant for that money.
    if (split.installerStripeId) {
      const ready = await assertDirectChargeReady(stripe, split.installerStripeId);
      if (!ready.ready) return { success: false, error: ready.reason };
    }

    const session = await createLeadCheckoutSession(
      {
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: split.currency,
              product_data: {
                name: "Storage Unit — Deposit",
                description: `Job #${leadId.slice(0, 8)}`,
              },
              unit_amount: depositAmountCents,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          ...(split.installerStripeId && {
            application_fee_amount: split.applicationFeeCents,
          }),
        },
        customer_email: customerEmail || undefined,
        success_url: `${baseUrl}/payment/success?job=${leadId}`,
        cancel_url: `${baseUrl}/payment/cancelled?job=${leadId}`,
        metadata: {
          lead_id: leadId,
          type: "deposit",
          source,
          installer_id: lead.installer_id,
          ...split.metadataFields,
        },
      },
      split.installerStripeId
    );

    if (!session.url) {
      return { success: false, error: "Failed to create checkout session." };
    }

    await supabase
      .from("leads")
      .update({
        payout_status: "payment_link_sent",
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId);

    console.log(`[DepositCheckout] ${split.logLabel}: $${totalPrice} build | Deposit $${depositAmountCents / 100} → Platform $${split.platformFeeCents / 100}, Installer $${split.installerReceivesCents / 100}`);

    return { success: true, url: session.url };
  } catch (err) {
    console.error("[DepositCheckout] Stripe session error:", err);
    return {
      success: false,
      error: "Failed to create deposit checkout session. Please try again.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// sendPaymentInvoice — Sends an email with the payment link
// ═══════════════════════════════════════════════════════════════════════════

export interface InvoiceInput {
  leadId: string;
  amount: number;
  installerStripeId?: string; // Optional — server resolves from DB
  customerEmail: string;
  customerName: string;
}

export interface InvoiceResult {
  success: boolean;
  error?: string;
}

export async function sendPaymentInvoice(
  input: InvoiceInput
): Promise<InvoiceResult> {
  const { leadId, amount, customerEmail, customerName } = input;

  // Auth: verify the caller owns this lead
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // Resolve installer's business name from their profile
  const { data: installerProfile, error: profileError } = await supabase
    .from("profiles")
    .select("business_name, first_name, last_name")
    .eq("id", auth.userId)
    .single();

  if (profileError) {
    console.error("[Payment] Profile lookup failed for installer:", auth.userId, profileError);
    return { success: false, error: "Could not load installer profile." };
  }

  const resolvedBusinessName =
    installerProfile.business_name ||
    [installerProfile.first_name, installerProfile.last_name].filter(Boolean).join(" ");

  // Use permanent app URL — never embeds a Stripe session URL (those expire in 24h)
  const baseUrl = siteConfig.baseUrl;
  const paymentUrl = `${baseUrl}/payment/collect/${leadId}`;

  // Send email with permanent payment link
  try {
    const { sendTransactionalEmail, emailShell } = await import("@/lib/email");

    const safeName = escapeHtml(customerName);
    const safeBiz = escapeHtml(resolvedBusinessName);
    const emailHtml = emailShell(
      "Balance Due",
      `
      <p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">Hi ${safeName},</p>
      <p style="margin:0 0 24px;color:#94a3b8;font-size:15px;line-height:1.7;">
        Your installer <strong style="color:#facc15;">${safeBiz}</strong> has
        requested payment for the remaining balance on your storage unit build.
      </p>
      <div style="background:#1e293b;border-radius:16px;padding:24px;text-align:center;margin-bottom:24px;border:1px solid #334155;">
        <p style="color:#94a3b8;font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">
          Amount Due
        </p>
        <p style="color:#facc15;font-size:36px;font-weight:900;margin:0;">
          $${amount.toLocaleString()}
        </p>
      </div>
      <div style="text-align:center;margin-bottom:24px;">
        <a href="${paymentUrl}" style="display:inline-block;background:#facc15;color:#0f172a;text-align:center;padding:14px 48px;border-radius:12px;font-weight:900;text-decoration:none;font-size:14px;text-transform:uppercase;letter-spacing:0.5px;">
          Pay Now &rarr;
        </a>
      </div>
      <p style="color:#57534e;font-size:11px;text-align:center;">
        Payments processed securely via Stripe.
      </p>
      `
    );

    const emailResult = await sendTransactionalEmail({
      to: customerEmail,
      toName: customerName,
      subject: `Balance Due — $${amount.toLocaleString()} from ${resolvedBusinessName}`,
      html: emailHtml,
      senderName: resolvedBusinessName,
      // Money renders as CA$ for Canadian installers' jobs.
      currency: await currencyForLead(leadId),
    });

    if (!emailResult.success) {
      console.error("[Payment] Invoice email failed:", emailResult.error);
    }

    // Update lead status
    await supabase
      .from("leads")
      .update({
        payout_status: "invoice_sent",
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId);

    const { logActivityInternal } = await import("@/app/actions/installer-activity");
    await logActivityInternal(auth.userId, "payment_invoice_sent", { leadId, amount, customerEmail });

    return { success: true };
  } catch (err) {
    console.error("[Payment] Invoice email error:", err);
    return { success: false, error: "Failed to send invoice email." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// markAsPaid — Manually mark a lead as paid (webhook handler or manual)
//
// NOTE: In production, this would be triggered by a Stripe webhook
// listening for `checkout.session.completed`. For the demo, we expose
// it as a callable action for the "Mark Paid" button.
// ═══════════════════════════════════════════════════════════════════════════

export async function markLeadAsPaid(leadId: string): Promise<{ success: boolean; error?: string }> {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // Capture state BEFORE the update below flips deposit_paid to true. If a
  // deposit was never collected via Stripe, the platform's fee was never
  // taken from this job — the customer paid the installer directly (cash,
  // Venmo, check) with no Stripe transaction at all. Also doubles as the
  // idempotency guard: if this lead is already "paid", skip re-invoicing.
  const { data: preLead } = await supabase
    .from("leads")
    .select("status, deposit_paid, estimated_price, source, installer_id, discount_code, discount_amount, customer_email")
    .eq("id", leadId)
    .single();

  if (preLead?.status === "paid") {
    return { success: true };
  }

  // Referral partner: attribute before the update below sets deposit_paid
  // (attribution only touches unpaid leads). Paid off-platform, so nothing is
  // collected — the commission is settled as owed by the installer.
  if (preLead && !preLead.deposit_paid) {
    await attributeLeadToPartner({
      leadId,
      installerId: preLead.installer_id,
      discountCode: preLead.discount_code,
      customerEmail: preLead.customer_email,
      totalPriceCents: Math.round((preLead.estimated_price || 0) * 100),
      discountCents: Math.round((Number(preLead.discount_amount) || 0) * 100),
    });
  }

  const { error } = await supabase
    .from("leads")
    .update({
      status: "paid",           // triggers fn_increment_job_score
      deposit_paid: true,
      payout_status: "paid",
      paid_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
      operational_status: "completed", // the sales pipeline shows it done too
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);

  if (error) {
    return { success: false, error: "Failed to update payment status." };
  }

  // Referral partner commission (no-op if none, or if a deposit already settled it).
  await settleReferralCommission({ leadId, collectedCents: 0 });

  // ── Off-platform payment: invoice the installer directly for the fee ───
  // No Stripe transaction ever ran for this job, so the platform's cut
  // (3% direct / 15% network) was never collected. Charge it now as a
  // one-off Stripe invoice against the installer's existing billing
  // Customer (resolved from their Pro subscription) rather than waiting
  // for some future unrelated transaction to piggyback on.
  if (preLead && !preLead.deposit_paid) {
    try {
      const profile = await getInstallerProfile(auth.userId);
      if (profile?.is_pro === true && profile.stripe_subscription_id) {
        const totalPriceCents = Math.round((preLead.estimated_price || 0) * 100);
        const feeCents = await computePlatformFeeCents({
          installerId: auth.userId,
          profile,
          totalPriceCents,
          leadSource: preLead.source,
          capCents: totalPriceCents,
        });

        if (feeCents > 0) {
          const subscription = await stripe.subscriptions.retrieve(profile.stripe_subscription_id);
          const customerId =
            typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;

          // The fee is denominated in the job's currency; an invoice item
          // must match the billing customer's currency. A Canadian installer
          // on a legacy USD subscription can't be auto-invoiced in CAD —
          // surface it for manual billing rather than mis-charge.
          if (subscription.currency !== chargeCurrency(profile)) {
            throw new Error(
              `Billing currency ${subscription.currency} ≠ job currency ${chargeCurrency(profile)} — invoice fee of ${feeCents} manually`
            );
          }

          await stripe.invoiceItems.create({
            customer: customerId,
            amount: feeCents,
            currency: subscription.currency,
            description: `Platform maintenance fee — Job #${leadId.slice(0, 8)} (paid via cash/check/Venmo)`,
          });

          const invoice = await stripe.invoices.create(
            {
              customer: customerId,
              collection_method: "charge_automatically",
              auto_advance: false,
              metadata: { type: "cash_fee_invoice", lead_id: leadId, installer_id: auth.userId },
            },
            { idempotencyKey: `cash-fee-invoice-${leadId}` }
          );

          const finalized = await stripe.invoices.finalizeInvoice(invoice.id!);

          let cashFeeStatus = finalized.status === "paid" ? "paid" : "pending";
          try {
            const paid = await stripe.invoices.pay(finalized.id!);
            cashFeeStatus = paid.status === "paid" ? "paid" : "pending";
          } catch (payErr) {
            // Invoice exists and is open — Stripe's normal dunning/retry
            // flow (and the invoice.payment_failed webhook) takes over from here.
            console.error("[MarkPaid] Cash fee invoice payment failed for lead:", leadId, payErr);
            cashFeeStatus = "payment_failed";
          }

          await supabase
            .from("leads")
            .update({
              cash_fee_invoice_id: invoice.id,
              cash_fee_cents: feeCents,
              cash_fee_status: cashFeeStatus,
            })
            .eq("id", leadId);

          console.log(`[MarkPaid] Cash fee invoice for lead ${leadId}: $${feeCents / 100} -> ${cashFeeStatus}`);
        }
      }
    } catch (feeErr) {
      // Never block marking the job paid over a billing hiccup.
      console.error("[MarkPaid] Cash fee invoicing error for lead:", leadId, feeErr);
    }
  }

  // Fire booking confirmation email to customer (non-blocking)
  console.log("[MarkPaid] Firing booking confirmation for lead:", leadId);
  import("@/lib/email").then(async ({ sendBookingConfirmation, quoteDataToBookingUnits }) => {
    try {
      const { data: lead } = await supabase
        .from("leads")
        .select("customer_name, customer_email, address, scheduled_at, estimated_price, deposit_amount, installer_id, notes, quote_data")
        .eq("id", leadId)
        .single();

      console.log("[MarkPaid] Lead data:", lead?.customer_email || "NO EMAIL", lead?.installer_id || "NO INSTALLER");
      if (!lead?.customer_email || !lead.installer_id) return;

      const { data: installer } = await supabase
        .from("profiles")
        .select("business_name, phone, avatar_url")
        .eq("id", lead.installer_id)
        .single();

      const result = await sendBookingConfirmation({
        customerName: lead.customer_name || "Customer",
        customerEmail: lead.customer_email,
        installerName: installer?.business_name || "Your Installer",
        installerPhone: installer?.phone || undefined,
        installerAvatarUrl: installer?.avatar_url || undefined,
        scheduledDate: lead.scheduled_at || new Date().toISOString().split("T")[0],
        address: lead.address || "",
        depositAmount: lead.deposit_amount || 0,
        totalPrice: lead.estimated_price || 0,
        jobDescription: lead.notes || "Storage Unit Installation",
        units: quoteDataToBookingUnits(lead.quote_data),
        leadId,
      }, await currencyForInstaller(lead.installer_id));
      console.log("[MarkPaid] Booking confirmation result:", result);
    } catch (err) {
      console.error("[MarkPaid] Booking confirmation error:", err);
    }
  }).catch((err: unknown) => console.error("[MarkPaid] Email import failed:", err));

  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// checkInstallerPaymentInfo — Check installer's Stripe and Pro status
//
// Used by clients to display correct fee breakdown.
// Note: Tax is ALWAYS collected at installation, never upfront.
// ═══════════════════════════════════════════════════════════════════════════

export interface InstallerPaymentInfo {
  hasStripeConnected: boolean;
  isPro: boolean;
}

export async function checkInstallerPaymentInfo(installerId: string): Promise<InstallerPaymentInfo> {
  const profile = await getInstallerProfile(installerId);
  const hasStripeConnected = !!profile?.stripe_account_id;
  const isPro = profile?.is_pro === true;

  return {
    hasStripeConnected,
    isPro,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// createBalanceCheckout — PUBLIC (no auth). Creates a fresh Stripe Checkout
// Session for the remaining balance on a lead. Used by /payment/collect/[leadId]
// so the email link never expires (it always creates a new session on visit).
// ═══════════════════════════════════════════════════════════════════════════

export interface BalanceCheckoutResult {
  success: boolean;
  url?: string;
  error?: string;
  alreadyPaid?: boolean;
}

// Columns every balance calculation needs (see computeBalanceDue).
const BALANCE_COLUMNS = "estimated_price, deposit_amount, deposit_paid, discount_amount, sales_tax_amount";

// ── getBalanceSummary — PUBLIC (no auth) ────────────────────────────────
// What /payment/collect/[leadId] shows before sending the customer to
// Stripe: the balance and who it's owed to, so they can add a tip first.
export interface BalanceSummary {
  success: boolean;
  alreadyPaid?: boolean;
  balance?: number;
  businessName?: string;
  customerFirstName?: string;
  error?: string;
}

export async function getBalanceSummary(leadId: string): Promise<BalanceSummary> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const { data: lead } = await supabase
    .from("leads")
    .select(`installer_id, customer_name, status, payout_status, ${BALANCE_COLUMNS}`)
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { success: false, error: "Order not found." };

  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, alreadyPaid: true };
  }
  const balance = computeBalanceDue(lead);
  if (balance <= 0) return { success: false, alreadyPaid: true };

  const { data: nameData } = await supabase
    .from("profiles")
    .select("business_name, first_name, last_name")
    .eq("id", lead.installer_id)
    .maybeSingle();
  const businessName =
    nameData?.business_name ||
    [nameData?.first_name, nameData?.last_name].filter(Boolean).join(" ") ||
    "Your Installer";

  return {
    success: true,
    balance,
    businessName,
    customerFirstName: (lead.customer_name || "").split(" ")[0] || undefined,
  };
}

// ── createBalanceCheckout ─────────────────────────────────────────────────
// `tip` is the optional free-form tip the customer typed on the payment page.
// It's charged as its own line item, carries NO platform fee and no sales
// tax, and is recorded on the lead (tip_amount) by the webhook.
export async function createBalanceCheckout(
  leadId: string,
  tip?: number | string | null
): Promise<BalanceCheckoutResult> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const parsedTip = parseTipCents(tip);
  if ("error" in parsedTip) return { success: false, error: parsedTip.error };
  const tipCents = parsedTip.cents;

  // Look up lead — public, no auth required
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select(`installer_id, customer_email, customer_name, status, payout_status, source, ${BALANCE_COLUMNS}`)
    .eq("id", leadId)
    .single();

  if (leadError || !lead) {
    return { success: false, error: "Order not found." };
  }

  // Already paid — don't create a new session
  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, alreadyPaid: true, error: "This order has already been paid." };
  }

  // Calculate balance — shared with every other balance path (see
  // computeBalanceDue). Only credits the deposit when it was actually
  // collected (deposit_paid): the Allison Anderson quote ($1,431, never
  // deposited) once asked for $1,073.25 because the expected-but-unpaid
  // deposit was credited. Also subtracts the discount, which this link used
  // to ignore even though the job ticket and saved-card charge applied it.
  const balance = computeBalanceDue(lead);
  if (balance <= 0) {
    return { success: false, alreadyPaid: true, error: "No balance due." };
  }

  // Look up installer's Stripe account
  const profile = await getInstallerProfile(lead.installer_id);
  const installerStripeId = profile?.stripe_account_id;
  if (!installerStripeId) {
    return { success: false, error: "Installer payment account not configured." };
  }

  // Resolve business name for description
  const { data: nameData } = await supabase
    .from("profiles")
    .select("business_name, first_name, last_name")
    .eq("id", lead.installer_id)
    .single();

  const bizName = nameData?.business_name ||
    [nameData?.first_name, nameData?.last_name].filter(Boolean).join(" ") ||
    "Your Installer";

  try {
    const amountCents = Math.round(balance * 100);
    const baseUrl = siteConfig.baseUrl;

    // ── Platform fee ──────────────────────────────────────────────────
    // Same rationale as createPaymentSession: if no deposit was ever
    // collected, the platform's cut has never been taken, so it must be
    // deducted from this full-balance charge instead of assumed already
    // collected via a deposit PaymentIntent. If a deposit WAS collected,
    // only post-deposit add-ons whose own deposit is still unpaid owe a fee.
    // The tip is never part of the fee base or the cap.
    let applicationFeeCents = 0;
    let addonIds: string[] = [];
    if (!lead.deposit_paid) {
      applicationFeeCents = await computePlatformFeeCents({
        installerId: lead.installer_id,
        profile,
        totalPriceCents: Math.round((lead.estimated_price || 0) * 100),
        leadSource: lead.source,
        capCents: amountCents,
      });
    } else {
      const addonFee = await pendingAddonFeeForBalance(leadId, amountCents);
      applicationFeeCents = addonFee.feeCents;
      addonIds = addonFee.addonIds;
    }

    const ready = await assertDirectChargeReady(stripe, installerStripeId);
    if (!ready.ready) return { success: false, error: ready.reason };

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      {
        price_data: {
          currency: chargeCurrency(profile),
          product_data: {
            name: `Storage Unit — Balance Due (${bizName})`,
            description: `Job #${leadId.slice(0, 8)}`,
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ];
    if (tipCents > 0) {
      lineItems.push({
        price_data: {
          currency: chargeCurrency(profile),
          product_data: { name: `Tip for ${bizName}` },
          unit_amount: tipCents,
        },
        quantity: 1,
      });
    }

    const session = await createLeadCheckoutSession(
      {
        mode: "payment",
        line_items: lineItems,
        payment_intent_data: {
          ...(applicationFeeCents > 0 && { application_fee_amount: applicationFeeCents }),
        },
        customer_email: lead.customer_email || undefined,
        success_url: `${baseUrl}/payment/success?job=${leadId}`,
        cancel_url: `${baseUrl}/payment/collect/${leadId}`,
        metadata: {
          lead_id: leadId,
          type: "final_payment",
          installer_stripe_id: installerStripeId,
          platform_fee_cents: String(applicationFeeCents),
          ...(tipCents > 0 && { tip_cents: String(tipCents) }),
          ...(addonIds.length > 0 && { addon_ids: addonIds.join(",") }),
        },
      },
      installerStripeId
    );

    if (!session.url) {
      return { success: false, error: "Failed to create checkout session." };
    }

    return { success: true, url: session.url };
  } catch (err) {
    console.error("[BalanceCheckout] Stripe error:", err);
    return { success: false, error: "Payment system error. Please try again." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// chargeBalanceOffSession — AUTH (installer-owned). Charges the saved card
// for the remaining balance without customer interaction.
//
// Requires the lead's deposit to have been collected with our setup_future_usage
// flow (see createDepositIntent). Falls back to a Checkout URL when the
// PaymentMethod isn't on file yet (legacy leads) or when Stripe demands
// customer authentication (3DS / SCA).
// ═══════════════════════════════════════════════════════════════════════════

export interface OffSessionChargeResult {
  success: boolean;
  paymentIntentId?: string;
  alreadyPaid?: boolean;
  /** Customer must complete 3DS — front the existing /payment/collect/[leadId] link. */
  requiresAuthentication?: boolean;
  /** No saved card on file — use the Checkout fallback URL. */
  fallbackUrl?: string;
  error?: string;
}

export async function chargeBalanceOffSession(
  leadId: string
): Promise<OffSessionChargeResult> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select(
      "installer_id, customer_id, estimated_price, deposit_amount, deposit_paid, sales_tax_amount, discount_amount, customer_email, customer_name, status, payout_status, stripe_customer_id, stripe_payment_method_id, stripe_customer_account_id"
    )
    .eq("id", leadId)
    .single();

  if (leadError || !lead) return { success: false, error: "Order not found." };

  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, alreadyPaid: true, error: "This order has already been paid." };
  }

  // Mirror createBalanceCheckout's balance math — discount reduces balance,
  // tax is added (installer collects tax with balance). Deposit only credits
  // when actually collected (deposit_paid); see createBalanceCheckout for
  // the full rationale.
  const balance = computeBalanceDue(lead);
  if (balance <= 0) {
    return { success: false, alreadyPaid: true, error: "No balance due." };
  }

  // Legacy leads (deposited before the setup_future_usage migration), or a
  // lead that never itself collected a deposit, won't have their own saved
  // card. Fall back to a card the same customer saved on a PREVIOUS quote
  // with this installer (customers.stripe_customer_id / see migration 134)
  // before giving up — the installer is already trusted to charge a saved
  // card off-session only when appropriate; this just widens which of the
  // customer's cards that trust can draw on, not the trust boundary itself.
  const savedCard = await findSavedCard(lead);
  if (!savedCard) {
    const baseUrl = siteConfig.baseUrl;
    return {
      success: false,
      fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
      error: "Saved card not on file for this lead. Use the payment link.",
    };
  }

  const profile = await getInstallerProfile(lead.installer_id);
  const installerStripeId = profile?.stripe_account_id;
  if (!installerStripeId) {
    return { success: false, error: "Installer payment account not configured." };
  }

  const amountCents = Math.round(balance * 100);

  // Balance normally carries no platform fee (it was taken from the
  // deposit) — except for post-deposit add-ons whose own deposit was never
  // collected; their fee rides this charge. A never-deposited lead can't
  // have add-ons, so this is 0 there.
  const addonFee = lead.deposit_paid
    ? await pendingAddonFeeForBalance(leadId, amountCents)
    : { feeCents: 0, addonIds: [] as string[] };

  const ready = await assertDirectChargeReady(stripe, installerStripeId);
  if (!ready.ready) return { success: false, error: ready.reason };

  // The saved card must live on the account being charged. Cards saved before
  // the direct-charge migration are on the platform, so clone them across;
  // if that isn't possible, fall back to the payment link rather than failing
  // the job.
  const scopedCard = await resolveCardForAccount(stripe, installerStripeId, savedCard, {
    email: lead.customer_email,
    name: lead.customer_name,
  });
  if (!scopedCard) {
    const baseUrl = siteConfig.baseUrl;
    return {
      success: false,
      fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
      error: "Saved card can't be charged on the installer's account. Use the payment link.",
    };
  }

  try {
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: amountCents,
        currency: chargeCurrency(profile),
        customer: scopedCard.customerId,
        payment_method: scopedCard.paymentMethodId,
        off_session: true,
        confirm: true,
        // Balance carries no platform fee — platform took its cut from the
        // deposit — apart from unpaid add-on fees (see addonFee above). The
        // rest stays in the installer's account (direct charge — they are
        // the merchant).
        ...(addonFee.feeCents > 0 && { application_fee_amount: addonFee.feeCents }),
        receipt_email: lead.customer_email || undefined,
        metadata: {
          lead_id: leadId,
          leadId,
          type: "final_payment",
          installer_stripe_id: installerStripeId,
          platform_fee_cents: String(addonFee.feeCents),
          ...(addonFee.addonIds.length > 0 && { addon_ids: addonFee.addonIds.join(",") }),
        },
      },
      // Amount is part of the key: an add-on raises the balance, and Stripe
      // rejects reusing a key with different parameters for 24h — which
      // would block retrying a declined charge after the quote grew.
      onAccount(installerStripeId, { idempotencyKey: `balance-${leadId}-${amountCents}` })
    );

    if (paymentIntent.status === "succeeded") {
      // Webhook will mark the lead paid + send receipts. Don't double-write here.
      return { success: true, paymentIntentId: paymentIntent.id };
    }

    // confirm:true should yield "succeeded" or throw. Anything else is unexpected.
    console.warn(
      "[OffSessionCharge] Unexpected PaymentIntent status:",
      paymentIntent.status,
      "| lead:",
      leadId
    );
    return {
      success: false,
      paymentIntentId: paymentIntent.id,
      error: `Payment did not complete (status: ${paymentIntent.status}).`,
    };
  } catch (err) {
    // Stripe surfaces 3DS / SCA requirements as a `card_error` with
    // `code: 'authentication_required'`. The PI is still on Stripe, so the
    // customer can complete it via the existing redirect Checkout flow.
    if (err instanceof Stripe.errors.StripeCardError) {
      const code = err.code;
      if (code === "authentication_required") {
        const baseUrl = siteConfig.baseUrl;
        console.log(
          "[OffSessionCharge] 3DS required — falling back to Checkout for lead:",
          leadId
        );
        return {
          success: false,
          requiresAuthentication: true,
          fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
          error: "Customer authentication required. Send them the payment link.",
        };
      }
      console.error("[OffSessionCharge] Card declined:", code, err.message);
      return {
        success: false,
        error: err.message || "Card was declined.",
      };
    }
    console.error("[OffSessionCharge] Stripe error:", err);
    return { success: false, error: "Payment system error. Please try again." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// chargeDepositOffSession — AUTH (installer-owned). Charges a saved card
// for just the DEPOSIT on a lead that has never been paid — the installer
// equivalent of the customer-facing /pay checkout, for jobs that skipped
// it. Mirrors chargeBalanceOffSession's card-resolution/off-session pattern
// but targets the deposit amount (via getDepositAmount) instead of the full
// balance, and uses metadata.type: "deposit" so it lands in the SAME
// payment_intent.succeeded webhook branch createDepositIntent already uses
// — no webhook changes needed.
// ═══════════════════════════════════════════════════════════════════════════

export async function chargeDepositOffSession(
  leadId: string
): Promise<OffSessionChargeResult> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select(
      "installer_id, customer_id, estimated_price, deposit_paid, status, payout_status, source, customer_email, customer_name, stripe_customer_id, stripe_payment_method_id, stripe_customer_account_id, discount_code, discount_amount"
    )
    .eq("id", leadId)
    .single();

  if (leadError || !lead) return { success: false, error: "Order not found." };

  if (lead.deposit_paid || lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, alreadyPaid: true, error: "This order already has a deposit or payment on file." };
  }

  const totalPrice = lead.estimated_price || 0;
  if (totalPrice <= 0) {
    return { success: false, error: "No price set for this quote." };
  }
  const depositAmount = await getDepositAmount(totalPrice, lead.installer_id || undefined);

  // Same fallback pattern as chargeBalanceOffSession: this lead's own saved
  // card, then the customer's card from a previous quote with this
  // installer (customers table — see migration 134).
  const savedCard = await findSavedCard(lead);
  if (!savedCard) {
    const baseUrl = siteConfig.baseUrl;
    return {
      success: false,
      fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
      error: "Saved card not on file for this customer. Use the payment link.",
    };
  }

  const depositAmountCents = Math.round(depositAmount * 100);
  const totalPriceCents = Math.round(totalPrice * 100);
  const source = (lead.source as LeadSource | null) || "platform";
  const partner = await attributeLeadToPartner({
    leadId,
    installerId: lead.installer_id,
    discountCode: lead.discount_code,
    customerEmail: lead.customer_email,
    totalPriceCents,
    discountCents: Math.round((Number(lead.discount_amount) || 0) * 100),
  });
  const split = await resolveDepositFeeSplit({
    installerId: lead.installer_id,
    totalPriceCents,
    depositAmountCents,
    source,
    partnerCutCents: partner?.collectCents,
    referralPartnerId: partner?.partnerId,
  });

  if (!split.installerStripeId) {
    return { success: false, error: "Installer payment account not configured." };
  }

  const depositReady = await assertDirectChargeReady(stripe, split.installerStripeId);
  if (!depositReady.ready) return { success: false, error: depositReady.reason };

  const scopedCard = await resolveCardForAccount(stripe, split.installerStripeId, savedCard, {
    email: lead.customer_email,
    name: lead.customer_name,
  });
  if (!scopedCard) {
    const baseUrl = siteConfig.baseUrl;
    return {
      success: false,
      fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
      error: "Saved card can't be charged on the installer's account. Use the payment link.",
    };
  }

  try {
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: depositAmountCents,
        currency: split.currency,
        customer: scopedCard.customerId,
        payment_method: scopedCard.paymentMethodId,
        off_session: true,
        confirm: true,
        application_fee_amount: split.applicationFeeCents,
        receipt_email: lead.customer_email || undefined,
        metadata: {
          lead_id: leadId,
          leadId,
          type: "deposit",
          source,
          installer_id: lead.installer_id,
          customer_name: lead.customer_name || "",
          customer_email: lead.customer_email || "",
          ...split.metadataFields,
        },
      },
      onAccount(split.installerStripeId, {
        // The partner cut changes the request body, so it's part of the key.
        idempotencyKey: `deposit-offsession-${leadId}${split.partnerCollectedCents ? `-p${split.partnerCollectedCents}` : ""}`,
      })
    );

    if (paymentIntent.status === "succeeded") {
      // Webhook will mark the deposit collected + send receipts. Don't double-write here.
      console.log(`[DepositOffSession] ${split.logLabel}: $${totalPrice} build | Deposit $${depositAmountCents / 100} → Platform $${split.platformFeeCents / 100}, Installer $${split.installerReceivesCents / 100}`);
      return { success: true, paymentIntentId: paymentIntent.id };
    }

    console.warn(
      "[DepositOffSession] Unexpected PaymentIntent status:",
      paymentIntent.status,
      "| lead:",
      leadId
    );
    return {
      success: false,
      paymentIntentId: paymentIntent.id,
      error: `Payment did not complete (status: ${paymentIntent.status}).`,
    };
  } catch (err) {
    if (err instanceof Stripe.errors.StripeCardError) {
      const code = err.code;
      if (code === "authentication_required") {
        const baseUrl = siteConfig.baseUrl;
        console.log(
          "[DepositOffSession] 3DS required — falling back to Checkout for lead:",
          leadId
        );
        return {
          success: false,
          requiresAuthentication: true,
          fallbackUrl: `${baseUrl}/payment/collect/${leadId}`,
          error: "Customer authentication required. Send them the payment link.",
        };
      }
      console.error("[DepositOffSession] Card declined:", code, err.message);
      return {
        success: false,
        error: err.message || "Card was declined.",
      };
    }
    console.error("[DepositOffSession] Stripe error:", err);
    return { success: false, error: "Payment system error. Please try again." };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// createDepositIntent — Creates a PaymentIntent for inline Stripe Elements
//
// Returns clientSecret for the Payment Element (no redirect needed).
// Used by BookingModal for inline deposit collection.
// ═══════════════════════════════════════════════════════════════════════════

export type { LeadSource };

export interface DepositIntentInput {
  leadId: string;
  amount: number;                    // Deposit amount in dollars (includes tax if applicable)
  totalPrice: number;                // Total job price in dollars (for fee calculation) — includes delivery fee
  installerId?: string;              // Supabase user ID of installer (optional for platform leads)
  source: LeadSource;                // Where the lead came from
  customerEmail?: string;
  customerName?: string;
  scheduledAt?: string;
  timePreference?: string;           // "morning" | "afternoon" | undefined
  // Tax info for installer records
  salesTaxAmount?: number;           // Tax amount in dollars (on build price only, NOT delivery fee)
  billingState?: string;             // 2-letter state code
  billingLine1?: string;             // Street address
  billingLine2?: string;             // Apt / suite
  billingCity?: string;              // City
  billingZip?: string;               // 5-digit ZIP
  // Discount code (installer-specific promo codes — reduces balance, not deposit)
  discountCode?: string;             // The code string (for tracking)
  discountCodeAmount?: number;       // Resolved dollar amount to deduct from balance
  // Delivery fee (tax-exempt, but included in totalPrice for fee calculation)
  deliveryFeeAmount?: number;        // Delivery fee in dollars (0 or undefined = no delivery fee)
  // Facebook share discount (platform-funded — reduces platform fee, not installer revenue)
  fbShareDiscountAmount?: number;    // Dollar amount absorbed by platform from its network fee
}

export interface DepositIntentResult {
  success: boolean;
  clientSecret?: string;
  // Lets the Payment Element show this customer's saved card(s), if any
  // (from this or a previous quote), as selectable options.
  stripeCustomerId?: string;
  customerSessionClientSecret?: string;
  // The connected account this PaymentIntent was created on (direct charge).
  // Stripe.js MUST be initialized with this same account or it can't read the
  // client secret. Absent when the installer has no Stripe connected and the
  // deposit is charged on the platform.
  connectedAccountId?: string;
  error?: string;
}

const depositIntentSchema = z.object({
  leadId: z.string().uuid("Invalid lead ID"),
  amount: z.number().positive("Deposit must be positive").max(100_000, "Amount too large"),
  totalPrice: z.number().positive("Total price must be positive").max(1_000_000, "Price too large"),
  installerId: z.string().uuid("Invalid installer ID").optional(),
  source: z.enum(["platform", "partner_link", "installer_manual", "facebook_referral", "platform_campaign"]),
  customerEmail: z.union([z.email("Invalid email"), z.literal("")]).optional().transform(v => v || undefined),
  customerName: z.string().max(200).optional(),
  scheduledAt: z.string().max(30).optional(),
  timePreference: z.enum(["morning", "afternoon"]).optional(),
  salesTaxAmount: z.number().min(0).max(100_000).optional(),
  billingState: z.string().max(2).optional(),
  billingLine1: z.string().max(200).optional(),
  billingLine2: z.string().max(200).optional(),
  billingCity: z.string().max(100).optional(),
  billingZip: z.string().max(10).optional(),
  discountCode: z.string().max(50).optional(),
  discountCodeAmount: z.number().min(0).max(100_000).optional(),
  deliveryFeeAmount: z.number().min(0).max(10_000).optional(),
  fbShareDiscountAmount: z.number().min(0).max(100_000).optional(),
});

// ── Deposit fee-routing split ─────────────────────────────────────────────
// Shared by createDepositIntent (inline Elements, customer-facing) and
// chargeDepositOffSession (installer-initiated, off-session) so the
// platform/installer split can never drift between the two entry points —
// see computePlatformFeeCents's comment above for why that's worth
// guarding against (it already happened once).
interface DepositFeeSplit {
  /** Currency of the deposit charge (and so of every amount here). */
  currency: CurrencyCode;
  platformFeeCents: number;
  /**
   * What to send as application_fee_amount: the platform fee plus a referral
   * partner's cut when one rides on this deposit (see @/lib/referral-partners).
   * platformFeeCents stays the platform's own revenue.
   */
  applicationFeeCents: number;
  /** Referral partner cut included in applicationFeeCents (0 = none). */
  partnerCollectedCents: number;
  installerReceivesCents: number;
  installerStripeId: string | null;
  isPro: boolean;
  feeWaived: boolean;
  metadataFields: Record<string, string>;
  logLabel: string;
}

// Referral partner cut on top of the platform's split. Collected only on a
// direct charge (there's a connected account to take it from) and only if
// platform fee + cut fit inside the deposit — all or nothing. Anything not
// collected here is recorded as owed by the installer when the deposit lands.
async function resolveDepositFeeSplit(
  params: Parameters<typeof resolveBaseDepositFeeSplit>[0] & {
    partnerCutCents?: number;
    referralPartnerId?: string | null;
  },
): Promise<DepositFeeSplit> {
  const { partnerCutCents = 0, referralPartnerId = null, ...base } = params;
  const split = await resolveBaseDepositFeeSplit(base);
  const collected = split.installerStripeId
    ? collectibleCutCents({ depositCents: base.depositAmountCents, platformFeeCents: split.platformFeeCents, cutCents: partnerCutCents })
    : 0;
  return {
    ...split,
    applicationFeeCents: split.platformFeeCents + collected,
    partnerCollectedCents: collected,
    installerReceivesCents: split.installerReceivesCents - collected,
    metadataFields: {
      ...split.metadataFields,
      ...(referralPartnerId && {
        referral_partner_id: referralPartnerId,
        partner_cut_cents: String(collected),
        installer_receives_cents: String(split.installerReceivesCents - collected),
      }),
    },
  };
}

async function resolveBaseDepositFeeSplit(params: {
  installerId: string;
  totalPriceCents: number;
  depositAmountCents: number;
  source: LeadSource;
  fbShareDiscountCents?: number;
}): Promise<Omit<DepositFeeSplit, "applicationFeeCents" | "partnerCollectedCents">> {
  const { installerId, totalPriceCents, depositAmountCents, source, fbShareDiscountCents = 0 } = params;

  const installerProfile = await getInstallerProfile(installerId);
  const isPro = installerProfile?.is_pro === true;
  const installerStripeId = installerProfile?.stripe_account_id ?? null;
  const currency = chargeCurrency(installerProfile);
  const feeOverride = installerProfile?.platform_fee_override;
  const hasFeeOverride = feeOverride !== null && feeOverride !== undefined;

  const completedJobs = await getCompletedJobCount(installerId);
  const hasActiveSubscription = !!installerProfile?.stripe_subscription_id;
  const qualifiesForFreeJob = completedJobs < FREE_JOBS_LIMIT && !!installerStripeId && !hasActiveSubscription;
  const shouldSplitDeposit = isPro && !!installerStripeId;

  if (qualifiesForFreeJob && installerStripeId) {
    // ── First 3 Jobs: Zero Platform Fees ─────────────────────────────────
    const installerReceivesCents = depositAmountCents;
    return {
      currency,
      platformFeeCents: 0,
      installerReceivesCents,
      installerStripeId,
      isPro,
      feeWaived: true,
      metadataFields: {
        is_pro: isPro ? "true" : "false",
        fee_waived: "true",
        completed_jobs: String(completedJobs),
        platform_fee_cents: "0",
        platform_fee_rate: "0% (first 3 jobs free)",
        installer_receives_cents: String(installerReceivesCents),
        installer_stripe_id: installerStripeId,
      },
      logLabel: `FREE JOB ${completedJobs + 1}/${FREE_JOBS_LIMIT}`,
    };
  }

  if (hasFeeOverride && shouldSplitDeposit && installerStripeId) {
    // ── Fee Override (Founder / special rate) + Stripe ───────────────────
    // Bounds-check: clamp override to [0, 0.25] to prevent negative fees
    // or unreasonable platform takes from misconfigured DB values.
    const rawRate = Number(feeOverride);
    const overrideRate = Math.max(0, Math.min(rawRate, 0.25));
    if (rawRate !== overrideRate) {
      console.warn(`[Deposit] Fee override out of bounds: ${rawRate} → clamped to ${overrideRate} (installer ${installerId})`);
    }
    const platformFeeCents = Math.round(totalPriceCents * overrideRate);
    const installerReceivesCents = depositAmountCents - platformFeeCents;
    return {
      currency,
      platformFeeCents,
      installerReceivesCents,
      installerStripeId,
      isPro,
      feeWaived: false,
      metadataFields: {
        is_pro: "true",
        fee_override: String(overrideRate),
        platform_fee_cents: String(platformFeeCents),
        platform_fee_rate: `${overrideRate * 100}%`,
        installer_receives_cents: String(installerReceivesCents),
        installer_stripe_id: installerStripeId,
      },
      logLabel: `Founder (${overrideRate * 100}% override)`,
    };
  }

  if (shouldSplitDeposit && installerStripeId) {
    // ── Pro + Stripe: Split deposit via destination charge ────────────────
    // Fee rate depends on lead source — network leads (platform-acquired)
    // pay 15%, direct leads (installer's own booking link or manual quote)
    // pay 3%.
    const isDirectLead = isDirectLeadSource(source);
    const platformFeeRate = platformFeeRateForSource(source);
    const basePlatformFeeCents = Math.round(totalPriceCents * platformFeeRate);
    // FB share discount: platform absorbs the discount from its own fee (installer unaffected)
    const platformFeeCents = Math.max(0, basePlatformFeeCents - fbShareDiscountCents);
    const installerReceivesCents = depositAmountCents - platformFeeCents;
    return {
      currency,
      platformFeeCents,
      installerReceivesCents,
      installerStripeId,
      isPro,
      feeWaived: false,
      metadataFields: {
        is_pro: "true",
        platform_fee_cents: String(platformFeeCents),
        platform_fee_rate: `${(platformFeeRate * 100).toFixed(0)}%`,
        lead_type: isDirectLead ? "direct" : "network",
        installer_receives_cents: String(installerReceivesCents),
        installer_stripe_id: installerStripeId,
        fb_share_discount_cents: String(fbShareDiscountCents),
      },
      logLabel: `Pro (Stripe, ${isDirectLead ? "direct" : "network"})`,
    };
  }

  // ── No Stripe connected: Full deposit to Platform ──────────────────────
  return {
    currency,
    platformFeeCents: depositAmountCents,
    installerReceivesCents: 0,
    installerStripeId: null,
    isPro,
    feeWaived: false,
    metadataFields: {
      is_pro: isPro ? "true" : "false",
      platform_fee_cents: String(depositAmountCents),
      platform_fee_rate: "15%",
      installer_receives_cents: "0",
    },
    logLabel: "No Stripe",
  };
}

export async function createDepositIntent(
  input: DepositIntentInput
): Promise<DepositIntentResult> {
  // Validate all inputs before processing
  const parsed = depositIntentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid input: " + parsed.error.issues[0]?.message };
  }

  const { leadId, amount, totalPrice, installerId, source: clientSource, customerEmail, customerName, scheduledAt, timePreference, salesTaxAmount, billingState, billingLine1, billingLine2, billingCity, billingZip, discountCode, discountCodeAmount, deliveryFeeAmount, fbShareDiscountAmount } = parsed.data;
  // A platform-attributed source (marketing campaign) was set server-side when
  // the lead was created. The client-sent source must never downgrade it —
  // otherwise this call's `leads.source` update below would flip a 15% network
  // lead back to a 3% direct one.
  const { data: existingLead } = await supabase
    .from("leads")
    .select("source")
    .eq("id", leadId)
    .maybeSingle();
  const source: LeadSource = isLockedPlatformSource(existingLead?.source)
    ? (existingLead!.source as LeadSource)
    : clientSource;
  const promoCodeCents = discountCodeAmount ? Math.round(discountCodeAmount * 100) : 0;
  const deliveryFeeCents = deliveryFeeAmount ? Math.round(deliveryFeeAmount * 100) : 0;
  const fbShareDiscountCents = fbShareDiscountAmount ? Math.round(fbShareDiscountAmount * 100) : 0;

  if (!leadId || !amount || !installerId || !totalPrice) {
    const missing = [
      !leadId && "leadId",
      !amount && "deposit amount",
      !installerId && "installerId",
      !totalPrice && "totalPrice",
    ].filter(Boolean).join(", ");
    return { success: false, error: `Missing required parameters: ${missing}.` };
  }

  // ── Server-side deposit re-derivation ─────────────────────────────────
  // Re-derive the expected deposit from totalPrice + installer config to
  // prevent a tampered client from submitting a reduced deposit amount.
  const expectedDeposit = await getDepositAmount(totalPrice, installerId);
  if (Math.abs(amount - expectedDeposit) > 0.01) {
    console.warn(`[Deposit] Amount mismatch: client sent $${amount}, expected $${expectedDeposit} for $${totalPrice} build (installer ${installerId})`);
    return { success: false, error: "Deposit amount mismatch. Please refresh and try again." };
  }

  // Deposit is always charged WITHOUT tax. Tax is collected by installer at installation.
  // Deposit uses installer's custom rate (min 15%) — discount codes only affect the remaining balance.
  const depositAmountCents = Math.round(amount * 100);
  const totalPriceCents = Math.round(totalPrice * 100);
  const taxCents = salesTaxAmount ? Math.round(salesTaxAmount * 100) : 0;
  // Balance = (totalPrice - deposit - discounts) + tax.
  // promoCodeCents: installer-funded discount code (installer absorbs from balance)
  // fbShareDiscountCents: platform-funded share discount (platform absorbs from fee)
  const balanceWithTaxCents = (totalPriceCents - depositAmountCents - promoCodeCents - fbShareDiscountCents) + taxCents;

  try {
    // ── Determine fee routing based on Pro status and Stripe connection ───────
    //
    // DEPOSIT ONLY (no tax) is always charged. Tax collected at installation.
    //
    // Fee rates (calculated on BUILD PRICE) — source-dependent:
    //   - No Stripe connected:        15% → all to Platform (until they connect Stripe)
    //   - Direct lead + Stripe:       3% → Platform (maintenance fee), 12% → Installer
    //   - Network lead + Stripe:     15% → Platform, 0% via Stripe Connect upfront
    //                                (installer collects balance at install)
    //
    // Referral partner: from the /r/<code> cookie this customer arrived with,
    // or the partner's code typed as the discount code.
    const partner = await attributeLeadToPartner({
      leadId,
      installerId,
      refCode: (await cookies()).get(PARTNER_REF_COOKIE)?.value ?? null,
      discountCode,
      customerEmail,
      totalPriceCents,
      discountCents: promoCodeCents,
    });
    const split = await resolveDepositFeeSplit({
      installerId,
      totalPriceCents,
      depositAmountCents,
      source,
      fbShareDiscountCents,
      partnerCutCents: partner?.collectCents,
      referralPartnerId: partner?.partnerId,
    });

    // ── Direct charge routing ──────────────────────────────────────────
    // With a connected installer the PaymentIntent is created ON their
    // account, making them the merchant of record (and so liable for
    // disputes and processing fees). Installers with no Stripe connected
    // still charge on the platform — the "No Stripe" split gives the
    // platform the whole deposit anyway.
    const chargeAccountId = split.installerStripeId;
    if (chargeAccountId) {
      const ready = await assertDirectChargeReady(stripe, chargeAccountId);
      if (!ready.ready) return { success: false, error: ready.reason };
    }

    // Resolve / create the Stripe Customer ON THE CHARGING ACCOUNT so the
    // card is saved as a reusable PaymentMethod there (off-session balance
    // charging later).
    const stripeCustomerId = await getOrCreateStripeCustomerForLead(
      leadId,
      customerEmail,
      customerName,
      chargeAccountId
    );
    const customerSessionClientSecret = await createCustomerSessionSecret(
      stripeCustomerId,
      chargeAccountId
    );

    // ── Discount codes do NOT affect the deposit or platform fees. ──────────
    // Deposit uses installer's custom rate (min 15%). Discount reduces the
    // balance the installer collects at installation (installer absorbs their own discount codes).
    // Canadian installers whose Stripe account has pre-authorized debit on
    // also offer it here. A PAD deposit stays `processing` for days; the
    // lead is marked paid by the payment_intent.succeeded webhook when it
    // clears, never at checkout.
    const offerPad = await canAcceptPad(stripe, chargeAccountId, split.currency);
    // The idempotency key covers the request body, so the PAD variant needs
    // its own key or a retry after the capability changes would be rejected.
    // A referral partner's cut changes the body too, so it's part of the key.
    const partnerKey = split.partnerCollectedCents ? `-p${split.partnerCollectedCents}` : "";
    const depositIdempotencyKey = offerPad ? `deposit-${leadId}-pad${partnerKey}` : `deposit-${leadId}${partnerKey}`;

    const depositParams: Stripe.PaymentIntentCreateParams = {
      amount: depositAmountCents,
      currency: split.currency,
      ...(stripeCustomerId && { customer: stripeCustomerId }),
      setup_future_usage: "off_session",
      ...(chargeAccountId && {
        application_fee_amount: split.applicationFeeCents,
      }),
      receipt_email: customerEmail || undefined,
      metadata: {
        lead_id: leadId,
        leadId,
        type: "deposit",
        source,
        installer_id: installerId,
        customer_name: customerName || "",
        customer_email: customerEmail || "",
        scheduled_at: scheduledAt || "",
        sales_tax_cents: String(taxCents),
        billing_state: billingState || "",
        balance_due_with_tax_cents: String(balanceWithTaxCents),
        discount_code: discountCode || "",
        discount_code_cents: String(promoCodeCents),
        delivery_fee_cents: String(deliveryFeeCents),
        ...split.metadataFields,
      },
    };
    const intentOptions = (key: string): Stripe.RequestOptions =>
      chargeAccountId ? onAccount(chargeAccountId, { idempotencyKey: key }) : { idempotencyKey: key };

    let paymentIntent: Stripe.PaymentIntent | null = null;
    if (offerPad) {
      try {
        paymentIntent = await stripe.paymentIntents.create(
          { ...depositParams, ...PAD_INTENT_PARAMS },
          intentOptions(depositIdempotencyKey)
        );
      } catch (padErr) {
        // Adding bank debit must never stop a card deposit.
        console.error(`[Deposit] PAD intent failed for lead ${leadId}; retrying cards-only:`, padErr);
      }
    }
    if (!paymentIntent) {
      paymentIntent = await stripe.paymentIntents.create(
        { ...depositParams, payment_method_types: ["card"] },
        intentOptions(`deposit-${leadId}`)
      );
    }

    console.log(`[Deposit] ${split.logLabel}: $${totalPrice} build | Deposit $${depositAmountCents / 100} → Platform $${split.platformFeeCents / 100}, Installer $${split.installerReceivesCents / 100}${promoCodeCents ? ` | Discount -$${promoCodeCents / 100} off balance` : ""} | Balance+Tax: $${balanceWithTaxCents / 100}`);

    // Update lead with scheduling info, tax info, and discount (for reference)
    // Deposit stays at installer's configured rate — discount only reduces balance_due (installer absorbs)
    // Also backfill customer_email if it was provided (e.g. collected on /pay page)
    const leadUpdate: Record<string, unknown> = {
      source,
      scheduled_at: scheduledAt || null,
      time_preference: timePreference || null,
      sales_tax_amount: salesTaxAmount || null,
      billing_state: billingState || null,
      ...(billingLine1 && { address_line1: billingLine1 }),
      ...(billingLine2 && { address_line2: billingLine2 }),
      ...(billingCity && { address_city: billingCity, city: billingCity }),
      ...(billingState && { address_state: billingState, state: billingState }),
      ...(billingZip && { address_zip: billingZip }),
      ...(() => {
        const parts = [billingLine1, billingLine2, billingCity, billingState, billingZip].filter(Boolean);
        return parts.length ? { address: parts.join(", ") } : {};
      })(),
      ...(customerEmail && { customer_email: customerEmail }),
      updated_at: new Date().toISOString(),
      // Mark fee as waived if this is one of the installer's first 3 free jobs
      fee_status: split.feeWaived ? "waived" : "standard",
    };
    // If discount applied, reduce balance_due (installer absorbs the discount)
    // Deposit amount stays unchanged at the full 15%
    if (promoCodeCents > 0 || fbShareDiscountCents > 0) {
      leadUpdate.balance_due = totalPrice - (depositAmountCents / 100) - (promoCodeCents / 100) - (fbShareDiscountCents / 100);
    }
    // Store discount code info on the lead for tracking
    if (discountCode) {
      leadUpdate.discount_code = discountCode;
      leadUpdate.discount_amount = (promoCodeCents / 100);
    }
    // fb_share_discount is already set by applyFbShareDiscount server action
    // Store delivery fee on the lead and update estimated_price to include it
    if (deliveryFeeCents > 0) {
      leadUpdate.delivery_fee = (deliveryFeeCents / 100);
      leadUpdate.estimated_price = totalPrice; // totalPrice already includes delivery fee from BookingModal
    }
    await supabase
      .from("leads")
      .update(leadUpdate)
      .eq("id", leadId);

    // Increment discount code usage counter (fire-and-forget)
    if (discountCode && installerId) {
      incrementDiscountCodeUsage(discountCode, installerId).catch(() => {});
    }

    return {
      success: true,
      clientSecret: paymentIntent.client_secret || undefined,
      stripeCustomerId: stripeCustomerId || undefined,
      customerSessionClientSecret: customerSessionClientSecret || undefined,
      connectedAccountId: chargeAccountId || undefined,
    };
  } catch (err) {
    console.error("[Payment] PaymentIntent error:", err);
    return {
      success: false,
      error: "Failed to initialize payment. Please try again.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// verifyAndConfirmDeposit — Webhook fallback
//
// Called from the /success page after redirect. Checks Stripe for paid
// PaymentIntents linked to the lead and updates DB if the webhook missed it.
// Also triggers customer + installer emails if they haven't been sent.
// ═══════════════════════════════════════════════════════════════════════════

export async function verifyAndConfirmDeposit(
  leadId: string
): Promise<{ success: boolean; alreadyPaid?: boolean; error?: string }> {
  if (!leadId) return { success: false, error: "No lead ID" };

  // Auth guard: only the installer who owns this lead can trigger verification
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  console.log("[VerifyDeposit] Checking lead:", leadId);

  // 1. Check if already marked as paid
  const { data: lead } = await supabase
    .from("leads")
    .select("deposit_paid, customer_name, customer_email, address, quote_data, estimated_price, installer_id, scheduled_at, deposit_amount, customer_id")
    .eq("id", leadId)
    .single();

  if (!lead) return { success: false, error: "Lead not found" };
  if (lead.deposit_paid) {
    console.log("[VerifyDeposit] Already paid, skipping");
    return { success: true, alreadyPaid: true };
  }

  // 2. Search Stripe for a succeeded PaymentIntent with this leadId
  try {
    const paymentIntents = await stripe.paymentIntents.search({
      query: `metadata["leadId"]:"${leadId}" status:"succeeded"`,
    });

    const pi = paymentIntents.data[0];
    if (!pi) {
      console.log("[VerifyDeposit] No succeeded PI found for lead:", leadId);
      return { success: false, error: "No payment found" };
    }

    const amountPaid = pi.amount / 100;
    console.log("[VerifyDeposit] Found succeeded PI:", pi.id, "| amount:", amountPaid);

    // 3. Update DB — same as webhook would do
    const fallbackUpdate: Record<string, unknown> = {
      deposit_paid: true,
      deposit_amount: amountPaid,
      payout_status: "deposit_collected",
      status: "open",
      updated_at: new Date().toISOString(),
    };
    if (typeof pi.customer === "string") {
      fallbackUpdate.stripe_customer_id = pi.customer;
    }
    if (typeof pi.payment_method === "string") {
      fallbackUpdate.stripe_payment_method_id = pi.payment_method;
      // Best-effort fetch of card brand + last4 for installer-side display.
      // Failure here is non-fatal — deposit is the priority.
      try {
        const pm = await stripe.paymentMethods.retrieve(pi.payment_method);
        if (pm.type === "card" && pm.card) {
          fallbackUpdate.stripe_payment_method_brand = pm.card.brand;
          fallbackUpdate.stripe_payment_method_last4 = pm.card.last4;
        } else if (pm.type !== "card") {
          // A bank debit can't be charged off-session: don't save it as the card on file.
          delete fallbackUpdate.stripe_payment_method_id;
        }
      } catch (pmErr) {
        console.warn("[VerifyDeposit] PM display meta fetch failed:", pmErr);
      }
    }
    const { error: updateError } = await supabase
      .from("leads")
      .update(fallbackUpdate)
      .eq("id", leadId);

    if (updateError) {
      console.error("[VerifyDeposit] DB update failed:", updateError);
      return { success: false, error: "DB update failed" };
    }

    console.log("[VerifyDeposit] Deposit confirmed for lead:", leadId);

    // Mirror saved card onto the persistent customer record (non-blocking)
    // so it's reusable on this person's other quotes. See migration 134.
    const dbCustomerId = lead.customer_id as string | null;
    if (dbCustomerId && (fallbackUpdate.stripe_customer_id || fallbackUpdate.stripe_payment_method_id)) {
      const customerStripeUpdate: Record<string, unknown> = {};
      if (fallbackUpdate.stripe_customer_id) customerStripeUpdate.stripe_customer_id = fallbackUpdate.stripe_customer_id;
      if (fallbackUpdate.stripe_payment_method_id) customerStripeUpdate.stripe_payment_method_id = fallbackUpdate.stripe_payment_method_id;
      if (fallbackUpdate.stripe_payment_method_brand) customerStripeUpdate.stripe_payment_method_brand = fallbackUpdate.stripe_payment_method_brand;
      if (fallbackUpdate.stripe_payment_method_last4) customerStripeUpdate.stripe_payment_method_last4 = fallbackUpdate.stripe_payment_method_last4;
      const { error: custErr } = await supabase
        .from("customers")
        .update(customerStripeUpdate)
        .eq("id", dbCustomerId);
      if (custErr) console.warn("[VerifyDeposit] save customer Stripe ids failed:", custErr);
    }

    // Backfill the customer's email onto their persistent customer record
    // if it's still missing there — see backfillCustomerEmailIfMissing.
    if (dbCustomerId && lead.installer_id && lead.customer_email) {
      await backfillCustomerEmailIfMissing({
        dbCustomerId,
        installerId: lead.installer_id,
        email: lead.customer_email,
      }).catch((err) => console.warn("[VerifyDeposit] Customer email backfill failed:", err));
    }

    // Realtor referral credit (idempotent RPC; no-op if not a realtor lead
    // or already credited by the webhook).
    try {
      await supabase.rpc("credit_realtor_referral", { p_lead_id: leadId });
    } catch (creditErr) {
      console.warn("[VerifyDeposit] Realtor credit RPC failed (non-fatal):", creditErr);
    }

    // Referral partner commission (idempotent; no-op without a partner or if
    // the webhook already settled it). Never throws.
    await settleReferralCommission({
      leadId,
      collectedCents: Number(pi.metadata?.partner_cut_cents) || 0,
      paymentIntentId: pi.id,
    });

    // NOTE: Emails are sent by the webhook (payment_intent.succeeded).
    // This fallback only updates the DB if webhook missed it.
    // Do NOT send emails here to avoid duplicates.

    return { success: true };
  } catch (stripeErr) {
    console.error("[VerifyDeposit] Stripe search error:", stripeErr);
    return { success: false, error: "Stripe verification failed" };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// POST-DEPOSIT ADD-ONS (see migration 139)
//
// After a deposit is paid the installer can still raise the quote — a
// last-second plywood top or wheels. Each raise becomes a lead_addons row
// that carries its OWN deposit and platform fee, computed on the add-on
// amount alone with the same rates as the original deposit:
//
//   $1,050 order (direct lead, 15% deposit, 3% fee)
//     deposit $157.50 → platform $31.50, installer $126
//   + $150 top
//     add-on deposit $22.50 → platform $4.50, installer $18
//   Deposits total $180, balance $1,020, installer nets $144 of deposits.
//
// The add-on amount goes into estimated_price (and its tax into
// sales_tax_amount) immediately, so the balance is right whether or not the
// add-on deposit gets paid. If the customer pays the balance first, the
// add-on's platform fee is taken from that balance charge instead
// (pendingAddonFeeForBalance); if the job is marked paid off-platform, the
// fee is invoiced to the installer (invoicePendingAddonFees).
// ═══════════════════════════════════════════════════════════════════════════

export interface AddItemsAfterDepositInput {
  leadId: string;
  quote_data: QuoteUnit[];
}

export interface AddItemsAfterDepositResult {
  success: boolean;
  error?: string;
  /** Saved without a price change (e.g. a like-for-like swap). */
  unchanged?: boolean;
  addon?: {
    id: string;
    amount: number;
    depositAmount: number;
    salesTax: number;
    description: string;
  };
}

export async function addItemsAfterDeposit(
  input: AddItemsAfterDepositInput
): Promise<AddItemsAfterDepositResult> {
  const { leadId, quote_data } = input;
  if (!leadId) return { success: false, error: "Lead ID is required." };
  if (!Array.isArray(quote_data) || quote_data.length === 0) {
    return { success: false, error: "Quote must have at least one item." };
  }

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase
    .from("leads")
    .select(
      `installer_id, quote_data, delivery_fee, status, payout_status, source, fee_status, billing_state, delivery_address_zip, address_zip, ${BALANCE_COLUMNS}`
    )
    .eq("id", leadId)
    .single();

  if (!lead) return { success: false, error: "Quote not found." };
  if (!lead.deposit_paid) {
    return { success: false, error: "No deposit on this quote yet — edit it normally." };
  }
  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, error: "This job is already paid in full." };
  }

  const beforeUnits = (Array.isArray(lead.quote_data) ? lead.quote_data : []) as QuoteUnit[];
  // Delivery fee is locked once a deposit is paid: the build page
  // re-derives it from the installer's current distance tiers on load, and
  // a tier change must not silently turn into an add-on (or a price drop).
  const deliveryFee = Number(lead.delivery_fee) || 0;
  // Price both sides with the same formula so only the real change counts —
  // comparing against the stored estimated_price would turn any historic
  // rounding difference into a phantom add-on.
  const before = quoteTotals(beforeUnits, lead.delivery_fee);
  const after = quoteTotals(quote_data, deliveryFee);
  const addonAmount = roundMoney(after.total - before.total);

  if (addonAmount < 0) {
    return {
      success: false,
      error: localizeMoneyText(`Once a deposit is paid the quote total can't go below what was booked ($${before.total.toLocaleString()}). This change comes to $${after.total.toLocaleString()}.`, await currencyForInstaller(lead.installer_id)),
    };
  }

  const now = new Date().toISOString();

  if (addonAmount === 0) {
    const { data: saved, error } = await supabase
      .from("leads")
      .update({ quote_data, delivery_fee: deliveryFee, updated_at: now })
      .eq("id", leadId)
      .eq("estimated_price", lead.estimated_price)
      .select("id")
      .maybeSingle();
    if (error || !saved) return { success: false, error: "Quote changed — refresh and try again." };
    return { success: true, unchanged: true };
  }

  // ── Sales tax on the taxable part of the add-on ─────────────────────
  // Same state the original quote was taxed in (billing state from /pay,
  // else the delivery ZIP).
  const taxableDelta = roundMoney(Math.max(0, after.taxable - before.taxable));
  let addonTax = 0;
  if (taxableDelta > 0) {
    const zip = (lead.delivery_address_zip || lead.address_zip || "") as string;
    if (lead.billing_state) {
      addonTax = (await getSalesTax(taxableDelta, lead.billing_state, lead.installer_id)).taxAmount;
    } else if (zip) {
      addonTax = (await getEstimatedSalesTax(taxableDelta, zip, lead.installer_id)).taxAmount;
    }
  }

  // ── Add-on deposit + platform fee ───────────────────────────────────
  // The add-on deposit uses the rate this job was booked at — the
  // installer's custom percentage or the effective rate of a flat deposit.
  // Earlier add-ons are backed out so they can't skew it: their amounts are
  // already in estimated_price, and paid add-on deposits in deposit_amount.
  const priorAddons = await listAddons(leadId);
  const originalTotal =
    (Number(lead.estimated_price) || 0) - priorAddons.reduce((s, a) => s + a.amount, 0);
  const originalDeposit =
    (Number(lead.deposit_amount) || 0) -
    priorAddons.filter((a) => a.status === "paid").reduce((s, a) => s + a.deposit_amount, 0);
  const jobDepositRate = originalTotal > 0 && originalDeposit > 0 ? originalDeposit / originalTotal : null;

  const depositAmount = await getAddonDepositAmount(addonAmount, lead.installer_id, jobDepositRate);
  const depositCents = Math.round(depositAmount * 100);
  let platformFeeCents = 0;
  if (lead.fee_status !== "waived") {
    // A job whose fee was waived (first 3 free jobs) stays fee-free for its
    // add-ons too; otherwise the add-on pays the job's normal rate.
    const split = await resolveDepositFeeSplit({
      installerId: lead.installer_id,
      totalPriceCents: Math.round(addonAmount * 100),
      depositAmountCents: depositCents,
      source: (lead.source as LeadSource | null) || "platform",
    });
    platformFeeCents = split.feeWaived ? 0 : Math.min(split.platformFeeCents, depositCents);
  }

  const description = describeAddon(beforeUnits, quote_data);

  const { data: addonRow, error: insertErr } = await supabase
    .from("lead_addons")
    .insert({
      lead_id: leadId,
      installer_id: lead.installer_id,
      description,
      amount: addonAmount,
      deposit_amount: depositAmount,
      platform_fee: platformFeeCents / 100,
      sales_tax_amount: addonTax,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertErr || !addonRow) {
    console.error("[AddOn] Insert failed:", insertErr);
    return { success: false, error: "Failed to save the add-on." };
  }

  const newEstimated = roundMoney((Number(lead.estimated_price) || 0) + addonAmount);
  const newTax = roundMoney((Number(lead.sales_tax_amount) || 0) + addonTax);

  // Optimistic lock on estimated_price: two saves racing from two tabs must
  // not both add their delta on top of the same starting total.
  const { data: updated, error: updateErr } = await supabase
    .from("leads")
    .update({
      quote_data,
      delivery_fee: deliveryFee,
      estimated_price: newEstimated,
      sales_tax_amount: newTax,
      balance_due: computeBalanceDue({ ...lead, estimated_price: newEstimated, sales_tax_amount: newTax }),
      updated_at: now,
    })
    .eq("id", leadId)
    .eq("estimated_price", lead.estimated_price)
    .select("id")
    .maybeSingle();

  if (updateErr || !updated) {
    await supabase.from("lead_addons").delete().eq("id", addonRow.id);
    console.error("[AddOn] Lead update failed:", updateErr);
    return { success: false, error: "Quote changed — refresh and try again." };
  }

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "quote_addon_after_deposit", {
    leadId,
    addonAmount,
    depositAmount,
    platformFee: platformFeeCents / 100,
  });

  console.log(
    `[AddOn] Lead ${leadId}: +$${addonAmount} (${description}) | add-on deposit $${depositAmount} → platform $${platformFeeCents / 100} | tax +$${addonTax}`
  );

  return {
    success: true,
    addon: { id: addonRow.id, amount: addonAmount, depositAmount, salesTax: addonTax, description },
  };
}

// ── getLeadAddons — AUTH (installer-owned) ───────────────────────────────
// Add-ons and tip for the job ticket. Read separately from the ticket's main
// lead query so a database without migration 139 still loads the ticket.
export async function getLeadAddons(
  leadId: string
): Promise<{ success: boolean; addons?: LeadAddon[]; tipAmount?: number; error?: string }> {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };
  const { data: tipRow } = await supabase.from("leads").select("tip_amount").eq("id", leadId).maybeSingle();
  return {
    success: true,
    addons: await listAddons(leadId),
    tipAmount: Number(tipRow?.tip_amount) || 0,
  };
}

// ── Shared: what an add-on deposit charge consists of right now ──────────
async function loadAddonDepositCharge(leadId: string) {
  const { data: lead } = await supabase
    .from("leads")
    .select(
      "installer_id, customer_id, customer_email, customer_name, status, payout_status, stripe_customer_id, stripe_payment_method_id, stripe_customer_account_id"
    )
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { error: "Order not found." as const };
  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { error: "This order has already been paid." as const, alreadyPaid: true };
  }
  const pending = await listPendingAddons(leadId);
  if (pending.length === 0) {
    return { error: "No add-on deposit is due." as const, alreadyPaid: true };
  }
  const depositCents = pending.reduce((s, a) => s + Math.round(a.deposit_amount * 100), 0);
  if (depositCents <= 0) {
    // A few-cent add-on whose deposit rounds to $0 — nothing to charge
    // separately; it's simply part of the balance.
    return { error: "No add-on deposit is due." as const, alreadyPaid: true };
  }
  const feeCents = Math.min(pendingAddonFeeCents(pending), depositCents);
  return {
    lead,
    pending,
    depositCents,
    feeCents,
    addonIds: pending.map((a) => a.id),
  };
}

// ── getAddonDepositSummary — PUBLIC (no auth) ────────────────────────────
// For /payment/addon/[leadId]: what's being paid for before redirecting.
export async function getAddonDepositSummary(leadId: string): Promise<{
  success: boolean;
  alreadyPaid?: boolean;
  items?: Array<{ description: string; amount: number; deposit: number }>;
  depositTotal?: number;
  error?: string;
}> {
  if (!leadId) return { success: false, error: "Missing lead ID." };
  const charge = await loadAddonDepositCharge(leadId);
  if ("error" in charge) return { success: false, alreadyPaid: charge.alreadyPaid, error: charge.error };
  return {
    success: true,
    items: charge.pending.map((a) => ({
      description: a.description || "Add-on",
      amount: a.amount,
      deposit: a.deposit_amount,
    })),
    depositTotal: charge.depositCents / 100,
  };
}

// ── createAddonDepositCheckout — PUBLIC (no auth) ────────────────────────
// Stripe Checkout for every pending add-on deposit on a lead. Used by the
// permanent /payment/addon/[leadId] link, so it builds a fresh session on
// each visit (same pattern as createBalanceCheckout).
export async function createAddonDepositCheckout(leadId: string): Promise<BalanceCheckoutResult> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const charge = await loadAddonDepositCharge(leadId);
  if ("error" in charge) return { success: false, alreadyPaid: charge.alreadyPaid, error: charge.error };
  const { lead, pending, feeCents, addonIds } = charge;

  const profile = await getInstallerProfile(lead.installer_id);
  const installerStripeId = profile?.stripe_account_id ?? null;

  // Same routing as createDepositCheckoutSession: direct charge on the
  // installer's account with the platform fee as application_fee_amount;
  // installers with no Stripe account are charged on the platform.
  if (installerStripeId) {
    const ready = await assertDirectChargeReady(stripe, installerStripeId);
    if (!ready.ready) return { success: false, error: ready.reason };
  }

  try {
    const baseUrl = siteConfig.baseUrl;
    const session = await createLeadCheckoutSession(
      {
        mode: "payment",
        line_items: pending.map((a) => ({
          price_data: {
            currency: chargeCurrency(profile),
            product_data: {
              name: `Add-on Deposit — ${a.description || "Add-on"}`,
              description: `${currencySymbol(chargeCurrency(profile))}${a.amount.toLocaleString()} add-on · Job #${leadId.slice(0, 8)}`,
            },
            unit_amount: Math.round(a.deposit_amount * 100),
          },
          quantity: 1,
        })),
        payment_intent_data: {
          ...(installerStripeId && feeCents > 0 && { application_fee_amount: feeCents }),
        },
        customer_email: lead.customer_email || undefined,
        success_url: `${baseUrl}/payment/success?job=${leadId}&kind=addon`,
        cancel_url: `${baseUrl}/payment/addon/${leadId}`,
        metadata: {
          lead_id: leadId,
          type: "addon_deposit",
          addon_ids: addonIds.join(","),
          installer_id: lead.installer_id,
          platform_fee_cents: String(feeCents),
          ...(installerStripeId && { installer_stripe_id: installerStripeId }),
        },
      },
      installerStripeId
    );

    if (!session.url) return { success: false, error: "Failed to create checkout session." };
    return { success: true, url: session.url };
  } catch (err) {
    console.error("[AddOnCheckout] Stripe error:", err);
    return { success: false, error: "Payment system error. Please try again." };
  }
}

// ── chargeAddonDepositOffSession — AUTH (installer-owned) ────────────────
// Charges the card on file for the pending add-on deposit(s). Same card
// resolution / 3DS fallback as chargeDepositOffSession.
export async function chargeAddonDepositOffSession(leadId: string): Promise<OffSessionChargeResult> {
  if (!leadId) return { success: false, error: "Missing lead ID." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const charge = await loadAddonDepositCharge(leadId);
  if ("error" in charge) return { success: false, alreadyPaid: charge.alreadyPaid, error: charge.error };
  const { lead, depositCents, feeCents, addonIds } = charge;

  const baseUrl = siteConfig.baseUrl;
  const fallbackUrl = `${baseUrl}/payment/addon/${leadId}`;

  const savedCard = await findSavedCard(lead);
  if (!savedCard) {
    return { success: false, fallbackUrl, error: "No card on file for this customer. Send the add-on deposit link." };
  }

  const profile = await getInstallerProfile(lead.installer_id);
  const installerStripeId = profile?.stripe_account_id;
  if (!installerStripeId) return { success: false, error: "Installer payment account not configured." };

  const ready = await assertDirectChargeReady(stripe, installerStripeId);
  if (!ready.ready) return { success: false, error: ready.reason };

  const scopedCard = await resolveCardForAccount(stripe, installerStripeId, savedCard, {
    email: lead.customer_email,
    name: lead.customer_name,
  });
  if (!scopedCard) {
    return { success: false, fallbackUrl, error: "Saved card can't be charged on your account. Send the add-on deposit link." };
  }

  try {
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: depositCents,
        currency: chargeCurrency(profile),
        customer: scopedCard.customerId,
        payment_method: scopedCard.paymentMethodId,
        off_session: true,
        confirm: true,
        ...(feeCents > 0 && { application_fee_amount: feeCents }),
        receipt_email: lead.customer_email || undefined,
        metadata: {
          lead_id: leadId,
          type: "addon_deposit",
          addon_ids: addonIds.join(","),
          installer_id: lead.installer_id,
          installer_stripe_id: installerStripeId,
          platform_fee_cents: String(feeCents),
        },
      },
      onAccount(installerStripeId, { idempotencyKey: `addon-deposit-${[...addonIds].sort().join("_")}` })
    );

    if (paymentIntent.status === "succeeded") {
      // Webhook records the add-on deposit. Don't double-write here.
      return { success: true, paymentIntentId: paymentIntent.id };
    }
    return {
      success: false,
      paymentIntentId: paymentIntent.id,
      error: `Payment did not complete (status: ${paymentIntent.status}).`,
    };
  } catch (err) {
    if (err instanceof Stripe.errors.StripeCardError) {
      if (err.code === "authentication_required") {
        return {
          success: false,
          requiresAuthentication: true,
          fallbackUrl,
          error: "Customer authentication required. Send them the add-on deposit link.",
        };
      }
      return { success: false, error: err.message || "Card was declined." };
    }
    console.error("[AddOnOffSession] Stripe error:", err);
    return { success: false, error: "Payment system error. Please try again." };
  }
}

// ── sendAddonDepositLink — AUTH (installer-owned) ────────────────────────
// Emails the customer the permanent /payment/addon/[leadId] link.
export async function sendAddonDepositLink(leadId: string): Promise<InvoiceResult> {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const charge = await loadAddonDepositCharge(leadId);
  if ("error" in charge) return { success: false, error: charge.error };
  const { lead, pending, depositCents } = charge;
  if (!lead.customer_email) return { success: false, error: "No customer email on file." };

  const { data: installerProfile } = await supabase
    .from("profiles")
    .select("business_name, first_name, last_name")
    .eq("id", auth.userId)
    .single();
  const businessName =
    installerProfile?.business_name ||
    [installerProfile?.first_name, installerProfile?.last_name].filter(Boolean).join(" ") ||
    "Your Installer";

  const paymentUrl = `${siteConfig.baseUrl}/payment/addon/${leadId}`;
  const amount = depositCents / 100;
  const addedTotal = pending.reduce((s, a) => s + a.amount, 0);

  try {
    const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
    const safeName = escapeHtml(lead.customer_name || "there");
    const safeBiz = escapeHtml(businessName);
    const itemsHtml = pending
      .map(
        (a) =>
          `<li style="margin:0 0 6px;">${escapeHtml(a.description || "Add-on")} — $${a.amount.toLocaleString()}</li>`
      )
      .join("");

    const html = emailShell(
      "Add-On Deposit",
      `
      <p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">Hi ${safeName},</p>
      <p style="margin:0 0 16px;color:#94a3b8;font-size:15px;line-height:1.7;">
        <strong style="color:#facc15;">${safeBiz}</strong> added the following to your order
        ($${addedTotal.toLocaleString()} total):
      </p>
      <ul style="margin:0 0 24px;padding-left:20px;color:#e2e8f0;font-size:14px;">${itemsHtml}</ul>
      <div style="background:#1e293b;border-radius:16px;padding:24px;text-align:center;margin-bottom:24px;border:1px solid #334155;">
        <p style="color:#94a3b8;font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">
          Deposit Due Now
        </p>
        <p style="color:#facc15;font-size:36px;font-weight:900;margin:0;">
          $${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
        <p style="color:#94a3b8;font-size:12px;margin:8px 0 0;">The rest is added to your remaining balance.</p>
      </div>
      <div style="text-align:center;margin-bottom:24px;">
        <a href="${paymentUrl}" style="display:inline-block;background:#facc15;color:#0f172a;text-align:center;padding:14px 48px;border-radius:12px;font-weight:900;text-decoration:none;font-size:14px;text-transform:uppercase;letter-spacing:0.5px;">
          Pay Deposit &rarr;
        </a>
      </div>
      <p style="color:#57534e;font-size:11px;text-align:center;">Payments processed securely via Stripe.</p>
      `
    );

    const result = await sendTransactionalEmail({
      to: lead.customer_email,
      toName: lead.customer_name || undefined,
      subject: `Add-on deposit — $${amount.toFixed(2)} from ${businessName}`,
      html,
      senderName: businessName,
      // Money renders as CA$ for Canadian installers' jobs.
      currency: await currencyForLead(leadId),
    });
    if (!result.success) return { success: false, error: "Failed to send email." };
    return { success: true };
  } catch (err) {
    console.error("[AddOnLink] Email error:", err);
    return { success: false, error: "Failed to send email." };
  }
}

// ── invoicePendingAddonFees — AUTH (installer-owned) ─────────────────────
// A job marked paid off-platform (cash / Venmo / check) never ran a Stripe
// charge for its unpaid add-on deposits, so their platform fee was never
// taken. Invoice it to the installer's billing customer — the same
// mechanism markLeadAsPaid uses for a never-deposited cash job. Only acts on
// a job that is already paid, so calling it early is a no-op.
export async function invoicePendingAddonFees(leadId: string): Promise<{ success: boolean; error?: string }> {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase.from("leads").select("status").eq("id", leadId).maybeSingle();
  if (lead?.status !== "paid") return { success: true };

  const pending = await listPendingAddons(leadId);
  if (pending.length === 0) return { success: true };
  const addonIds = pending.map((a) => a.id);
  const feeCents = pendingAddonFeeCents(pending);

  if (feeCents > 0) {
    try {
      const profile = await getInstallerProfile(auth.userId);
      if (!profile?.stripe_subscription_id) {
        console.warn(`[AddOnFee] No billing subscription for installer ${auth.userId}; add-on fee $${feeCents / 100} on lead ${leadId} not invoiced`);
        return { success: true };
      }
      const subscription = await stripe.subscriptions.retrieve(profile.stripe_subscription_id);
      if (subscription.currency !== chargeCurrency(profile)) {
        // Same guard as markLeadAsPaid: never invoice a CAD fee onto a USD
        // billing customer (Stripe rejects it, and the amount would be wrong).
        console.warn(
          `[AddOnFee] Billing currency ${subscription.currency} ≠ job currency ${chargeCurrency(profile)} for installer ${auth.userId}; add-on fee ${feeCents} on lead ${leadId} needs manual invoicing`
        );
        return { success: true };
      }
      const customerId =
        typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
      const idemKey = `addon-fee-invoice-${[...addonIds].sort().join("_")}`;

      // Create the invoice first and attach the item to it explicitly —
      // newer API versions don't sweep pending invoice items into a new
      // invoice by default.
      const invoice = await stripe.invoices.create(
        {
          customer: customerId,
          collection_method: "charge_automatically",
          auto_advance: false,
          metadata: { type: "addon_fee_invoice", lead_id: leadId, installer_id: auth.userId },
        },
        { idempotencyKey: idemKey }
      );
      await stripe.invoiceItems.create(
        {
          customer: customerId,
          invoice: invoice.id!,
          amount: feeCents,
          currency: subscription.currency,
          description: `Platform fee on add-ons — Job #${leadId.slice(0, 8)} (paid via cash/check/Venmo)`,
        },
        { idempotencyKey: `${idemKey}-item` }
      );
      const finalized = await stripe.invoices.finalizeInvoice(invoice.id!);
      try {
        await stripe.invoices.pay(finalized.id!);
      } catch (payErr) {
        // Invoice stays open — Stripe's normal retry / dunning takes over.
        console.error("[AddOnFee] Invoice payment failed for lead:", leadId, payErr);
      }
    } catch (err) {
      console.error("[AddOnFee] Invoicing error for lead:", leadId, err);
      return { success: false, error: "Failed to invoice add-on fee." };
    }
  }

  await settlePendingAddons({ leadId, addonIds, status: "invoiced" });
  return { success: true };
}
