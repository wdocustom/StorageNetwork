import { NextRequest, NextResponse, after } from "next/server";
import { settleReferralCommission } from "@/lib/server/referral-partners";
import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { summarizeDispute } from "@/lib/stripe/disputes";
import { isCardPaymentMethod } from "@/lib/stripe/direct-charges";
import { checkTransferEligibility } from "@/lib/stripe/cross-border";
import { normalizeCurrency } from "@/lib/geo/currency";

export const dynamic = "force-dynamic";
import { sendBookingConfirmation, sendNewBookingAlert, sendProWelcomeEmail, sendProRenewalReceipt, sendSubscriptionPaymentFailed, quoteDataToBookingUnits, sendDisputeAlert, sendDisputeResolvedAlert, sendBankDebitAlert } from "@/lib/email";
import {
  activateProSubscription,
  deactivateProSubscription,
} from "@/app/actions/pro-subscription";
import { getServiceClient } from "@/lib/supabase-server";
import { FULFILLED_PLAN_TYPES } from "@/lib/plan-checkout-types";
import { META_PURCHASE_TYPES, sendPlanPurchase } from "@/lib/server/meta-capi-plans";
import { requestQuoteUrl, scheduleInstallUrl, trackInstallUrl } from "@/lib/server/request-link";
import { Redis } from "@upstash/redis";
import { roundMoney } from "@/utils/mathHelpers";
import { PAYABLE_STATUSES } from "@/lib/lead-money";
import { currencyForLead } from "@/lib/server/currency-lookup";

// ═══════════════════════════════════════════════════════════════════════════
// Stripe Webhook — Automation Brain
// Listens for checkout.session.completed to:
//   1. Mark lead as deposit paid
//   2. Capture customer address from Stripe
//   3. Send customer receipt email
//   4. Send new job alert to installer
//
// ARCHITECTURE: DB-first, email-second. Each step is isolated.
// If email crashes, the DB update is ALREADY committed.
//
// PERFORMANCE: Uses singleton Supabase client (connection reuse).
// Non-critical work (emails, bounties) is fire-and-forget so the 200
// response reaches Stripe well within the 20-second timeout window.
// ═══════════════════════════════════════════════════════════════════════════

/** Reuse singleton — avoids creating a new HTTP client on every DB call */
function getDb() {
  return getServiceClient();
}

// ── Fire-and-forget helper ───────────────────────────────────────────────
// Runs async work without blocking the webhook response. Next's after()
// keeps the request alive (waitUntil on the host platform) until emails
// finish sending, even after the HTTP response is returned to Stripe.
function fireAndForget(label: string, fn: () => Promise<void>) {
  console.log(`[Webhook] waitUntil: starting ${label}`);
  const promise = fn()
    .then(() => console.log(`[Webhook] waitUntil: ${label} completed successfully`))
    .catch((err) => console.error(`[Webhook] waitUntil: ${label} failed:`, err));
  after(promise);
}

// ── Canadian bank debit (PAD): keep the installer informed ────────────────
// Lead payments made through Checkout. Anything else (plans, gifts) is a
// card-only platform sale and never has a delayed payment.
const LEAD_PAYMENT_TYPES = new Set(["booking", "deposit", "final_payment", "addon_deposit", "cleanout_upsell"]);

/**
 * Tell the installer a customer's bank debit is on its way, or bounced.
 * A cleared debit needs no message of its own: it triggers the normal
 * "deposit paid" / "payment received" emails. Never throws.
 */
async function notifyInstallerOfBankDebit(leadId: string, kind: "pending" | "failed", amount: number) {
  const { data: lead } = await getDb()
    .from("leads")
    .select("installer_id, customer_name")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead?.installer_id) return;
  const { data: installer } = await getDb()
    .from("profiles")
    .select("email, currency")
    .eq("id", lead.installer_id)
    .maybeSingle();
  if (!installer?.email) return;
  await sendBankDebitAlert({
    to: installer.email as string,
    kind,
    amount,
    customerName: (lead.customer_name as string | null) || "Your customer",
    leadId,
    currency: installer.currency as string | null,
  });
}

// ── Final payment extras: tip + add-on settlement ─────────────────────────
// Runs after a final_payment has flipped the lead to "paid" (only on the
// first successful processing, so never twice). Never throws — the payment
// is already recorded, and failing here must not make Stripe retry it.
//   • tip_cents  → leads.tip_amount (customer tip on the balance link)
//   • addon_ids  → those post-deposit add-ons had their platform fee taken
//                  from this balance charge; mark them settled.
// tip_amount is written separately from the critical "paid" update so a
// missing column (migration 139 not yet applied) can't block marking paid.
async function recordFinalPaymentExtras(leadId: string, metadata: Stripe.Metadata): Promise<void> {
  try {
    const tipCents = parseInt(metadata.tip_cents || "0", 10);
    if (tipCents > 0) {
      const { error } = await getDb()
        .from("leads")
        .update({ tip_amount: tipCents / 100 })
        .eq("id", leadId);
      if (error) console.error("[Webhook] Tip record failed:", leadId, error.message);
    }
    const { settlePendingAddons, parseAddonIds } = await import("@/lib/server/lead-addons");
    await settlePendingAddons({
      leadId,
      addonIds: parseAddonIds(metadata.addon_ids),
      status: "collected_with_balance",
    });
  } catch (err) {
    console.error("[Webhook] Final payment extras failed (non-fatal):", leadId, err);
  }
}

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig())
  : null;

const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
// ── Connect endpoint secret ───────────────────────────────────────────────
// Customer charges are DIRECT charges created on the installer's connected
// account (see @/lib/stripe/direct-charges). Stripe delivers events for those
// to the CONNECT webhook endpoint, signed with its own secret and carrying
// `event.account`. This route serves both endpoints: register the same URL in
// the Stripe dashboard as the account endpoint AND the Connect endpoint, then
// set both secrets. Without STRIPE_CONNECT_WEBHOOK_SECRET, every deposit and
// balance payment silently stops being recorded.
const CONNECT_WEBHOOK_SECRET = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;

// ── Idempotency Guard (Redis-backed) ─────────────────────────────────────
// Prevents duplicate processing when Stripe retries webhook delivery.
// Uses Upstash Redis SET NX with 48h TTL so it works across all Vercel
// function instances. Falls back to in-memory Set if Redis is unavailable.
const hasRedis =
  !!process.env.UPSTASH_REDIS_REST_URL &&
  !!process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = hasRedis
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null;

const IDEMPOTENCY_TTL_S = 48 * 60 * 60; // 48 hours
const RECEIPT_DEDUPE_TTL_S = 30 * 24 * 60 * 60; // 30 days

/**
 * Per-invoice receipt dedupe. Stripe fires `customer.subscription.updated`
 * on many things beyond renewals (metadata edits, dunning, card updates),
 * so we key off the invoice ID to ensure each invoice produces at most one
 * receipt email. Atomically claims the slot via SET NX — returns true if
 * this caller won the claim and should send, false if another caller
 * already sent for this invoice.
 */
async function claimReceiptSlot(invoiceId: string | null | undefined): Promise<boolean> {
  if (!invoiceId) return true; // No invoice ID to dedupe on — send anyway
  if (redis) {
    const claimed = await redis.set(`pro_receipt:${invoiceId}`, "1", {
      ex: RECEIPT_DEDUPE_TTL_S,
      nx: true,
    });
    return claimed === "OK";
  }
  if (receiptFallbackSet.has(invoiceId)) return false;
  receiptFallbackSet.add(invoiceId);
  if (receiptFallbackSet.size > 1000) {
    const entries = Array.from(receiptFallbackSet);
    entries.slice(0, entries.length - 1000).forEach((id) => receiptFallbackSet.delete(id));
  }
  return true;
}

/** Returns true if this event was already successfully processed. Marks it as processing if not. */
async function checkAndMarkProcessed(eventId: string): Promise<boolean> {
  if (redis) {
    // Check current value — allow retry if previous attempt failed
    const existing = await redis.get(`webhook:evt:${eventId}`);
    if (existing === "1") return true; // Successfully processed before
    // "failed" or missing — attempt to process (SET with TTL)
    await redis.set(`webhook:evt:${eventId}`, "1", { ex: IDEMPOTENCY_TTL_S });
    return false;
  }
  // Fallback: in-memory (single-instance only, best-effort)
  if (fallbackSet.has(eventId)) return true;
  fallbackSet.add(eventId);
  if (fallbackSet.size > 1000) {
    const entries = Array.from(fallbackSet);
    entries.slice(0, entries.length - 1000).forEach((id) => fallbackSet.delete(id));
  }
  return false;
}

const fallbackSet = new Set<string>();
const receiptFallbackSet = new Set<string>();

// ═══════════════════════════════════════════════════════════════════════════
// Network Referral Bounty — 30% of deposit (min $15) to referring installer
//
// When a deposit is captured on a lead that has a referring_installer_id
// and bounty_status === 'pending', we calculate 30% of the deposit amount
// (with a $15 floor), transfer it to the referrer's Stripe Connect
// account, and mark the bounty as paid.
// ═══════════════════════════════════════════════════════════════════════════

const BOUNTY_RATE = 0.30;        // 30% of deposit
const BOUNTY_FLOOR_CENTS = 1500; // $15.00 minimum

async function processReferralBounty(leadId: string, paymentIntentId: string) {
  try {
    // 1. Atomically claim this bounty: UPDATE only if still 'pending'.
    //    This prevents the TOCTOU race where two different Stripe events
    //    (checkout.session.completed + payment_intent.succeeded) both try
    //    to pay the same bounty. Only the first UPDATE wins.
    const { data: claimed, error: claimErr } = await getDb()
      .from("leads")
      .update({
        bounty_status: "processing",
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId)
      .eq("bounty_status", "pending")
      .select("referring_installer_id, installer_id, address_city, address_state, deposit_amount")
      .maybeSingle();

    if (claimErr || !claimed?.referring_installer_id) {
      return; // No pending bounty, or already claimed by another event
    }

    // Never pay an installer for referring a job to themselves. The referrer
    // is dropped at quote time now, but rows created before that guard can
    // still reach here, and the bounty comes out of the platform's balance —
    // under direct charges that balance only holds the application fee,
    // which is smaller than the bounty on most jobs.
    if (claimed.installer_id && claimed.referring_installer_id === claimed.installer_id) {
      console.warn(
        `[Bounty] Self-referral on lead ${leadId} (installer ${claimed.installer_id}) — no bounty owed`
      );
      await getDb().from("leads").update({ bounty_status: "none" }).eq("id", leadId);
      return;
    }

    // 2. Calculate bounty: 30% of deposit, minimum $15
    const depositCents = Math.round((claimed.deposit_amount || 0) * 100);
    const calculatedBountyCents = Math.round(depositCents * BOUNTY_RATE);
    const bountyAmountCents = Math.max(calculatedBountyCents, BOUNTY_FLOOR_CENTS);

    console.log(`[Bounty] Deposit: $${(depositCents / 100).toFixed(2)} → 30% = $${(calculatedBountyCents / 100).toFixed(2)} → Final: $${(bountyAmountCents / 100).toFixed(2)}`);

    // 3. Fetch the referring installer's Stripe account + email + trial status
    const { data: referrer, error: refErr } = await getDb()
      .from("profiles")
      .select("stripe_account_id, email, business_name, first_name, pro_trial_ends_at, stripe_subscription_id")
      .eq("id", claimed.referring_installer_id)
      .single();

    // Block bounty payout for soft-locked installers (trial expired, no subscription)
    if (referrer?.pro_trial_ends_at && !referrer.stripe_subscription_id) {
      const trialEnd = new Date(referrer.pro_trial_ends_at as string);
      if (new Date() >= trialEnd) {
        console.log(`[Bounty] Referring installer ${claimed.referring_installer_id} is soft-locked — forfeiting bounty`);
        await getDb().from("leads").update({ bounty_status: "forfeited" }).eq("id", leadId);
        return;
      }
    }

    if (refErr || !referrer?.stripe_account_id) {
      console.warn("[Bounty] Referring installer has no Stripe account:", claimed.referring_installer_id);
      // Revert to pending so it can be retried
      await getDb().from("leads").update({ bounty_status: "pending" }).eq("id", leadId);
      return;
    }

    // 4. Execute the Stripe Transfer
    if (!stripe) return;

    // Cross-border guard: the deposit's currency is the covering installer's
    // (CAD for a Canadian job), and a US platform can't transfer to a
    // Canadian Standard account. Either way → park for manual payout rather
    // than send the wrong amount or throw mid-webhook.
    const { data: coveringInstaller } = claimed.installer_id
      ? await getDb().from("profiles").select("currency").eq("id", claimed.installer_id).maybeSingle()
      : { data: null };
    const eligibility = await checkTransferEligibility(
      stripe,
      referrer.stripe_account_id,
      normalizeCurrency(coveringInstaller?.currency as string | null)
    );
    if (!eligibility.ok) {
      console.warn(`[Bounty] Lead ${leadId}: ${eligibility.detail} — parked as manual_payout (${bountyAmountCents} minor units)`);
      await getDb()
        .from("leads")
        .update({
          bounty_status: "manual_payout",
          bounty_amount: bountyAmountCents / 100,
          updated_at: new Date().toISOString(),
        })
        .eq("id", leadId);
      return;
    }

    const transfer = await stripe.transfers.create({
      amount: bountyAmountCents,
      currency: "usd",
      destination: referrer.stripe_account_id,
      transfer_group: paymentIntentId,
      description: `Network Referral Bounty (30% of deposit) — Lead ${leadId.slice(0, 8)}`,
    });

    console.log("[Bounty] Transfer created:", transfer.id, "→", referrer.stripe_account_id, `| $${(bountyAmountCents / 100).toFixed(2)}`);

    // 5. Mark bounty as paid + record actual amount
    await getDb()
      .from("leads")
      .update({
        bounty_status: "paid",
        bounty_amount: bountyAmountCents / 100,
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId);

    console.log("[Bounty] Bounty paid for lead:", leadId, `| $${(bountyAmountCents / 100).toFixed(2)}`);

    // 6. Send bounty-paid email to the referring installer (non-blocking)
    if (referrer.email) {
      try {
        const { sendBountyPaidEmail } = await import("@/lib/email");
        await sendBountyPaidEmail(referrer.email, {
          referrerName: referrer.business_name || referrer.first_name || "Installer",
          customerCity: claimed.address_city || null,
          customerState: claimed.address_state || null,
          amount: bountyAmountCents / 100,
        });
      } catch (emailErr) {
        console.error("[Bounty] Paid email failed (non-fatal):", emailErr);
      }
    }
  } catch (bountyErr) {
    // Non-fatal: don't let bounty failure break the main webhook flow
    // Revert to pending so it can be retried on next webhook
    try {
      await getDb().from("leads").update({ bounty_status: "pending" }).eq("id", leadId).eq("bounty_status", "processing");
    } catch { /* best-effort revert */ }
    console.error("[Bounty] Transfer failed (non-fatal):", bountyErr);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// processRealtorReferralCredit — Realtor Referral Program (migration 119)
//
// When a deposit is captured on a lead that carries `referred_by_realtor_id`,
// call the credit_realtor_referral RPC to atomically add 5 totes to the
// realtor's gift inventory. The RPC is idempotent (UNIQUE(lead_id) on the
// credits ledger), so double-fires from webhook retries or the
// verifyAndConfirmDeposit fallback are safe no-ops.
// ═══════════════════════════════════════════════════════════════════════════

async function processRealtorReferralCredit(leadId: string) {
  try {
    const { data, error } = await getDb().rpc("credit_realtor_referral", {
      p_lead_id: leadId,
    });

    if (error) {
      console.error("[RealtorReferral] RPC failed (non-fatal):", error.message);
      return;
    }

    // RPC returns SETOF; supabase-js exposes that as an array.
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      console.warn("[RealtorReferral] RPC returned no row for lead:", leadId);
      return;
    }

    if (row.skipped_reason) {
      console.log(
        `[RealtorReferral] Skipped lead ${leadId}: ${row.skipped_reason}`
      );
      return;
    }

    if (row.already_credited) {
      console.log(
        `[RealtorReferral] Already credited for lead ${leadId} (realtor ${row.realtor_id?.slice(0, 8)}…, balance ${row.new_balance})`
      );
      return;
    }

    console.log(
      `[RealtorReferral] +${row.totes_credited} totes → realtor ${row.realtor_id?.slice(0, 8)}… (new balance ${row.new_balance}) for lead ${leadId}`
    );
  } catch (err) {
    console.error("[RealtorReferral] Credit failed (non-fatal):", err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// processPromoterCommission — Promoter Program (migration 129)
//
// When a "plans" checkout session carries `metadata.promoter_id` (dropped
// there by /promo/<code> attribution at session-creation time), pay that
// promoter their INDIVIDUALIZED cut — set per-promoter in their
// `promoter_agreements.agreement_config` — via a Stripe Connect transfer
// straight to their connected account.
//
// Idempotency: a UNIQUE(agreement_id, stripe_session_id) index on
// promoter_payouts means the first INSERT wins; webhook retries hit a
// 23505 unique-violation and we treat that as "already handled" and bail.
// This mirrors the affiliate_payouts dedup pattern from migration 106.
// ═══════════════════════════════════════════════════════════════════════════

const PLAN_PURCHASE_TYPES = new Set([
  "chair_plan",
  "chair_bundle",
  "chair_template",
  "diy_plan",
  "diy_plan_gift",
  "public_plan",
  "ladder_jig",
  "mini_plan",
]);

async function processPromoterCommission(session: Stripe.Checkout.Session) {
  const metadata = session.metadata || {};
  const promoterId = metadata.promoter_id;
  if (!promoterId || !stripe) return;

  try {
    const saleAmountCents = session.amount_total ?? 0;
    if (saleAmountCents <= 0) return;

    // 1. Active agreement = the individualized cut for this promoter.
    const { data: agreement, error: agreementErr } = await getDb()
      .from("promoter_agreements")
      .select("id, agreement_config, status")
      .eq("promoter_id", promoterId)
      .eq("status", "active")
      .maybeSingle();

    if (agreementErr || !agreement) {
      console.log(`[Promoter] No active agreement for ${promoterId.slice(0, 8)}… — skipping commission`);
      return;
    }

    const { computePromoterCommissionCents } = await import("@/lib/promoter-cuts");
    const config = agreement.agreement_config as { type: "percentage"; percent: number };
    const commissionCents = computePromoterCommissionCents(config, saleAmountCents);
    if (commissionCents <= 0) return;

    // 2. Claim the payout row first (idempotency gate). A 23505 here means
    //    a previous delivery of this same event already inserted it.
    const { data: payoutRow, error: insertErr } = await getDb()
      .from("promoter_payouts")
      .insert({
        promoter_id: promoterId,
        agreement_id: agreement.id,
        stripe_session_id: session.id,
        plan_id: metadata.plan_id || null,
        sale_amount_cents: saleAmountCents,
        commission_cents: commissionCents,
        status: "pending",
        notes: `${config.percent}% of $${(saleAmountCents / 100).toFixed(2)} = $${(commissionCents / 100).toFixed(2)}`,
      })
      .select("id")
      .single();

    if (insertErr || !payoutRow) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((insertErr as any)?.code === "23505") {
        console.log(`[Promoter] Commission already recorded for session ${session.id} — skipping`);
        return;
      }
      console.error("[Promoter] payout insert failed:", insertErr);
      return;
    }

    // 3. Fetch the promoter's connected Stripe account.
    const { data: promoter, error: profileErr } = await getDb()
      .from("profiles")
      .select("stripe_account_id, stripe_details_submitted, email, business_name, first_name")
      .eq("id", promoterId)
      .single();

    if (profileErr || !promoter?.stripe_account_id || !promoter.stripe_details_submitted) {
      console.warn(`[Promoter] ${promoterId.slice(0, 8)}… has no connected Stripe account — leaving payout pending`);
      await getDb()
        .from("promoter_payouts")
        .update({ status: "failed", failure_reason: "no_connected_stripe_account", updated_at: new Date().toISOString() })
        .eq("id", payoutRow.id);
      return;
    }

    // 4. Cross-border / currency guard (see @/lib/stripe/cross-border).
    const eligibility = await checkTransferEligibility(
      stripe,
      promoter.stripe_account_id,
      session.currency ?? "usd"
    );
    if (!eligibility.ok) {
      console.warn(`[Promoter] ${promoterId.slice(0, 8)}…: ${eligibility.detail} — needs manual payout`);
      await getDb()
        .from("promoter_payouts")
        .update({ status: "failed", failure_reason: eligibility.reason, updated_at: new Date().toISOString() })
        .eq("id", payoutRow.id);
      return;
    }

    // 5. Execute the transfer.
    const transfer = await stripe.transfers.create({
      amount: commissionCents,
      currency: "usd",
      destination: promoter.stripe_account_id,
      transfer_group: session.id,
      description: `Promoter commission (${config.percent}%) — session ${session.id.slice(0, 16)}…`,
    });

    await getDb()
      .from("promoter_payouts")
      .update({
        status: "paid",
        stripe_transfer_id: transfer.id,
        paid_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", payoutRow.id);

    console.log(
      `[Promoter] Paid $${(commissionCents / 100).toFixed(2)} → ${promoterId.slice(0, 8)}… (transfer ${transfer.id}) for session ${session.id}`
    );
  } catch (err) {
    console.error("[Promoter] Commission processing failed (non-fatal):", err);
    // Best-effort: mark the row failed so an admin can see + retry rather
    // than it silently sitting in 'pending' forever.
    try {
      await getDb()
        .from("promoter_payouts")
        .update({ status: "failed", failure_reason: "transfer_error", updated_at: new Date().toISOString() })
        .eq("promoter_id", promoterId)
        .eq("stripe_session_id", session.id)
        .eq("status", "pending");
    } catch { /* best-effort */ }
  }
}

export async function POST(request: NextRequest) {
  if (!stripe) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 500 });
  }

  // ── Parse & verify event ──────────────────────────────────────────────
  let event: Stripe.Event;
  try {
    if (!WEBHOOK_SECRET && !CONNECT_WEBHOOK_SECRET) {
      console.error("[Webhook] CRITICAL: no webhook secret is set. Refusing to process.");
      return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
    }

    const body = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
    }

    // A delivery is signed by exactly one endpoint secret, and the payload
    // doesn't say which. Try the platform secret, then the Connect one — the
    // signature check is what authenticates the request either way, so a
    // failed first attempt is expected traffic, not an error.
    let verified: Stripe.Event | null = null;
    let lastErr: unknown = null;
    for (const secret of [WEBHOOK_SECRET, CONNECT_WEBHOOK_SECRET]) {
      if (!secret) continue;
      try {
        // Async variant: on Cloudflare Workers the Stripe SDK verifies with
        // Web Crypto, which has no synchronous API — constructEvent() throws
        // there, so every delivery would be rejected.
        verified = await stripe.webhooks.constructEventAsync(body, signature, secret);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!verified) throw lastErr ?? new Error("No webhook secret matched the signature");
    event = verified;
  } catch (parseErr) {
    console.error("[Webhook] Signature verification failed:", parseErr);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // ── Idempotency: Reject duplicate events ────────────────────────────
  // Stripe can resend events on timeout. Track processed event IDs in Redis
  // to prevent duplicate DB writes and bounty transfers across all instances.
  const alreadyProcessed = await checkAndMarkProcessed(event.id);
  if (alreadyProcessed) {
    console.log("[Webhook] Duplicate event ignored:", event.id);
    return NextResponse.json({ received: true });
  }

  // Set on Connect deliveries — the connected account the object lives on.
  // Every Stripe read for that object must be scoped to it or Stripe 404s.
  const eventAccount = event.account || null;
  const eventAccountOpts = eventAccount ? { stripeAccount: eventAccount } : undefined;

  console.log(
    "[Webhook] Event received:",
    event.type,
    "| ID:",
    event.id,
    eventAccount ? `| Account: ${eventAccount}` : "| Account: platform"
  );

  // ── Handle checkout.session.completed ─────────────────────────────────
  // ── Bank debit that bounced (Checkout) ───────────────────────────────────
  // The customer authorized a Canadian pre-authorized debit days ago and the
  // bank has now refused it. Nothing was ever marked paid, so there is
  // nothing to undo — the installer just needs to know to collect again.
  if (event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const failedLeadId =
      session.client_reference_id || session.metadata?.leadId || session.metadata?.lead_id;
    if (failedLeadId && LEAD_PAYMENT_TYPES.has(session.metadata?.type || "booking")) {
      fireAndForget("bank debit failed alert", () =>
        notifyInstallerOfBankDebit(failedLeadId, "failed", (session.amount_total || 0) / 100)
      );
    }
    return NextResponse.json({ received: true });
  }

  // checkout.session.async_payment_succeeded is the delayed "it cleared" for
  // a bank debit; it carries the same Session and runs the same fulfilment as
  // an instantly-paid card.
  const isAsyncSuccess = event.type === "checkout.session.async_payment_succeeded";
  if (event.type === "checkout.session.completed" || isAsyncSuccess) {
    const session = event.data.object as Stripe.Checkout.Session;
    const metadata = session.metadata || {};
    const leadId = session.client_reference_id || metadata.leadId || metadata.lead_id;
    const installerId = metadata.installerId || metadata.installer_id;

    // Delayed payments only exist on lead payments (installer direct charges).
    if (isAsyncSuccess && !(leadId && LEAD_PAYMENT_TYPES.has(metadata.type || "booking"))) {
      return NextResponse.json({ received: true });
    }

    console.log("[Webhook] Session:", session.id, "| Lead:", leadId, "| Installer:", installerId);

    // ═════════════════════════════════════════════════════════════════════
    // REALTOR TOTE-RENTAL GIFT — Closing-gift purchase (Phase A2).
    // Handled here BEFORE the leadId-required guard below, because gift
    // sessions don't carry a leadId (they're keyed on gift_id in metadata).
    // ═════════════════════════════════════════════════════════════════════
    // Tote rental business subscription checkout (no lead): record the
    // subscription now so the dashboard can go live without waiting on the
    // customer.subscription.* event.
    // Installer Guides purchases (jig plans, chair plans/template): unlock them
    // here as well as on the success redirect, so a lost redirect can't leave
    // a paid installer locked out. No return: a promoter-attributed chair sale
    // still needs its commission below.
    if (!eventAccount && (metadata.type === "jig_plan" || metadata.type?.startsWith("chair_"))) {
      try {
        const { recordInstallerDigitalPurchase } = await import("@/lib/server/installer-digital-purchases");
        await recordInstallerDigitalPurchase(session);
      } catch (err) {
        console.error("[Webhook] installer guides purchase failed:", err);
      }
      if (metadata.type === "jig_plan") return NextResponse.json({ received: true });
    }

    // A storefront booking paid on a tote rental business's own Stripe account
    // (a Connect event: event.account is that business's account).
    if (metadata.type === "tote_booking") {
      if (eventAccount && session.id) {
        try {
          const { finalizeToteBookingPayment } = await import("@/lib/server/tote-booking-payments");
          await finalizeToteBookingPayment(session.id, eventAccount);
        } catch (err) {
          console.error("[Webhook] tote booking payment failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    // Extra weeks (or a farther address) a customer asked for, paid from their rental page.
    if (metadata.type === "tote_change") {
      if (eventAccount && session.id) {
        try {
          const { finalizeChangePayment } = await import("@/lib/server/tote-changes");
          await finalizeChangePayment(session.id, eventAccount);
        } catch (err) {
          console.error("[Webhook] tote change payment failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    // The Business Blueprint, bought on its own (paid to the platform).
    if (metadata.type === "tote_blueprint") {
      if (!eventAccount && session.id) {
        try {
          const { fulfilBlueprintCheckout } = await import("@/lib/server/tote-blueprints");
          await fulfilBlueprintCheckout(session.id);
        } catch (err) {
          console.error("[Webhook] blueprint purchase failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (metadata.type === "structure_design") {
      if (!eventAccount && session.id) {
        try {
          const { fulfilDesignCheckout } = await import("@/lib/server/design-unlock");
          await fulfilDesignCheckout(session.id);
        } catch (err) {
          console.error("[Webhook] design unlock failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (metadata.type === "designer_subscription") {
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      if (subId && stripe) {
        try {
          const { syncDesignerSubscription } = await import("@/lib/server/designer-billing");
          await syncDesignerSubscription(await stripe.subscriptions.retrieve(subId));
        } catch (err) {
          console.error("[Webhook] designer subscription sync failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (metadata.type === "tote_network_subscription") {
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      if (subId && stripe) {
        try {
          const { syncToteNetworkSubscription } = await import("@/lib/server/tote-networks");
          await syncToteNetworkSubscription(await stripe.subscriptions.retrieve(subId));
        } catch (err) {
          console.error("[Webhook] tote network subscription sync failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (metadata.type === "tote_business_subscription") {
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      if (subId && stripe) {
        try {
          const { syncToteBusinessSubscription } = await import("@/lib/server/tote-business-billing");
          await syncToteBusinessSubscription(await stripe.subscriptions.retrieve(subId));
        } catch (err) {
          console.error("[Webhook] tote business subscription sync failed:", err);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (metadata.type === "tote_rental_gift") {
      try {
        const { finalizeGiftPurchase } = await import("@/app/actions/realtor-gifts");
        const result = await finalizeGiftPurchase({ sessionId: session.id });
        if (!result.ok) {
          console.error("[Webhook] tote_rental_gift finalize failed:", result.error);
        } else {
          console.log(
            "[Webhook] tote_rental_gift finalized:",
            result.giftId,
            result.alreadyFinalized ? "(already done)" : ""
          );
        }
      } catch (err) {
        console.error("[Webhook] tote_rental_gift handler crashed:", err);
      }
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // REALTOR TOTE-PACK PURCHASE — Inventory top-up (bulk tote buy).
    // Atomic credit happens in the credit_realtor_tote_purchase Postgres
    // function (migration 114); finalizeTotePackPurchase wraps the RPC.
    // ═════════════════════════════════════════════════════════════════════
    if (metadata.type === "tote_pack_purchase") {
      try {
        const { finalizeTotePackPurchase } = await import(
          "@/app/actions/realtor-tote-inventory"
        );
        const result = await finalizeTotePackPurchase({ sessionId: session.id });
        if (!result.ok) {
          console.error("[Webhook] tote_pack_purchase finalize failed:", result.error);
        } else {
          console.log(
            "[Webhook] tote_pack_purchase finalized:",
            result.purchaseId,
            `credited=${result.totalCredited} newBalance=${result.newBalance}`,
            result.alreadyFinalized ? "(already done)" : ""
          );
        }
      } catch (err) {
        console.error("[Webhook] tote_pack_purchase handler crashed:", err);
      }
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // INVENTORY-MODE GIFT SURCHARGE — $25 extended-delivery (51–75 mi).
    // The gift row already exists (created by dispatch_inventory_tote_gift)
    // and the realtor's balance has already been debited. This finalizes
    // the surcharge payment: flips status → paid, stamps gift_token + paid_at,
    // fires recipient invite + realtor receipt.
    // ═════════════════════════════════════════════════════════════════════
    if (metadata.type === "inventory_gift_surcharge") {
      try {
        const { finalizeInventoryGiftSurcharge } = await import(
          "@/app/actions/realtor-inventory-gifts"
        );
        const result = await finalizeInventoryGiftSurcharge({ sessionId: session.id });
        if (!result.ok) {
          console.error("[Webhook] inventory_gift_surcharge finalize failed:", result.error);
        } else {
          console.log(
            "[Webhook] inventory_gift_surcharge finalized:",
            result.giftId,
            result.alreadyFinalized ? "(already done)" : ""
          );
        }
      } catch (err) {
        console.error("[Webhook] inventory_gift_surcharge handler crashed:", err);
      }
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // DIY PLAN SPLITS — up to $5 of each tote plan sale to the referring
    // installer or the bestseller owners (src/lib/plan-splits.ts). Plan
    // sessions carry no leadId; a promoter commission may also apply below.
    // ═════════════════════════════════════════════════════════════════════
    // Smart Inventory add-on for DIY plan buyers ($5 lifetime). The buyer's
    // return to /plans/inventory records it too; this covers a closed tab.
    if (metadata.type === "diy_inventory") {
      const { grantDiyInventory } = await import("@/lib/server/diy-inventory");
      const email = metadata.email || session.customer_details?.email || "";
      if (session.payment_status === "paid" && email) {
        await grantDiyInventory(email, session.id, session.amount_total ?? 0);
      }
      return NextResponse.json({ received: true });
    }

    // Gift DIY plans: create each recipient's purchase and send their own
    // email, then the gifter's receipt (the return page and the hourly
    // reconcile do the same, idempotently).
    if (metadata.type === "diy_plan_gift") {
      try {
        const { fulfilGiftSession } = await import("@/lib/server/plan-gifts");
        const done = await fulfilGiftSession(session);
        if (!done.ok) console.error("[Webhook] gift fulfilment failed:", session.id, done.error);
      } catch (err) {
        console.error("[Webhook] gift fulfilment threw:", session.id, err);
      }
      if (metadata.promoter_id) fireAndForget("promoter commission", () => processPromoterCommission(session));
      return NextResponse.json({ received: true });
    }

    // Every DIY plan (tote, Mini, ladder jig, fixed plans like the chair):
    // record the purchase and email the link here, so a buyer who closes
    // the tab after paying still gets their plans (the return page and the
    // hourly reconcile do the same, idempotently).
    if (metadata.type && FULFILLED_PLAN_TYPES.has(metadata.type)) {
      try {
        const { fulfilPlanSession } = await import("@/lib/server/plan-fulfilment");
        const done = await fulfilPlanSession(session);
        if (!done.ok) console.error("[Webhook] plan fulfilment failed:", session.id, done.error);
      } catch (err) {
        console.error("[Webhook] plan fulfilment threw:", session.id, err);
      }
    }

    // Meta Conversions API: the Purchase, before any early return below (ad
    // buyers have no promoter). Fixed event id purchase_<session id>, shared
    // with the thank-you page's pixel; Stripe retries can't count twice.
    if (event.type === "checkout.session.completed" && metadata.type && META_PURCHASE_TYPES.has(metadata.type)) {
      fireAndForget("meta purchase", async () => {
        await sendPlanPurchase(session);
      });
    }

    if (metadata.type === "diy_plan") {
      fireAndForget("plan splits", async () => {
        const { processPlanSplits } = await import("@/lib/server/plan-split-payouts");
        await processPlanSplits(session, { stripe: stripe!, db: getDb() });
      });
      if (!metadata.promoter_id) return NextResponse.json({ received: true });
    }
    // Mini and fixed plans: no installer splits; only a promoter link earns on them.
    if ((metadata.type === "mini_plan" || metadata.type === "public_plan") && !metadata.promoter_id) return NextResponse.json({ received: true });

    // ═════════════════════════════════════════════════════════════════════
    // PROMOTER PROGRAM — individualized-cut commission on plan-purchase
    // sales attributed to a promoter's referral link. Plan-purchase sessions
    // carry no leadId, so this must run before the leadId guard below.
    // ═════════════════════════════════════════════════════════════════════
    if (PLAN_PURCHASE_TYPES.has(metadata.type || "") && metadata.promoter_id) {
      fireAndForget("promoter commission", () => processPromoterCommission(session));
      return NextResponse.json({ received: true });
    }

    if (!leadId) {
      console.warn("[Webhook] checkout.session.completed without leadId in metadata");
      return NextResponse.json({ received: true });
    }

    const amountPaid = (session.amount_total || 0) / 100;
    const paymentType = metadata.type || "booking"; // "booking" (deposit) or "final_payment"

    console.log("[Webhook] Payment type:", paymentType, "| Amount:", amountPaid);

    // ── Not collected yet (bank debit still clearing) ───────────────────
    // Checkout "completes" when the customer authorizes a Canadian
    // pre-authorized debit, days before the money moves, with
    // payment_status "unpaid". Nothing below may run until Stripe sends
    // checkout.session.async_payment_succeeded. (Every card session is
    // "paid" here; "no_payment_required" is a zero-total session.)
    if (session.payment_status === "unpaid") {
      console.log(`[Webhook] Session ${session.id} for lead ${leadId} completed unpaid — waiting for the bank debit to clear`);
      fireAndForget("bank debit pending alert", () =>
        notifyInstallerOfBankDebit(leadId, "pending", amountPaid)
      );
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // CLEANOUT UPSELL — Customer added a cleanout/add-on service
    // ═════════════════════════════════════════════════════════════════════
    if (paymentType === "cleanout_upsell") {
      try {
        const { handleCleanoutUpsellPayment } = await import("@/app/actions/cleanout-upsell");
        await handleCleanoutUpsellPayment(leadId, metadata, amountPaid);
        console.log("[Webhook] Cleanout upsell processed for lead:", leadId);
      } catch (err) {
        console.error("[Webhook] Cleanout upsell handler failed:", err);
      }
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // ADD-ON DEPOSIT — Customer paid the deposit on post-deposit add-ons
    // via /payment/addon/[leadId]. The platform fee already came out as
    // application_fee_amount; this credits the deposit onto the lead.
    // ═════════════════════════════════════════════════════════════════════
    if (paymentType === "addon_deposit") {
      if (session.payment_status !== "paid") {
        console.warn(`[Webhook] Add-on deposit session ${session.id} payment_status="${session.payment_status}" — skipping`);
        return NextResponse.json({ received: true });
      }
      const { recordAddonDepositPaid, parseAddonIds } = await import("@/lib/server/lead-addons");
      const result = await recordAddonDepositPaid({
        leadId,
        addonIds: parseAddonIds(metadata.addon_ids),
        paymentIntentId: (session.payment_intent as string | null) ?? null,
      });
      if (result.error) {
        console.error("[Webhook] CRITICAL: Add-on deposit DB update failed:", leadId, result.error);
        if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
        return NextResponse.json({ error: "Add-on deposit update failed" }, { status: 500 });
      }
      console.log(`[Webhook] Add-on deposit recorded for lead ${leadId}: ${result.recorded} add-on(s), +$${result.depositCredited}`);
      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // FINAL PAYMENT — Customer paid the balance via payment link
    // ═════════════════════════════════════════════════════════════════════
    if (paymentType === "final_payment") {
      // ── CRITICAL: Verify payment was actually collected before marking paid ──
      // checkout.session.completed fires for ALL checkout completions — including
      // cases where payment_status is "unpaid" (card declined, bank redirect pending, etc.).
      // Without this guard, a declined payment would still trigger "Payment Cleared" emails
      // and mark the job as paid in the DB.
      if (session.payment_status !== "paid") {
        console.warn(
          `[Webhook] Final payment session ${session.id} has payment_status="${session.payment_status}" — payment not collected, skipping`
        );
        return NextResponse.json({ received: true });
      }

      // Belt-and-suspenders: verify the underlying PaymentIntent also succeeded.
      // Covers edge cases where session.payment_status is stale or the PI was refunded/voided
      // between the session completing and this handler running.
      const piId = session.payment_intent as string | null;
      if (piId && stripe) {
        try {
          const pi = await stripe.paymentIntents.retrieve(piId, eventAccountOpts);
          if (pi.status !== "succeeded") {
            console.warn(
              `[Webhook] PaymentIntent ${piId} has status="${pi.status}" — not marking lead as paid`
            );
            return NextResponse.json({ received: true });
          }
        } catch (piErr) {
          console.error("[Webhook] Failed to retrieve PaymentIntent for verification:", piErr);
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          return NextResponse.json({ error: "Payment verification failed" }, { status: 500 });
        }
      }

      try {
        // State guard: only update if the job is in a pre-paid state.
        // Prevents re-processing if the installer already marked it paid manually.
        const { data: updated, error } = await getDb()
          .from("leads")
          .update({
            status: "paid",
            deposit_paid: true,
            payout_status: "paid",
            paid_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
            operational_status: "completed", // the sales pipeline shows it done too
            updated_at: new Date().toISOString(),
          })
          .eq("id", leadId)
          .in("status", PAYABLE_STATUSES)
          .select("id")
          .maybeSingle();

        if (error) {
          console.error("[Webhook] CRITICAL: Final payment DB update failed!", JSON.stringify(error));
          // Return 500 so Stripe retries — the payment was collected but DB wasn't updated
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          return NextResponse.json({ error: "DB update failed" }, { status: 500 });
        }

        if (!updated) {
          // Lead is already in a terminal state — e.g. installer collected via Venmo/cash
          // and manually marked it paid before Stripe's webhook arrived (or this is a retry).
          // Do NOT send emails: they already went out on the first processing, and firing again
          // with Stripe payout language would be confusing when payment was off-platform.
          console.log("[Webhook] Final payment: lead already in terminal state, skipping emails for:", leadId);
          return NextResponse.json({ received: true });
        }

        console.log("SUCCESS: Job marked PAID (final payment) for lead:", leadId);
        await recordFinalPaymentExtras(leadId, metadata);
      } catch (err) {
        console.error("[Webhook] Final payment update threw:", err);
        // Return 500 so Stripe retries
        if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
        return NextResponse.json({ error: "Final payment update exception" }, { status: 500 });
      }

      // Fire-and-forget: only reached when we actually updated the lead row above.
      // Emails are non-critical — return 200 to Stripe immediately.
      fireAndForget("final_payment_emails", async () => {
        const { data: lead } = await getDb()
          .from("leads")
          .select("customer_name, customer_email, estimated_price, deposit_amount, quote_data, installer_id")
          .eq("id", leadId)
          .single();

        const { sendJobReceipt, sendPaymentReceivedAlert, quoteDataToBookingUnits } = await import("@/lib/email");
        let installerName = "Your Installer";
        let installerEmail: string | null = null;

        if (lead?.installer_id) {
          const { data: profile } = await getDb()
            .from("profiles")
            .select("first_name, last_name, business_name")
            .eq("id", lead.installer_id)
            .single();
          if (profile) {
            installerName = profile.business_name || [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Your Installer";
          }
          const { data: authUser } = await getDb().auth.admin.getUserById(lead.installer_id);
          installerEmail = authUser?.user?.email || null;
        }

        const unitCount = Array.isArray(lead?.quote_data) ? lead.quote_data.length : 1;
        const customerName = lead?.customer_name ?? "Customer";

        if (lead?.customer_email) {
          // Generate review token for this job
          const { ensureLeadReviewToken } = await import("@/lib/server/review-token");
          const { getAppUrl } = await import("@/lib/url-helper");
          const reviewToken = await ensureLeadReviewToken(leadId);
          const reviewUrl = reviewToken ? `${getAppUrl()}/review/${reviewToken}` : undefined;

          await sendJobReceipt(lead.customer_email, {
            customerName,
            installerName,
            totalAmount: lead.estimated_price ?? amountPaid,
            depositPaid: lead.deposit_amount ?? 0,
            balanceCollected: amountPaid,
            tipAmount: parseInt(metadata.tip_cents || "0", 10) / 100,
            jobDescription: `${unitCount} shelving unit${unitCount !== 1 ? "s" : ""}`,
            units: quoteDataToBookingUnits(lead.quote_data),
            completedDate: new Date().toISOString(),
            reviewUrl,
            requestQuoteUrl: requestQuoteUrl(leadId, "receipt"),
          }, await currencyForLead(leadId));
          console.log("[Webhook] Receipt email sent to customer");
        }

        if (installerEmail) {
          await sendPaymentReceivedAlert(installerEmail, {
            installerName,
            customerName,
            amountReceived: amountPaid,
            jobTotal: lead?.estimated_price ?? amountPaid,
            leadId,
            tipAmount: parseInt(metadata.tip_cents || "0", 10) / 100,
          }, await currencyForLead(leadId));
          console.log("[Webhook] Payment alert sent to installer:", installerEmail);
        }
      });

      return NextResponse.json({ received: true });
    }

    // ═════════════════════════════════════════════════════════════════════
    // BOOKING (Deposit) — Original flow
    // ═════════════════════════════════════════════════════════════════════

    // ── Extract address from Stripe (safe — all optional chaining) ────
    const stripeAddress =
      session.customer_details?.address ||
      (session as any).shipping_details?.address ||
      null;

    let fullAddress = "";
    if (stripeAddress) {
      fullAddress = [
        stripeAddress.line1,
        stripeAddress.line2,
        stripeAddress.city,
        stripeAddress.state,
        stripeAddress.postal_code,
      ].filter(Boolean).join(", ");
    }

    // Robust email extraction: customer_details > customer_email > metadata
    const stripeEmail = session.customer_details?.email || session.customer_email || metadata.customer_email || null;

    console.log("[Webhook] Amount:", amountPaid, "| Email:", stripeEmail, "| Address:", fullAddress || "none");

    // ═════════════════════════════════════════════════════════════════════
    // STEP 1: FORCE DB UPDATE (Critical Path — isolated try/catch)
    // ═════════════════════════════════════════════════════════════════════
    try {
      // Fetch estimated_price and discount_amount to recalculate balance_due based on actual deposit
      const { data: leadForBalance } = await getDb()
        .from("leads")
        .select("estimated_price, discount_amount, customer_id")
        .eq("id", leadId)
        .maybeSingle();
      const estimatedPrice = leadForBalance?.estimated_price ?? 0;
      const discountAmt = leadForBalance?.discount_amount ?? 0;
      const balanceDue = roundMoney(estimatedPrice - amountPaid - discountAmt);
      const dbCustomerIdCS = leadForBalance?.customer_id as string | null;

      const updatePayload: Record<string, unknown> = {
        deposit_paid: true,
        deposit_amount: amountPaid,
        balance_due: balanceDue,
        payout_status: "deposit_collected",
        status: "open",
      };

      // Only overwrite address fields if Stripe actually has address data.
      // When address was collected on the /pay page, createDepositIntent() already
      // saved it to the DB — clobbering here would replace real data with "Address Pending".
      if (stripeAddress) {
        updatePayload.address_line1 = stripeAddress.line1 ?? "Address Pending";
        updatePayload.address_city = stripeAddress.city ?? "";
        updatePayload.address_state = stripeAddress.state ?? "";
        updatePayload.address_zip = stripeAddress.postal_code ?? "";
        updatePayload.city = stripeAddress.city ?? "";
        updatePayload.state = stripeAddress.state ?? "";
        if (fullAddress) {
          updatePayload.address = fullAddress;
        }
      }

      if (stripeEmail) {
        updatePayload.customer_email = stripeEmail;
      }

      // Backfill the customer's email onto their persistent customer record
      // if it's still missing there — see backfillCustomerEmailIfMissing.
      const installerIdCS = metadata.installer_id || metadata.installerId;
      if (dbCustomerIdCS && installerIdCS && stripeEmail) {
        const { backfillCustomerEmailIfMissing } = await import("@/app/actions/payments");
        await backfillCustomerEmailIfMissing({
          dbCustomerId: dbCustomerIdCS,
          installerId: installerIdCS,
          email: stripeEmail,
        }).catch((err) => console.warn("[Webhook] Customer email backfill failed:", err));
      }

      console.log("[Webhook] DB update payload:", JSON.stringify(updatePayload));

      // State guard: only update if deposit hasn't already been recorded
      const { data: depositResult, error: updateError } = await getDb()
        .from("leads")
        .update(updatePayload)
        .eq("id", leadId)
        .eq("deposit_paid", false)
        .select("id")
        .maybeSingle();

      if (updateError) {
        console.error("[Webhook] CRITICAL: DB update failed!", JSON.stringify(updateError));
        // Return 500 so Stripe retries. Do NOT delete the idempotency key —
        // the retry will arrive with the same event.id. We clear the key first
        // so the retry can be re-processed, but use a short TTL to prevent
        // infinite duplicate processing if the error is permanent.
        if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
        return NextResponse.json({ error: "DB update failed" }, { status: 500 });
      }

      if (!depositResult) {
        console.log("[Webhook] Deposit already recorded for lead:", leadId, "— skipping duplicate");
      } else {
        console.log("SUCCESS: Job DB Updated for lead:", leadId);
      }

      // ── Network Referral Bounty (non-blocking) ───────────────────────
      const piId = session.payment_intent as string;
      if (piId) after(processReferralBounty(leadId, piId));

      // ── Realtor Referral Credit (non-blocking, idempotent) ───────────
      // Fires for every deposit-paid event; the RPC is a no-op when the
      // lead has no realtor attribution.
      after(processRealtorReferralCredit(leadId));

      // ── Referral partner commission (non-blocking, idempotent) ───────
      // partner_cut_cents is the cut that rode on this deposit's
      // application fee (0 = installer pays the partner directly).
      after(
        settleReferralCommission({
          leadId,
          collectedCents: Number(session.metadata?.partner_cut_cents) || 0,
          paymentIntentId: piId || null,
        })
      );
    } catch (dbError) {
      console.error("[Webhook] CRITICAL: DB update threw!", dbError);
      // Return 500 so Stripe retries. Reset key with short TTL to allow retry.
      if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
      return NextResponse.json({ error: "DB update exception" }, { status: 500 });
    }

    // ═════════════════════════════════════════════════════════════════════
    // STEP 2: EMAILS — sent synchronously so Stripe retries on failure.
    // DB update is idempotent. booking_email_sent flag prevents duplicates.
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { data: lead } = await getDb()
        .from("leads")
        .select("customer_name, customer_email, address, quote_data, estimated_price, installer_id, scheduled_at, booking_email_sent, dimensions, source, balance_due")
        .eq("id", leadId)
        .single();

      if (!lead) {
        console.warn("[Webhook] Lead not found after update — skipping emails");
      } else if (lead.booking_email_sent) {
        console.log("[Webhook] Booking emails already sent for lead:", leadId, "— skipping");
      } else {
        const resolvedInstallerId = installerId || lead.installer_id;
        const customerEmail = lead.customer_email || stripeEmail;
        const customerName = lead.customer_name || session.customer_details?.name || metadata.customer_name || "Customer";

        if (!customerEmail) {
          console.warn("[Webhook] No customer email — skipping booking confirmation");
        } else {
          let installerName = "Your Installer";
          let installerPhone: string | undefined;
          let installerAvatar: string | undefined;

          if (resolvedInstallerId) {
            const { data: profile } = await getDb()
              .from("profiles")
              .select("first_name, last_name, business_name, phone, avatar_url")
              .eq("id", resolvedInstallerId)
              .single();
            if (profile) {
              installerName =
                profile.business_name ||
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                "Your Installer";
              installerPhone = profile.phone || undefined;
              installerAvatar = profile.avatar_url || undefined;
            }
          }

          const unitCount = Array.isArray(lead.quote_data) ? lead.quote_data.length : 1;

          const snapshotUrl = (lead.dimensions as Record<string, unknown> | null)?.build_snapshot_url as string | undefined;

          await sendBookingConfirmation({
            customerName,
            customerEmail,
            installerName,
            installerPhone,
            installerAvatarUrl: installerAvatar,
            scheduledDate: lead.scheduled_at ?? "TBD",
            scheduleUrl: scheduleInstallUrl(leadId),
            trackUrl: trackInstallUrl(leadId),
            address: lead.address ?? fullAddress ?? "Address Pending",
            depositAmount: amountPaid,
            totalPrice: lead.estimated_price ?? amountPaid,
            jobDescription: `${unitCount} shelving unit${unitCount !== 1 ? "s" : ""}`,
            units: quoteDataToBookingUnits(lead.quote_data),
            leadId,
            buildSnapshotUrl: snapshotUrl,
          }, await currencyForLead(leadId));
          console.log("[Webhook] Booking confirmation sent for lead:", leadId);

          // ── NEW BOOKING alert to installer ────────────────────────────────
          if (resolvedInstallerId) {
            try {
              const { data: authUser } = await getDb().auth.admin.getUserById(resolvedInstallerId);
              const installerEmail = authUser?.user?.email;
              if (installerEmail) {
                const city = lead.address
                  ? lead.address.split(",").slice(-2, -1)[0]?.trim() || lead.address
                  : fullAddress
                    ? fullAddress.split(",").slice(-2, -1)[0]?.trim() || "Unknown"
                    : "Unknown";
                await sendNewBookingAlert(installerEmail, city, {
                  customerName,
                  customerEmail: customerEmail || undefined,
                  address: lead.address || fullAddress || undefined,
                  unitCount,
                  totalPrice: lead.estimated_price ?? amountPaid,
                  leadId,
                  buildSnapshotUrl: snapshotUrl,
                  depositPaid: amountPaid,
                  balanceDue: lead.balance_due,
                  source: lead.source,
                  depositMetadata: metadata,
                }, await currencyForLead(leadId));
                console.log("[Webhook] Installer booking alert sent for lead:", leadId);
              }
            } catch (alertErr) {
              console.error("[Webhook] Installer alert failed (non-fatal):", alertErr);
            }
          }

          // Mark emails as sent so retries don't re-send
          await getDb()
            .from("leads")
            .update({ booking_email_sent: true })
            .eq("id", leadId);
        }
      }
    } catch (emailErr) {
      console.error("[Webhook] Booking email failed:", emailErr);
      // Return 500 so Stripe retries — DB update is idempotent, email will get another chance
      if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
      return NextResponse.json({ error: "Email sending failed" }, { status: 500 });
    }

    console.log(`[Webhook] checkout.session.completed fully processed for lead ${leadId}`);
  }

  // ── Shed and coop designer add-on (metadata.designerInstallerId, no userId) ──
  if (
    (event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted") &&
    (event.data.object as Stripe.Subscription).metadata?.designerInstallerId
  ) {
    const { syncDesignerSubscription } = await import("@/lib/server/designer-billing");
    await syncDesignerSubscription(event.data.object as Stripe.Subscription);
    return NextResponse.json({ received: true });
  }

  // ── Tote rental network subscriptions (metadata.toteNetworkId, no userId) ──
  if (
    (event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted") &&
    (event.data.object as Stripe.Subscription).metadata?.toteNetworkId
  ) {
    const { syncToteNetworkSubscription } = await import("@/lib/server/tote-networks");
    await syncToteNetworkSubscription(event.data.object as Stripe.Subscription);
    return NextResponse.json({ received: true });
  }

  // ── Tote rental business subscriptions (metadata.toteBusinessId, no userId) ──
  if (
    (event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted") &&
    (event.data.object as Stripe.Subscription).metadata?.toteBusinessId
  ) {
    const { syncToteBusinessSubscription } = await import("@/lib/server/tote-business-billing");
    await syncToteBusinessSubscription(event.data.object as Stripe.Subscription);
    return NextResponse.json({ received: true });
  }

  // ── Handle Pro subscription events ──────────────────────────────────────
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") {
    const subscription = event.data.object as Stripe.Subscription;
    const userId = subscription.metadata?.userId;
    const isFirstActivation = event.type === "customer.subscription.created";

    if (userId && subscription.status === "active") {
      console.log(`[Webhook] Pro subscription ${isFirstActivation ? "created" : "renewed"} for user:`, userId);

      // Verify the latest invoice actually got paid before sending any
      // billing email. customer.subscription.updated fires on many things
      // (metadata edits, dunning retries, Radar-blocked renewals) and the
      // subscription can stay status:"active" through a grace period even
      // when the most recent charge didn't succeed.
      const latestInvoiceId = typeof subscription.latest_invoice === "string"
        ? subscription.latest_invoice
        : subscription.latest_invoice?.id;
      let latestInvoicePaid = true;
      if (latestInvoiceId && stripe) {
        try {
          const invoice = await stripe.invoices.retrieve(latestInvoiceId);
          latestInvoicePaid = invoice.status === "paid";
          if (!latestInvoicePaid) {
            console.log(
              `[Webhook] Skipping Pro ${isFirstActivation ? "welcome" : "renewal"} email — invoice ${latestInvoiceId} is ${invoice.status}`,
            );
          }
        } catch (err) {
          console.error("[Webhook] Failed to retrieve latest invoice:", err);
          latestInvoicePaid = false;
        }
      }

      const result = await activateProSubscription(userId, subscription.id);
      if (result.success && result.slug) {
        console.log("[Webhook] Pro activated, slug:", result.slug);

        if (isFirstActivation && latestInvoicePaid) {
          // First subscription — send motivational welcome email
          fireAndForget("pro_welcome", async () => {
            if (!(await claimReceiptSlot(latestInvoiceId))) {
              console.log(`[Webhook] Pro welcome already claimed for invoice ${latestInvoiceId}, skipping`);
              return;
            }

            const { data: profile } = await getDb()
              .from("profiles")
              .select("first_name, last_name, business_name")
              .eq("id", userId)
              .single();

            const { data: authUser } = await getDb().auth.admin.getUserById(userId);
            const email = authUser?.user?.email;

            if (email && profile) {
              const name = profile.business_name ||
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                "Partner";

              await sendProWelcomeEmail(email, { name, slug: result.slug!, installerId: userId });
              console.log("[Webhook] Pro welcome email sent to:", email);
            }

            // Activate affiliate referral if one exists
            const { data: pendingRef } = await getDb()
              .from("referrals")
              .select("id")
              .eq("installer_id", userId)
              .in("status", ["pending", "inactive"])
              .maybeSingle();

            if (pendingRef) {
              await getDb()
                .from("referrals")
                .update({ status: "active" })
                .eq("id", pendingRef.id);
              console.log("[Webhook] Referral activated for installer:", userId);
            }
          });
        } else if (!isFirstActivation && latestInvoicePaid) {
          // Renewal — send receipt with sales recap
          fireAndForget("pro_renewal_receipt", async () => {
            if (!(await claimReceiptSlot(latestInvoiceId))) {
              console.log(`[Webhook] Pro receipt already claimed for invoice ${latestInvoiceId}, skipping`);
              return;
            }

            const { data: profile } = await getDb()
              .from("profiles")
              .select("first_name, last_name, business_name")
              .eq("id", userId)
              .single();

            const { data: authUser } = await getDb().auth.admin.getUserById(userId);
            const email = authUser?.user?.email;

            if (email && profile) {
              const name = profile.business_name ||
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                "Partner";

              const periodEnd = subscription.items.data[0]?.current_period_end;
              const periodStart = subscription.items.data[0]?.current_period_start;
              const amountPaid = subscription.items.data[0]?.price?.unit_amount ?? 4900;

              await sendProRenewalReceipt(email, {
                name,
                slug: result.slug!,
                periodStart: periodStart
                  ? new Date(periodStart * 1000).toISOString()
                  : new Date().toISOString(),
                periodEnd: periodEnd
                  ? new Date(periodEnd * 1000).toISOString()
                  : new Date().toISOString(),
                amountPaid,
              });
              console.log("[Webhook] Pro renewal receipt sent to:", email);
            }
          });
        }
      } else {
        console.error("[Webhook] Pro activation failed:", result.error);
      }
    }
  }

  if (event.type === "customer.subscription.deleted") {
    const subscription = event.data.object as Stripe.Subscription;
    const userId = subscription.metadata?.userId;

    if (userId) {
      console.log("[Webhook] Pro subscription cancelled for user:", userId);
      await deactivateProSubscription(userId);

      // ── Forfeit all pending bounties ─────────────────────────────
      // When a Pro cancels, any pending bounties become forfeited.
      // This ensures no payout even if a deposit comes in later.
      try {
        const { data: forfeited, error: forfeitErr } = await getDb()
          .from("leads")
          .update({
            bounty_status: "forfeited",
            updated_at: new Date().toISOString(),
          })
          .eq("referring_installer_id", userId)
          .eq("bounty_status", "pending")
          .select("id");

        if (forfeitErr) {
          console.error("[Webhook] Bounty forfeiture DB error (non-fatal):", forfeitErr);
        } else {
          const count = forfeited?.length ?? 0;
          if (count > 0) {
            console.log(`[Webhook] Forfeited ${count} pending bounties for installer: ${userId}`);
          }
        }
      } catch (bountyErr) {
        console.error("[Webhook] Bounty forfeiture failed (non-fatal):", bountyErr);
      }

      // ── Deactivate affiliate referral ──────────────────────────────
      try {
        await getDb()
          .from("referrals")
          .update({ status: "inactive" })
          .eq("installer_id", userId)
          .eq("status", "active");
        console.log("[Webhook] Referral deactivated for installer:", userId);
      } catch (refErr) {
        console.error("[Webhook] Referral deactivation failed (non-fatal):", refErr);
      }
    }
  }

  // ── Handle invoice.payment_failed — dunning email ──────────────────────
  // Stripe Radar blocks, expired cards, and deactivated virtual cards all
  // surface here. The subscription stays "active" through a grace period
  // and gets auto-suspended on a later customer.subscription.updated, but
  // until now no email went out — the customer just discovered it at next
  // login. This sends a heads-up with a one-click hosted_invoice_url and a
  // portal link to update the saved card.
  if (event.type === "invoice.payment_failed" && stripe) {
    const invoice = event.data.object as Stripe.Invoice;
    const subscriptionRef = (invoice as Stripe.Invoice & { subscription?: string | Stripe.Subscription | null }).subscription;
    const isSubscriptionInvoice = !!subscriptionRef;

    if (isSubscriptionInvoice) {
      fireAndForget("invoice_payment_failed_email", async () => {
        const subscriptionId =
          typeof subscriptionRef === "string" ? subscriptionRef : subscriptionRef?.id;
        if (!subscriptionId) return;

        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        // The shed and coop designer add-on has its own email
        if (subscription.metadata?.designerInstallerId) {
          if (!(await claimReceiptSlot(`designer_failed:${invoice.id}:${invoice.attempt_count ?? 1}`))) return;
          const { sendDesignerInvoiceFailed } = await import("@/lib/server/designer-billing");
          await sendDesignerInvoiceFailed(stripe, invoice);
          return;
        }
        const userId = subscription.metadata?.userId;
        if (!userId) {
          console.log("[Webhook] invoice.payment_failed: no userId on subscription", subscriptionId);
          return;
        }

        const { data: profile } = await getDb()
          .from("profiles")
          .select("first_name, last_name, business_name")
          .eq("id", userId)
          .single();

        const { data: authUser } = await getDb().auth.admin.getUserById(userId);
        const email = authUser?.user?.email;
        if (!email || !profile) {
          console.log("[Webhook] invoice.payment_failed: missing email/profile for user", userId);
          return;
        }

        const name = profile.business_name ||
          [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
          "Partner";

        const customerId =
          typeof subscription.customer === "string"
            ? subscription.customer
            : subscription.customer.id;

        const { getAppUrl } = await import("@/lib/url-helper");
        let portalUrl = `${getAppUrl()}/dashboard/profile`;
        try {
          const portal = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: `${getAppUrl()}/dashboard/profile`,
          });
          portalUrl = portal.url;
        } catch (err) {
          console.error("[Webhook] Failed to create portal session for dunning email:", err);
        }

        await sendSubscriptionPaymentFailed(email, {
          name,
          amountDue: invoice.amount_due ?? 0,
          invoiceNumber: invoice.number ?? null,
          attemptCount: invoice.attempt_count ?? 1,
          nextAttemptAt: invoice.next_payment_attempt
            ? new Date(invoice.next_payment_attempt * 1000).toISOString()
            : null,
          hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
          portalUrl,
        });
        console.log(
          `[Webhook] Dunning email sent to ${email} for invoice ${invoice.id} (attempt ${invoice.attempt_count})`,
        );
      });
    }
  }

  // ── Shed and coop designer add-on: renewal receipt ─────────────────────
  if (event.type === "invoice.paid" && stripe && (event.data.object as Stripe.Invoice).billing_reason === "subscription_cycle") {
    const invoice = event.data.object as Stripe.Invoice;
    fireAndForget("designer_renewal_receipt", async () => {
      const { designerInstallerOfInvoice, sendDesignerInvoicePaid } = await import("@/lib/server/designer-billing");
      if (!(await designerInstallerOfInvoice(stripe, invoice))) return;
      if (!(await claimReceiptSlot(`designer_paid:${invoice.id}`))) return;
      await sendDesignerInvoicePaid(stripe, invoice);
    });
  }

  // ── Cash/Venmo/check fee invoice — keep lead status in sync ────────────
  // markLeadAsPaid() creates these one-off invoices (metadata.type ===
  // "cash_fee_invoice") and attempts to pay them synchronously, but Stripe's
  // automatic retries on a failed first attempt — or a successful async
  // charge_automatically attempt — happen later and need to update the
  // lead's cash_fee_status to match.
  if (
    (event.type === "invoice.payment_failed" || event.type === "invoice.paid") &&
    (event.data.object as Stripe.Invoice).metadata?.type === "cash_fee_invoice"
  ) {
    const invoice = event.data.object as Stripe.Invoice;
    const leadId = invoice.metadata?.lead_id;
    if (leadId) {
      const newStatus = event.type === "invoice.paid" ? "paid" : "payment_failed";
      await getDb().from("leads").update({ cash_fee_status: newStatus }).eq("id", leadId);
      console.log(`[Webhook] Cash fee invoice ${invoice.id} for lead ${leadId}: ${newStatus}`);
    }
  }

  // ── Handle subscription payment failure — auto-suspend ─────────────────
  // When a subscription invoice fails, suspend the installer's account so
  // they can't receive leads until they fix their payment.  Trial users
  // (pro_trial_ends_at in the future, <45 days, <3 jobs) are never
  // auto-suspended — their trial is still valid.
  if (event.type === "customer.subscription.updated") {
    const subscription = event.data.object as Stripe.Subscription;
    const userId = subscription.metadata?.userId;

    if (userId && (subscription.status === "past_due" || subscription.status === "unpaid")) {
      console.log("[Webhook] Subscription payment issue for user:", userId, "status:", subscription.status);

      // Check if installer is on an active trial — skip suspension if so
      const { data: profile } = await getDb()
        .from("profiles")
        .select("pro_trial_ends_at, is_suspended")
        .eq("id", userId)
        .single();

      const onActiveTrial =
        profile?.pro_trial_ends_at &&
        new Date(profile.pro_trial_ends_at) > new Date();

      if (!onActiveTrial && !profile?.is_suspended) {
        await getDb()
          .from("profiles")
          .update({
            is_suspended: true,
            suspension_reason: "payment",
          })
          .eq("id", userId);
        console.log("[Webhook] Auto-suspended installer due to payment failure:", userId);
      }
    }

    // If subscription becomes active again (e.g. payment recovered), lift payment suspension
    if (userId && subscription.status === "active") {
      const { data: profile } = await getDb()
        .from("profiles")
        .select("is_suspended, suspension_reason")
        .eq("id", userId)
        .single();

      if (profile?.is_suspended && profile.suspension_reason === "payment") {
        await getDb()
          .from("profiles")
          .update({
            is_suspended: false,
            suspension_reason: null,
          })
          .eq("id", userId);
        console.log("[Webhook] Payment recovered — lifted suspension for:", userId);
      }
    }
  }

  // ── Handle payment_intent.succeeded (deposits via BookingModal + balance payments) ──
  // ── In-page deposit by bank debit: authorized, or bounced ───────────────
  // Only intents our own code created carry lead metadata; Checkout-born
  // intents don't, and are covered by the session events above.
  if (event.type === "payment_intent.processing" || event.type === "payment_intent.payment_failed") {
    const intent = event.data.object as Stripe.PaymentIntent;
    const intentLeadId = intent.metadata?.leadId || intent.metadata?.lead_id;
    const viaBankDebit =
      event.type === "payment_intent.processing"
        ? intent.payment_method_types?.includes("acss_debit")
        : intent.last_payment_error?.payment_method?.type === "acss_debit";
    if (intentLeadId && viaBankDebit) {
      fireAndForget("bank debit alert", () =>
        notifyInstallerOfBankDebit(
          intentLeadId,
          event.type === "payment_intent.processing" ? "pending" : "failed",
          (intent.amount || 0) / 100
        )
      );
    }
    return NextResponse.json({ received: true });
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    const metadata = paymentIntent.metadata || {};
    const leadId = metadata.leadId || metadata.lead_id;
    const paymentType = metadata.type || "final_payment";

    if (leadId) {
      const amountPaidPI = (paymentIntent.amount || 0) / 100;
      console.log("[Webhook] payment_intent.succeeded for lead:", leadId, "| type:", paymentType, "| amount:", amountPaidPI);

      if (metadata.type === "addon_deposit") {
        // ── ADD-ON DEPOSIT via chargeAddonDepositOffSession ───────────
        // Match metadata.type EXPLICITLY (same reason as final_payment
        // below): Checkout-born PIs carry no metadata, and the Checkout
        // add-on path is handled by checkout.session.completed.
        const { recordAddonDepositPaid, parseAddonIds } = await import("@/lib/server/lead-addons");
        const result = await recordAddonDepositPaid({
          leadId,
          addonIds: parseAddonIds(metadata.addon_ids),
          paymentIntentId: paymentIntent.id,
        });
        if (result.error) {
          console.error("[Webhook] CRITICAL: Off-session add-on deposit DB update failed:", leadId, result.error);
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          return NextResponse.json({ error: "Add-on deposit update failed" }, { status: 500 });
        }
        console.log(`[Webhook] Off-session add-on deposit recorded for lead ${leadId}: ${result.recorded} add-on(s), +$${result.depositCredited}`);
        return NextResponse.json({ received: true });
      }

      if (metadata.type === "final_payment") {
        // ── BALANCE via chargeBalanceOffSession (saved card auto-charge) ─
        // Mirrors the checkout.session.completed final_payment branch but
        // for off-session PaymentIntents (no Checkout Session involved).
        //
        // NOTE: Match metadata.type EXPLICITLY (not paymentType, which has a
        // default fallback). PaymentIntents born from a Checkout Session
        // don't carry the session's metadata onto the PI itself, so without
        // this strict check we'd fire duplicate receipts when both
        // checkout.session.completed AND payment_intent.succeeded land for
        // the same redirect-Checkout balance payment.
        try {
          const { data: updated, error } = await getDb()
            .from("leads")
            .update({
              status: "paid",
              deposit_paid: true,
              payout_status: "paid",
              paid_at: new Date().toISOString(),
              completed_at: new Date().toISOString(),
              operational_status: "completed", // the sales pipeline shows it done too
              updated_at: new Date().toISOString(),
            })
            .eq("id", leadId)
            .in("status", PAYABLE_STATUSES)
            .select("id")
            .maybeSingle();

          if (error) {
            console.error("[Webhook] CRITICAL: Off-session final payment DB update failed!", JSON.stringify(error));
            if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
            return NextResponse.json({ error: "DB update failed" }, { status: 500 });
          }

          if (!updated) {
            // Already in terminal state — webhook retry, manual mark-paid, or
            // a duplicate event. Do NOT fire receipt emails again.
            console.log("[Webhook] Off-session final payment: lead already in terminal state, skipping:", leadId);
            return NextResponse.json({ received: true });
          }
          console.log("SUCCESS: Job marked PAID (off-session balance) for lead:", leadId);
          await recordFinalPaymentExtras(leadId, metadata);
        } catch (err) {
          console.error("[Webhook] Off-session final payment update threw:", err);
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          return NextResponse.json({ error: "Final payment update exception" }, { status: 500 });
        }

        // Receipt + installer alert — fire-and-forget so Stripe gets 200 fast.
        fireAndForget("offsession_final_payment_emails", async () => {
          const { data: lead } = await getDb()
            .from("leads")
            .select("customer_name, customer_email, estimated_price, deposit_amount, quote_data, installer_id")
            .eq("id", leadId)
            .single();

          const { sendJobReceipt, sendPaymentReceivedAlert, quoteDataToBookingUnits } = await import("@/lib/email");
          let installerName = "Your Installer";
          let installerEmail: string | null = null;

          if (lead?.installer_id) {
            const { data: profile } = await getDb()
              .from("profiles")
              .select("first_name, last_name, business_name")
              .eq("id", lead.installer_id)
              .single();
            if (profile) {
              installerName =
                profile.business_name ||
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                "Your Installer";
            }
            const { data: authUser } = await getDb().auth.admin.getUserById(lead.installer_id);
            installerEmail = authUser?.user?.email || null;
          }

          const unitCount = Array.isArray(lead?.quote_data) ? lead.quote_data.length : 1;
          const customerName = lead?.customer_name ?? "Customer";

          if (lead?.customer_email) {
            const { ensureLeadReviewToken } = await import("@/lib/server/review-token");
            const { getAppUrl } = await import("@/lib/url-helper");
            const reviewToken = await ensureLeadReviewToken(leadId);
            const reviewUrl = reviewToken ? `${getAppUrl()}/review/${reviewToken}` : undefined;

            await sendJobReceipt(lead.customer_email, {
              customerName,
              installerName,
              totalAmount: lead.estimated_price ?? amountPaidPI,
              depositPaid: lead.deposit_amount ?? 0,
              balanceCollected: amountPaidPI,
              jobDescription: `${unitCount} shelving unit${unitCount !== 1 ? "s" : ""}`,
              units: quoteDataToBookingUnits(lead.quote_data),
              completedDate: new Date().toISOString(),
              reviewUrl,
              requestQuoteUrl: requestQuoteUrl(leadId, "receipt"),
            }, await currencyForLead(leadId));
            console.log("[Webhook] Receipt sent to customer (off-session balance)");
          }

          if (installerEmail) {
            await sendPaymentReceivedAlert(installerEmail, {
              installerName,
              customerName,
              amountReceived: amountPaidPI,
              jobTotal: lead?.estimated_price ?? amountPaidPI,
              leadId,
            }, await currencyForLead(leadId));
            console.log("[Webhook] Payment alert sent to installer (off-session balance):", installerEmail);
          }
        });

        return NextResponse.json({ received: true });
      }

      if (paymentType === "booking" || paymentType === "deposit") {
        // ── DEPOSIT via BookingModal (inline Stripe Elements) ──────────
        try {
          // Extract all relevant data from metadata
          const customerEmail = metadata.customer_email || paymentIntent.receipt_email || null;
          const customerName = metadata.customer_name || null;
          const scheduledAt = metadata.scheduled_at || null;

          // NOTE: Do NOT overwrite source here. It's already set correctly when
          // the lead is created (submitNetworkLead) and when deposit is initiated
          // (createDepositIntent). Overwriting with metadata.source can cause issues
          // if metadata is empty/undefined.

          // Fetch estimated_price and discount_amount to recalculate balance_due based on actual deposit
          const { data: leadForBalancePI } = await getDb()
            .from("leads")
            .select("estimated_price, discount_amount, customer_id")
            .eq("id", leadId)
            .maybeSingle();
          const estimatedPricePI = leadForBalancePI?.estimated_price ?? 0;
          const discountAmtPI = leadForBalancePI?.discount_amount ?? 0;
          const balanceDuePI = roundMoney(estimatedPricePI - amountPaidPI - discountAmtPI);
          const dbCustomerIdPI = leadForBalancePI?.customer_id as string | null;

          // Now that we know this customer's email (possibly for the first
          // time — e.g. a guest quote that only collected it at checkout),
          // backfill it onto their persistent customer record if it's still
          // missing there, so a LATER quote with the email can find and
          // reuse this same customer instead of creating a duplicate.
          const installerIdPI = metadata.installer_id || metadata.installerId;
          if (dbCustomerIdPI && installerIdPI && customerEmail) {
            const { backfillCustomerEmailIfMissing } = await import("@/app/actions/payments");
            await backfillCustomerEmailIfMissing({
              dbCustomerId: dbCustomerIdPI,
              installerId: installerIdPI,
              email: customerEmail,
            }).catch((err) => console.warn("[Webhook] Customer email backfill failed:", err));
          }

          const updatePayload: Record<string, unknown> = {
            deposit_paid: true,
            deposit_amount: amountPaidPI,
            balance_due: balanceDuePI,
            payout_status: "deposit_collected",
            status: "open",
            updated_at: new Date().toISOString(),
          };

          // Save Stripe Customer + PaymentMethod so we can off-session
          // charge the remaining balance later (paymentIntents.create
          // with { customer, payment_method, off_session, confirm }).
          if (typeof paymentIntent.customer === "string") {
            updatePayload.stripe_customer_id = paymentIntent.customer;
          }
          // Cards only: a Canadian bank debit can't be charged off-session,
          // so it must never become the "card on file". The lookup runs only
          // when the intent allowed bank debit, i.e. never for card-only intents.
          if (typeof paymentIntent.payment_method === "string") {
            const mayBeBankDebit = paymentIntent.payment_method_types?.includes("acss_debit");
            if (
              !mayBeBankDebit ||
              (stripe && (await isCardPaymentMethod(stripe, paymentIntent.payment_method, eventAccount)))
            ) {
              updatePayload.stripe_payment_method_id = paymentIntent.payment_method;
            }
          }
          // Record which account the saved Customer/PaymentMethod live on.
          // Under direct charges that's the installer's connected account;
          // null means the platform. Without this an off-session charge later
          // can't tell the two apart. See migration 137.
          if (updatePayload.stripe_customer_id || updatePayload.stripe_payment_method_id) {
            updatePayload.stripe_customer_account_id = eventAccount;
          }

          // Add customer info if available
          if (customerEmail) {
            updatePayload.customer_email = customerEmail;
          }
          if (customerName) {
            updatePayload.customer_name = customerName;
          }
          if (scheduledAt) {
            updatePayload.scheduled_at = scheduledAt;
          }

          console.log("[Webhook] Deposit update payload:", JSON.stringify(updatePayload));

          // State guard: only update if deposit hasn't already been recorded
          const { data: depositUpdated, error: updateError } = await getDb()
            .from("leads")
            .update(updatePayload)
            .eq("id", leadId)
            .eq("deposit_paid", false)
            .select("id")
            .maybeSingle();

          if (updateError) {
            console.error("[Webhook] CRITICAL: Deposit DB update failed!", JSON.stringify(updateError));
            // Reset key with short TTL so Stripe retry can re-process
            if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          } else if (!depositUpdated) {
            console.log("[Webhook] Deposit already recorded for lead:", leadId, "— skipping duplicate");
          } else {
            console.log("[Webhook] Deposit recorded for lead:", leadId, "| email:", customerEmail);

            // ── Network Referral Bounty (non-blocking) ─────────────────
            after(processReferralBounty(leadId, paymentIntent.id));

            // ── Realtor Referral Credit (non-blocking, idempotent) ─────
            after(processRealtorReferralCredit(leadId));

            // ── Referral partner commission (non-blocking, idempotent) ─
            after(
              settleReferralCommission({
                leadId,
                collectedCents: Number(paymentIntent.metadata?.partner_cut_cents) || 0,
                paymentIntentId: paymentIntent.id,
              })
            );

            // ── Mirror saved card onto the persistent customer record ──
            // (non-blocking) so it's reusable on this person's other quotes,
            // not just this one lead. See migration 134.
            if (dbCustomerIdPI && (updatePayload.stripe_customer_id || updatePayload.stripe_payment_method_id)) {
              const customerStripeUpdate: Record<string, unknown> = {};
              if (updatePayload.stripe_customer_id) customerStripeUpdate.stripe_customer_id = updatePayload.stripe_customer_id;
              if (updatePayload.stripe_payment_method_id) customerStripeUpdate.stripe_payment_method_id = updatePayload.stripe_payment_method_id;
              customerStripeUpdate.stripe_customer_account_id = eventAccount;
              fireAndForget("save_customer_stripe_ids", async () => {
                try {
                  await getDb().from("customers").update(customerStripeUpdate).eq("id", dbCustomerIdPI);
                } catch (custErr) {
                  console.warn("[Webhook] save customer Stripe ids failed:", custErr);
                }
              });
            }

            // ── Save card brand + last4 (non-blocking, best-effort) ────
            // Lets the installer see "Visa •••• 4242" before charging the
            // balance. PaymentIntent only carries the PM id; one extra
            // Stripe call gets the display metadata. Failure here is
            // non-fatal — deposit is already recorded and the saved card
            // still works, just falls back to generic "Card on file" text.
            const pmId = paymentIntent.payment_method;
            if (stripe && typeof pmId === "string") {
              fireAndForget("save_payment_method_meta", async () => {
                try {
                  const pm = await stripe.paymentMethods.retrieve(pmId, eventAccountOpts);
                  if (pm.type === "card" && pm.card) {
                    const brandMeta = { stripe_payment_method_brand: pm.card.brand, stripe_payment_method_last4: pm.card.last4 };
                    await getDb()
                      .from("leads")
                      .update(brandMeta)
                      .eq("id", leadId);
                    if (dbCustomerIdPI) {
                      await getDb()
                        .from("customers")
                        .update(brandMeta)
                        .eq("id", dbCustomerIdPI);
                    }
                  }
                } catch (pmErr) {
                  console.warn("[Webhook] save PM display meta failed:", pmErr);
                }
              });
            }
          }
        } catch (dbErr) {
          console.error("[Webhook] Deposit DB update threw:", dbErr);
        }

        // ── Booking confirmation + installer alert emails ───────────────
        // Sent SYNCHRONOUSLY so Stripe retries the webhook if email fails.
        // DB update is idempotent, so retries are safe.
        // Check booking_email_sent flag to avoid duplicate emails on retry.
        try {
          const { data: lead } = await getDb()
            .from("leads")
            .select("customer_name, customer_email, address, quote_data, estimated_price, installer_id, scheduled_at, booking_email_sent, dimensions, source, balance_due")
            .eq("id", leadId)
            .single();

          const piEmail = lead?.customer_email || metadata.customer_email || paymentIntent.receipt_email;
          const piName = lead?.customer_name || metadata.customer_name || "Customer";

          if (piEmail && lead && !lead.booking_email_sent) {
            let installerName = "Your Installer";
            let installerPhone: string | undefined;
            let installerAvatar: string | undefined;
            const instId = lead.installer_id;

            if (instId) {
              const { data: profile } = await getDb()
                .from("profiles")
                .select("first_name, last_name, business_name, phone, avatar_url")
                .eq("id", instId)
                .single();
              if (profile) {
                installerName = profile.business_name || [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Your Installer";
                installerPhone = profile.phone || undefined;
                installerAvatar = profile.avatar_url || undefined;
              }
            }

            const unitCount = Array.isArray(lead.quote_data) ? lead.quote_data.length : 1;
            const piSnapshotUrl = (lead.dimensions as Record<string, unknown> | null)?.build_snapshot_url as string | undefined;

            await sendBookingConfirmation({
              customerName: piName,
              customerEmail: piEmail,
              installerName,
              installerPhone,
              installerAvatarUrl: installerAvatar,
              scheduledDate: lead.scheduled_at ?? metadata.scheduled_at ?? "TBD",
              scheduleUrl: scheduleInstallUrl(leadId),
              trackUrl: trackInstallUrl(leadId),
              address: lead.address ?? "Address Pending",
              depositAmount: amountPaidPI,
              totalPrice: lead.estimated_price ?? amountPaidPI,
              jobDescription: `${unitCount} shelving unit${unitCount !== 1 ? "s" : ""}`,
              units: quoteDataToBookingUnits(lead.quote_data),
              leadId,
              buildSnapshotUrl: piSnapshotUrl,
            }, await currencyForLead(leadId));
            console.log("[Webhook] Booking confirmation sent (PI flow)");

            // Send installer alert
            if (lead.installer_id) {
              const { data: authUser } = await getDb().auth.admin.getUserById(lead.installer_id);
              const installerEmail = authUser?.user?.email;
              if (installerEmail) {
                const city = lead.address ? lead.address.split(",").slice(-2, -1)[0]?.trim() || lead.address : "Unknown";
                await sendNewBookingAlert(installerEmail, city, {
                  customerName: piName,
                  customerEmail: piEmail || undefined,
                  address: lead.address || undefined,
                  unitCount,
                  totalPrice: lead.estimated_price ?? amountPaidPI,
                  leadId,
                  buildSnapshotUrl: piSnapshotUrl,
                  depositPaid: amountPaidPI,
                  balanceDue: lead.balance_due,
                  source: lead.source,
                  depositMetadata: metadata,
                }, await currencyForLead(leadId));
                console.log("[Webhook] Installer alert sent (PI flow)");
              }
            }

            // Mark emails as sent so retries don't re-send
            await getDb()
              .from("leads")
              .update({ booking_email_sent: true })
              .eq("id", leadId);
          } else if (lead?.booking_email_sent) {
            console.log("[Webhook] Booking emails already sent for lead:", leadId, "— skipping");
          } else {
            console.warn("[Webhook] No customer email for PI deposit — skipping booking emails. Lead:", leadId);
          }
        } catch (emailErr) {
          console.error("[Webhook] PI booking email failed:", emailErr);
          // Return 500 so Stripe retries — DB update is idempotent, email will get another chance
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          return NextResponse.json({ error: "Email sending failed" }, { status: 500 });
        }
      } else {
        // ── FINAL PAYMENT (balance collection) ─────────────────────────
        try {
          // State guard: only update if the job is in a pre-paid state
          const { data: piUpdated, error: piUpdateErr } = await getDb()
            .from("leads")
            .update({
              status: "paid",
              deposit_paid: true,
              payout_status: "paid",
              paid_at: new Date().toISOString(),
              completed_at: new Date().toISOString(),
              operational_status: "completed", // the sales pipeline shows it done too
              updated_at: new Date().toISOString(),
            })
            .eq("id", leadId)
            .in("status", PAYABLE_STATUSES)
            .select("id")
            .maybeSingle();

          if (piUpdateErr) {
            console.error("[Webhook] CRITICAL: PI final payment DB update failed!", JSON.stringify(piUpdateErr));
            if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
          } else if (!piUpdated) {
            console.log("[Webhook] PI final: lead already in terminal state, skipping:", leadId);
          } else {
            console.log("[Webhook] Lead marked paid (PI final):", leadId);
          }
        } catch (piErr) {
          console.error("[Webhook] payment_intent update failed:", piErr);
          if (redis) await redis.set(`webhook:evt:${event.id}`, "failed", { ex: 300 }).catch(() => {});
        }
      }
    }
  }

  // ── invoice.payment_succeeded → affiliate cut payout (Phase 5) ──────────
  // Triggered every time a recruit's subscription invoice clears. We:
  //   1. Map invoice → recruit profile (via stripe_subscription_id)
  //   2. Look up recruit.referred_by_installer_id → affiliate
  //   3. Find the affiliate's *active* agreement
  //   4. Compute the recurring cut + (first invoice only) the signup bonus
  //   5. Insert affiliate_payouts rows + Stripe-transfer to the affiliate's
  //      Connected Account
  //   6. Idempotency comes from the partial unique indexes on
  //      affiliate_payouts (one recurring row per (agreement, invoice) and
  //      one signup_bonus row per (agreement, recruit)). Re-deliveries from
  //      Stripe safely no-op.
  if (event.type === "invoice.payment_succeeded") {
    try {
      await processAffiliateInvoicePayout(event.data.object as Stripe.Invoice);
    } catch (err) {
      // Affiliate cuts are non-blocking for the rest of the webhook.
      // Stripe gets a 200; the payout is logged with status='failed' so
      // an admin can see and retry manually.
      console.error("[Webhook] affiliate cut processing failed:", err);
    }
  }

  // ── Disputes (chargebacks) ────────────────────────────────────────────
  // Under direct charges these arrive on the CONNECT endpoint with
  // event.account set to the installer whose balance Stripe just debited.
  // Recording and alerting are non-blocking: Stripe gets its 200 either way,
  // and a failure here must never make Stripe retry a dispute event forever.
  if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.updated" ||
    event.type === "charge.dispute.closed"
  ) {
    try {
      await processDispute(event.data.object as Stripe.Dispute, event.type, eventAccount);
    } catch (err) {
      console.error("[Webhook] dispute processing failed:", err);
    }
  }

  return NextResponse.json({ received: true });
}

// ═══════════════════════════════════════════════════════════════════════════
// Dispute (chargeback) processor
//
// Before direct charges the platform ate every chargeback: Stripe debited the
// platform balance for the disputed amount plus the dispute fee while the
// installer kept the funds already transferred to them, and nothing in the app
// recorded that it had happened. Now the connected account is the merchant of
// record, so Stripe debits the INSTALLER — which means they're the one who has
// to submit evidence, and the one who needs to hear about it today.
//
// Ordering note: the row is upserted BEFORE any email goes out, and the alert
// is gated on installer_alerted_at. Stripe re-delivers events freely, and
// nobody should get the same chargeback email twice.
// ═══════════════════════════════════════════════════════════════════════════

async function processDispute(
  dispute: Stripe.Dispute,
  eventType: string,
  accountId: string | null
) {
  const summary = summarizeDispute(dispute);
  const piId = summary.paymentIntentId;

  // Map the dispute back to a job. Our PaymentIntents carry lead_id in
  // metadata, and the dispute carries the PaymentIntent — but the PI lives on
  // the connected account for a direct charge, so the read must be scoped to
  // it or Stripe 404s.
  let leadId: string | null = null;
  let installerId: string | null = null;
  if (piId && stripe) {
    try {
      const pi = await stripe.paymentIntents.retrieve(
        piId,
        accountId ? { stripeAccount: accountId } : undefined
      );
      leadId = pi.metadata?.lead_id || pi.metadata?.leadId || null;
      installerId = pi.metadata?.installer_id || null;
    } catch (err) {
      console.warn("[Dispute] Could not retrieve PaymentIntent", piId, err);
    }
  }

  // Fall back to the lead's own installer when metadata didn't carry one.
  if (leadId && !installerId) {
    const { data: lead } = await getDb()
      .from("leads")
      .select("installer_id")
      .eq("id", leadId)
      .maybeSingle();
    installerId = (lead?.installer_id as string | null) ?? null;
  }

  const { feeCents, isClosed, evidenceDueAt } = summary;

  const row = {
    stripe_dispute_id: dispute.id,
    stripe_charge_id: summary.chargeId,
    stripe_payment_intent_id: piId,
    account_id: accountId,
    lead_id: leadId,
    installer_id: installerId,
    amount_cents: summary.amountCents,
    fee_cents: feeCents,
    currency: summary.currency,
    status: summary.status,
    reason: summary.reason,
    evidence_due_at: evidenceDueAt ? evidenceDueAt.toISOString() : null,
    outcome: isClosed ? summary.status : null,
    closed_at: isClosed ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error: saveErr } = await getDb()
    .from("disputes")
    .upsert(row, { onConflict: "stripe_dispute_id" })
    .select("id, installer_alerted_at")
    .maybeSingle();

  if (saveErr) {
    console.error("[Dispute] Failed to record dispute", dispute.id, saveErr);
    return;
  }

  console.log(
    `[Dispute] ${eventType} | ${dispute.id} | ${summary.status} | $${(summary.amountCents / 100).toFixed(2)}` +
      ` + $${(feeCents / 100).toFixed(2)} fee | lead: ${leadId ?? "unmapped"} | account: ${accountId ?? "platform"}`
  );

  if (!installerId) {
    // A dispute on a platform-owned charge (Pro subscription, plans purchase),
    // or one we couldn't map. Recorded, but there's no installer to alert.
    console.warn(`[Dispute] ${dispute.id} has no installer to alert`);
    return;
  }

  const { data: installer } = await getDb()
    .from("profiles")
    .select("email, business_name, first_name")
    .eq("id", installerId)
    .maybeSingle();

  const installerEmail = installer?.email as string | null;
  if (!installerEmail) {
    console.warn(`[Dispute] Installer ${installerId} has no email on file`);
    return;
  }

  const installerName =
    (installer?.business_name as string | null) ||
    (installer?.first_name as string | null) ||
    "there";

  let customerName = "A customer";
  if (leadId) {
    const { data: lead } = await getDb()
      .from("leads")
      .select("customer_name")
      .eq("id", leadId)
      .maybeSingle();
    customerName = (lead?.customer_name as string | null) || customerName;
  }

  if (isClosed) {
    fireAndForget("dispute_resolved_email", async () => {
      await sendDisputeResolvedAlert(installerEmail, {
        installerName,
        customerName,
        amountCents: summary.amountCents,
        feeCents,
        won: summary.won,
        leadId,
      }, summary.currency);
    });
    return;
  }

  // Opening alert — once per dispute, however many times Stripe re-delivers.
  if (saved?.installer_alerted_at) return;

  fireAndForget("dispute_opened_email", async () => {
    const sent = await sendDisputeAlert(installerEmail, {
      installerName,
      customerName,
      amountCents: summary.amountCents,
      feeCents,
      reason: summary.reasonLabel,
      evidenceDueAt,
      leadId,
    }, summary.currency);
    if (sent.success) {
      await getDb()
        .from("disputes")
        .update({ installer_alerted_at: new Date().toISOString() })
        .eq("stripe_dispute_id", dispute.id);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Affiliate Cut Payout Processor (Phase 5)
//
// Pulled out of the main webhook handler for readability. All DB and Stripe
// I/O lives here. Pure cut math lives in src/lib/affiliate-cuts.ts.
// ═══════════════════════════════════════════════════════════════════════════

async function processAffiliateInvoicePayout(invoice: Stripe.Invoice) {
  // 0. Skip non-subscription / non-cycle invoices (e.g. proration adjustments).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const billingReason = (invoice as any).billing_reason as string | undefined;
  if (billingReason && !["subscription_create", "subscription_cycle"].includes(billingReason)) {
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subscriptionId = (invoice as any).subscription as string | null | undefined;
  const invoiceId = invoice.id;
  const amountPaid = invoice.amount_paid; // cents
  if (!subscriptionId || !invoiceId || !amountPaid) return;

  // 1. Find the recruit profile by their stripe_subscription_id.
  const { data: recruit } = await getDb()
    .from("profiles")
    .select("id, referred_by_installer_id, created_at")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle();
  if (!recruit?.referred_by_installer_id) return; // no affiliate to pay
  const recruitId = recruit.id as string;
  const referrerId = recruit.referred_by_installer_id as string;

  // 2. Look up the referrer's active agreement.
  const { data: agreement } = await getDb()
    .from("affiliate_agreements")
    .select("id, agreement_config, end_date, status")
    .eq("affiliate_id", referrerId)
    .eq("status", "active")
    .maybeSingle();
  if (!agreement) return; // referrer terminated / never accepted

  // Honor agreement end_date — no payouts beyond the agreed term.
  if (agreement.end_date && new Date(agreement.end_date as string) < new Date()) {
    console.log("[Affiliate] agreement ended, skipping payout:", agreement.id);
    return;
  }

  const { computeAffiliateCut, placeAmong } = await import("@/lib/affiliate-cuts");

  // 3. This recruit's place among the active ones, oldest first, for tiered
  //    deals. If they can't be read, the first tier pays: better than the
  //    affiliate missing this month.
  const { data: active, error: activeError } = await getDb()
    .from("profiles")
    .select("id, created_at")
    .eq("referred_by_installer_id", referrerId)
    .eq("is_pro", true)
    .neq("id", recruitId);
  if (activeError) console.error("[Affiliate] active recruits:", activeError.message);
  const recruitPlace = placeAmong({ id: recruitId, created_at: recruit.created_at as string }, active ?? []);

  // 4. Has this recruit ever generated a signup_bonus payout under this
  //    agreement? If yes, no second bonus.
  const { data: priorBonus } = await getDb()
    .from("affiliate_payouts")
    .select("id")
    .eq("agreement_id", agreement.id as string)
    .eq("recruit_id", recruitId)
    .eq("kind", "signup_bonus")
    .maybeSingle();
  const isFirstInvoiceForRecruit = !priorBonus;

  // 5. Compute cuts.
    const { recurringCents, signupBonusCents, recurringNote } = computeAffiliateCut({
    config: (agreement.agreement_config as Parameters<typeof computeAffiliateCut>[0]["config"]),
    invoiceAmountCents: amountPaid,
    recruitPlace,
    isFirstInvoiceForRecruit,
  });

  // 6. Process each non-zero amount as a separate payout row.
  if (recurringCents > 0) {
    await issueAffiliatePayout({
      agreementId: agreement.id as string,
      affiliateId: referrerId,
      recruitId,
      stripeInvoiceId: invoiceId,
      kind: "recurring",
      amountCents: recurringCents,
      // A % of the recruit's invoice — denominated in that invoice's currency.
      sourceCurrency: invoice.currency,
      notes: recurringNote,
    });
  }
  if (signupBonusCents > 0) {
    await issueAffiliatePayout({
      agreementId: agreement.id as string,
      affiliateId: referrerId,
      recruitId,
      stripeInvoiceId: invoiceId,
      kind: "signup_bonus",
      amountCents: signupBonusCents,
      sourceCurrency: "usd", // fixed USD bonus from the agreement
      notes: "One-time signup bonus on recruit's first paid invoice",
    });
  }
}

interface IssuePayoutInput {
  agreementId: string;
  affiliateId: string;
  recruitId: string;
  stripeInvoiceId: string;
  kind: "recurring" | "signup_bonus";
  amountCents: number;
  /** Currency the amount was computed in (see @/lib/stripe/cross-border). */
  sourceCurrency: string;
  notes: string;
}

async function issueAffiliatePayout(input: IssuePayoutInput) {
  // 1. Idempotency check: the partial unique indexes on affiliate_payouts
  //    enforce this at the DB level, but a pre-check avoids attempting a
  //    Stripe transfer when we know we're going to lose the race.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let existing: any = null;
  if (input.kind === "recurring") {
    const r = await getDb()
      .from("affiliate_payouts")
      .select("id, status")
      .eq("agreement_id", input.agreementId)
      .eq("stripe_invoice_id", input.stripeInvoiceId)
      .eq("kind", "recurring")
      .maybeSingle();
    existing = r.data;
  } else {
    const r = await getDb()
      .from("affiliate_payouts")
      .select("id, status")
      .eq("agreement_id", input.agreementId)
      .eq("recruit_id", input.recruitId)
      .eq("kind", "signup_bonus")
      .maybeSingle();
    existing = r.data;
  }
  if (existing && existing.status === "paid") return; // already paid
  // 'pending' or 'failed' → we'll attempt below and update the row.

  // 2. Look up the affiliate's connected Stripe account.
  const { data: affiliate } = await getDb()
    .from("profiles")
    .select("stripe_account_id")
    .eq("id", input.affiliateId)
    .maybeSingle();
  const stripeAccountId = affiliate?.stripe_account_id as string | null;

  // 3. Insert (or fetch) the payout row in 'pending'.
  let payoutId: string;
  if (existing) {
    payoutId = existing.id as string;
    await getDb()
      .from("affiliate_payouts")
      .update({ status: "pending", failure_reason: null, updated_at: new Date().toISOString() })
      .eq("id", payoutId);
  } else {
    const { data: inserted, error: insertErr } = await getDb()
      .from("affiliate_payouts")
      .insert({
        affiliate_id: input.affiliateId,
        agreement_id: input.agreementId,
        recruit_id: input.recruitId,
        kind: input.kind,
        stripe_invoice_id: input.stripeInvoiceId,
        amount_cents: input.amountCents,
        currency: input.sourceCurrency.toLowerCase(),
        status: "pending",
        notes: input.notes,
      })
      .select("id")
      .single();
    if (insertErr || !inserted) {
      console.error("[Affiliate] payout insert failed:", insertErr);
      return;
    }
    payoutId = inserted.id as string;
  }

  // 4. If no connected account, leave in 'pending' with a clear reason.
  //    The portal can show "Connect Stripe to receive your $X payout".
  if (!stripeAccountId) {
    await getDb()
      .from("affiliate_payouts")
      .update({
        status: "pending",
        failure_reason: "no_connected_account",
        updated_at: new Date().toISOString(),
      })
      .eq("id", payoutId);
    return;
  }

  // 5. Attempt Stripe transfer. transfer_group ties this to the source
  //    invoice for accounting reconciliation later.
  if (!stripe) {
    console.error("[Affiliate] Stripe SDK not configured");
    return;
  }
  try {
    // Cross-border / currency guard — park for manual payout instead of
    // letting Stripe reject the transfer (or paying CAD cents as USD).
    const eligibility = await checkTransferEligibility(stripe, stripeAccountId, input.sourceCurrency);
    if (!eligibility.ok) {
      console.warn(`[Affiliate] payout ${payoutId}: ${eligibility.detail} — needs manual payout`);
      await getDb()
        .from("affiliate_payouts")
        .update({ status: "failed", failure_reason: eligibility.reason, updated_at: new Date().toISOString() })
        .eq("id", payoutId);
      return;
    }

    await getDb()
      .from("affiliate_payouts")
      .update({ status: "processing", updated_at: new Date().toISOString() })
      .eq("id", payoutId);

    const transfer = await stripe.transfers.create({
      amount: input.amountCents,
      currency: "usd",
      destination: stripeAccountId,
      transfer_group: input.stripeInvoiceId,
      description: `Affiliate ${input.kind === "signup_bonus" ? "signup bonus" : "cut"} — recruit ${input.recruitId.slice(0, 8)}, invoice ${input.stripeInvoiceId.slice(-8)}`,
    });

    await getDb()
      .from("affiliate_payouts")
      .update({
        status: "paid",
        stripe_transfer_id: transfer.id,
        paid_at: new Date().toISOString(),
        failure_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", payoutId);

    console.log(
      `[Affiliate] paid ${input.kind} ${input.amountCents}¢ to ${stripeAccountId} (transfer ${transfer.id})`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Affiliate] transfer failed:", message);
    await getDb()
      .from("affiliate_payouts")
      .update({
        status: "failed",
        failure_reason: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("id", payoutId);
  }
}
