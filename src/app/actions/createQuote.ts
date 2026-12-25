"use server";

import { diyPlansEmailUrl } from "@/lib/emails/plansTemplates";
import { siteConfig } from "@/config/site";
import {
  sendTransactionalEmail,
  buildQuoteEmailTemplate,
  sendReferralHandoffEmail,
  sendWaitlistCustomerConfirmation,
} from "@/lib/email";
import { validateServiceArea } from "@/app/actions/installer";
import { rerouteToLocalInstaller } from "@/app/actions/customer";
import { calculateCompoundBuild } from "@/app/actions/calculator";
import { calculateBuild } from "@/app/actions/calculator";
import { recordWaitlistDemand } from "@/app/actions/demand-signals";
import { getDepositAmount, getEstimatedSalesTax } from "@/app/actions/fee-engine";
import { validateDiscountCode } from "@/app/actions/discount-codes";
import type { InstallerPricing } from "@/types/viewModels";
import { roundMoney } from "@/utils/mathHelpers";
import {
  enforceActionRateLimit,
  RateLimitError,
} from "@/lib/server/action-rate-limit";

// ═══════════════════════════════════════════════════════════════════════════
// Create Quote — Black Box Server Action
// Saves lead, calculates price server-side, sends email via Resend.
//
// Includes Network Referral Bounty system: when the delivery ZIP is outside
// the originating installer's service area, the quote is transparently
// handed off to a covering installer.  The originating installer earns a
// 30% bounty on the deposit (min $15).  The customer receives the email
// from the covering installer and continues with them.
// ═══════════════════════════════════════════════════════════════════════════

import { getServiceClient } from "@/lib/supabase-server";
import { checkProTrial } from "@/lib/server/pro-trial";
import { getAuthenticatedUser } from "@/lib/auth";
import { markSendConverted } from "@/lib/marketing-attribution";
import { isValidPostalCode, parsePostalCode, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";
import { currencyForInstaller } from "@/lib/server/currency-lookup";
import { findDuplicateLead } from "@/lib/server/lead-dedupe";

const supabase = getServiceClient();

export interface QuoteUnit {
  cols: number;
  rows: number;
  toteType: string;
  hasTotes: boolean;
  hasWheels: boolean;
  hasTop: boolean;
  price: number;
  totalW: number;
  totalH: number;
  desc: string;
  addons?: Array<{
    type: string;
    target: number | "left" | "right" | "doors_on";
    row?: number;
    options?: Record<string, string>;
  }>;
  /** When set, this rack stands on the one before it (@/lib/stacked-units) */
  onTop?: import("@/lib/stacked-units").OnTop;
  /** When true, customer wants this item delivered inside the home */
  indoorDelivery?: boolean;
  /** The indoor delivery fee charged for this item (in dollars) */
  indoorDeliveryFee?: number;
}

export interface DeliveryAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  zip: string;
}

export interface CreateQuoteInput {
  installer_id: string;
  installer_business_name?: string; // Ignored — server resolves from DB
  installer_first_name?: string;    // Ignored — server resolves from DB
  installer_phone?: string;         // Ignored — server resolves from DB
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  customer_address?: string;
  customer_zip: string;           // Required — used for service area check
  quote_data: QuoteUnit[];
  grand_total: number;
  project_title?: string;
  discount_code?: string;
  delivery_address?: DeliveryAddress;
  delivery_fee?: number;          // Distance-based delivery fee (already included in grand_total)
  build_snapshot_url?: string;    // 3D canvas capture URL for email blueprint image
  /**
   * Repeat order: the installer started this quote from one of the
   * customer's earlier jobs. The new lead is attached to that job's customer
   * record (so their saved card and history carry over) instead of matching
   * by email — which a phone-only customer doesn't have.
   */
  from_lead_id?: string;
  /**
   * The customer's quote request this quote answers. If that request came
   * from a platform marketing email (marketing_send_id), the lead is billed
   * as a network lead (platform_campaign, 15%) instead of installer_manual.
   * Validated server-side — the request must be this installer's and open.
   */
  quote_request_id?: string;
}

export type ReferralStatus =
  | "none"        // ZIP is in-area or no ZIP provided
  | "handed_off"  // Handed off to a covering installer
  | "waitlisted"; // No covering installer — customer waitlisted

export interface CreateQuoteResult {
  success: boolean;
  lead_id?: string;
  customer_id?: string;
  email_sent?: boolean;
  referral_status?: ReferralStatus;
  covering_installer_name?: string;
  /**
   * This exact quote already went to this customer in the last 24h, so no
   * new lead was created and no email was sent — lead_id is the existing one.
   */
  already_sent?: boolean;
  error?: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// ZIP-based service area check (exported for the /build page UI)
// ═══════════════════════════════════════════════════════════════════════════

export interface ZipCheckResult {
  in_area: boolean;
  covering_installer_name?: string;
  waitlist: boolean;
}

/**
 * Check if a delivery ZIP is within the installer's area, and if not,
 * whether another installer covers it.  Used by the /build page to show
 * real-time feedback as the installer types the ZIP.
 */
export async function checkDeliveryZip(
  installerId: string,
  zip: string
): Promise<ZipCheckResult> {
  if (!installerId || !isValidPostalCode(zip)) {
    return { in_area: true, waitlist: false }; // Skip if no valid ZIP
  }

  const trimmed = zip.trim();

  // Check whether the installer is currently accepting new leads.
  const { data: profile } = await supabase
    .from("profiles")
    .select("accepting_new_leads")
    .eq("id", installerId)
    .maybeSingle();
  const notAccepting = profile?.accepting_new_leads === false;

  const areaCheck = notAccepting ? { inArea: false } : await validateServiceArea(installerId, trimmed);

  if (areaCheck.inArea) {
    return { in_area: true, waitlist: false };
  }

  // Out of area or not accepting — check for a covering installer
  const localResult = await rerouteToLocalInstaller(trimmed, installerId);

  if (localResult.available && localResult.installer_id) {
    return {
      in_area: false,
      covering_installer_name: localResult.installer_name || "a local installer",
      waitlist: false,
    };
  }

  return { in_area: false, waitlist: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// Main quote creation
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a quote and send it via email.
 *
 * When the delivery ZIP is outside the originating installer's service area:
 * 1. Find a covering installer via rerouteToLocalInstaller()
 * 2. Re-price the quote using the covering installer's pricing_config
 * 3. Create the lead under the covering installer
 * 4. Send the email from the covering installer's business name
 * 5. Track the originating installer as the referrer (bounty_status: "pending")
 * 6. Notify the originating installer of the referral handoff
 *
 * If no covering installer exists:
 * 1. Record a waitlist demand signal
 * 2. Return referral_status: "waitlisted" so the UI can inform the installer
 */
export async function createQuote(
  input: CreateQuoteInput
): Promise<CreateQuoteResult> {
  // SECURITY (H-3): quote creation writes DB rows and triggers customer
  // emails. Cap per identity (installer's id when authed, customer IP for
  // public-funnel callers) to prevent spam and email-reputation damage.
  try {
    await enforceActionRateLimit({
      action: "createQuote",
      limit: 20,
      window: "1 h",
      identify: "user-or-ip",
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return { success: false, error: err.message };
    }
    throw err;
  }

  const {
    installer_id,
    installer_business_name,
    installer_first_name,
    installer_phone,
    customer_name,
    customer_email,
    customer_phone,
    customer_address,
    customer_zip,
    quote_data,
    grand_total,
    project_title,
    discount_code,
    delivery_address,
    delivery_fee,
    build_snapshot_url,
    from_lead_id,
    quote_request_id,
  } = input;

  // ── Validation ──────────────────────────────────────────────────────────
  if (!customer_name?.trim()) {
    return { success: false, error: "Customer name is required." };
  }

  const normalizedEmail = customer_email?.trim().toLowerCase() || null;

  if (!quote_data?.length) {
    return { success: false, error: "Quote must contain at least one item." };
  }

  if (!installer_id) {
    return { success: false, error: "Installer ID is required." };
  }

  // ── Resolve installer profile server-side (never trust client values) ──
  const { data: installerProfile, error: profileErr } = await supabase
    .from("profiles")
    .select("business_name, first_name, phone, email, accepting_new_leads")
    .eq("id", installer_id)
    .single();

  if (profileErr || !installerProfile) {
    console.error("[Quote] Installer profile lookup failed:", installer_id, profileErr);
    return { success: false, error: "Could not load installer profile." };
  }

  // ── Trial Job Cap — block new quotes when 3-job limit reached ──────
  // Server-side enforcement so it can't be bypassed via direct API call.
  const trialStatus = await checkProTrial(installer_id);
  if (trialStatus.jobCapReached && !trialStatus.trialExpired) {
    return { success: false, error: "Trial job limit reached. Subscribe to Pro to send unlimited quotes." };
  }
  if (trialStatus.softLocked) {
    return { success: false, error: "Trial has ended. Subscribe to Pro to send new quotes." };
  }

  try {
    // ── Service Area Check ────────────────────────────────────────────────
    // If a delivery ZIP is provided, check whether it's inside the
    // originating installer's area.  If not, hand off to a local installer.
    let effectiveInstallerId = installer_id;
    let effectiveBusinessName = installerProfile.business_name || installerProfile.first_name;
    let effectiveFirstName = installerProfile.first_name;
    let effectivePhone = installerProfile.phone;
    let effectiveEmail = installerProfile.email as string | null;
    let referringInstallerId: string | null = null;
    let referralStatus: ReferralStatus = "none";
    let referrerSoftLocked = false;
    let coveringInstallerName: string | undefined;
    let effectiveQuoteData = quote_data;
    let effectiveTotal = grand_total;

    // Keep the customer's full code ("M5V 2T6") for the address; every
    // matching/territory helper normalizes it to its key via postalKey().
    const deliveryZip = parsePostalCode(customer_zip || delivery_address?.zip)?.formatted;

    if (!deliveryZip) {
      return { success: false, error: INVALID_POSTAL_MESSAGE };
    }

    // Treat "not accepting new leads" exactly like an out-of-area handoff so
    // the same covering-installer logic and bounty flow kicks in for same-area
    // referrals (e.g. an installer who delegates all builds to another installer).
    const notAccepting = installerProfile.accepting_new_leads === false;
    const areaCheck = notAccepting ? { inArea: false } : await validateServiceArea(installer_id, deliveryZip);

    if (!areaCheck.inArea) {
      // Out of area (or installer not accepting) — try to find a covering installer
      const localResult = await rerouteToLocalInstaller(deliveryZip, installer_id);

      if (localResult.available && localResult.installer_id) {
        // ── Handoff: re-route to covering installer ──────────────────
        referringInstallerId = installer_id;
        effectiveInstallerId = localResult.installer_id;
        effectiveBusinessName = localResult.installer_name || "a local installer";
        coveringInstallerName = localResult.installer_name || "a local installer";
        referralStatus = "handed_off";

        // Check if referring installer is soft-locked (no bounty)
        const { data: refProfile } = await supabase
          .from("profiles")
          .select("pro_trial_ends_at, stripe_subscription_id")
          .eq("id", installer_id)
          .maybeSingle();
        if (refProfile?.pro_trial_ends_at && !refProfile.stripe_subscription_id) {
          if (new Date() >= new Date(refProfile.pro_trial_ends_at)) {
            referrerSoftLocked = true;
          }
        }

        // Fetch covering installer's profile for email details + pricing
        const { data: coveringProfile } = await supabase
          .from("profiles")
          .select("first_name, phone, pricing_config, email")
          .eq("id", effectiveInstallerId)
          .single();

        if (coveringProfile) {
          effectiveFirstName = (coveringProfile.first_name as string) || undefined;
          effectivePhone = (coveringProfile.phone as string) || undefined;
          effectiveEmail = (coveringProfile.email as string) || null;

          // ── Re-price with covering installer's rates ──────────────
          const coveringPricing = (coveringProfile.pricing_config as InstallerPricing) || undefined;
          const repriced = await repriceQuoteUnits(quote_data, coveringPricing);
          effectiveQuoteData = repriced.units;
          effectiveTotal = repriced.total;
        }
      } else {
        // ── No covering installer — waitlist path ────────────────────
        referralStatus = "waitlisted";

        // Record demand signal so the customer gets notified when an
        // installer covers their area
        if (normalizedEmail) {
          await recordWaitlistDemand({
            zip: deliveryZip,
            customerName: customer_name.trim(),
            customerEmail: normalizedEmail,
            customerPhone: customer_phone?.trim(),
            sourceInstallerId: installer_id,
            quoteData: quote_data,
          }).catch((err) => {
            console.error("[Quote] Waitlist demand recording failed (non-fatal):", err);
          });

          // Send the customer a waitlist confirmation email so they
          // know their build is saved and they'll be notified later
          await sendWaitlistCustomerConfirmation(normalizedEmail, {
            customerName: customer_name.trim(),
            installerBusinessName: effectiveBusinessName || "Your Installer",
            zip: deliveryZip,
            quoteData: quote_data as Array<{ desc?: string; cols?: number; rows?: number; price?: number }>,
            diyPlansUrl: diyPlansEmailUrl(quote_data, "waitlist_email"),
          }, await currencyForInstaller(installer_id)).catch((err) => {
            console.error("[Quote] Waitlist customer confirmation email failed (non-fatal):", err);
          });
        }

        return {
          success: true,
          referral_status: "waitlisted",
          email_sent: !!normalizedEmail,
          error: undefined,
        };
      }
    }

    // ── Load installer's cleanout services (for upsell in email) ──────────
    let cleanoutServices: Array<{ id: string; name: string; description: string; price: number }> = [];
    {
      const { data: installerProfile } = await supabase
        .from("profiles")
        .select("services_config")
        .eq("id", effectiveInstallerId)
        .single();

      if (installerProfile?.services_config && Array.isArray(installerProfile.services_config)) {
        cleanoutServices = (installerProfile.services_config as Array<{ id: string; name: string; description: string; price: number | null; enabled: boolean }>)
          .filter((s) => s.enabled && s.price && s.price > 0 && s.id.startsWith("cleanout_"))
          .map((s) => ({ id: s.id, name: s.name, description: s.description, price: s.price! }));
      }
    }

    // ── 1. Create or Find Customer ────────────────────────────────────────
    let customerId: string;

    // Repeat order from an earlier job: reuse that job's customer record,
    // but only when the signed-in installer owns the earlier job and the new
    // quote stays with them (customer rows are per-installer, so a handoff
    // to a covering installer must not inherit it).
    let repeatCustomerId: string | null = null;
    if (from_lead_id && effectiveInstallerId === installer_id) {
      const user = await getAuthenticatedUser();
      if (user?.id === installer_id) {
        const { data: sourceLead } = await supabase
          .from("leads")
          .select("customer_id, installer_id")
          .eq("id", from_lead_id)
          .maybeSingle();
        if (sourceLead?.installer_id === installer_id && sourceLead.customer_id) {
          repeatCustomerId = sourceLead.customer_id as string;
        }
      }
    }

    // If email provided, try to find existing customer by email + effective installer
    let existingCustomer = null;
    if (normalizedEmail) {
      const { data } = await supabase
        .from("customers")
        .select("id")
        .eq("email", normalizedEmail)
        .eq("installer_id", effectiveInstallerId)
        .single();
      existingCustomer = data;
    }

    if (repeatCustomerId) {
      customerId = repeatCustomerId;
      // Keep the record current with what the installer confirmed on this
      // quote. Email is only filled in, never overwritten — a different
      // address on the quote shouldn't silently repoint the customer — and
      // the backfill skips it if another customer row already owns it.
      await supabase
        .from("customers")
        .update({
          name: customer_name.trim(),
          phone: customer_phone?.trim() || null,
          address: customer_address?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", customerId);
      if (normalizedEmail) {
        const { backfillCustomerEmailIfMissing } = await import("@/app/actions/payments");
        await backfillCustomerEmailIfMissing({
          dbCustomerId: customerId,
          installerId: effectiveInstallerId,
          email: normalizedEmail,
        }).catch((err) => console.warn("[Quote] Repeat customer email backfill failed:", err));
      }
    } else if (existingCustomer) {
      customerId = existingCustomer.id;
      // Update customer info
      await supabase
        .from("customers")
        .update({
          name: customer_name.trim(),
          phone: customer_phone?.trim() || null,
          address: customer_address?.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", customerId);
    } else {
      // Create new customer
      const { data: newCustomer, error: customerError } = await supabase
        .from("customers")
        .insert({
          name: customer_name.trim(),
          email: normalizedEmail,
          phone: customer_phone?.trim() || null,
          address: customer_address?.trim() || null,
          installer_id: effectiveInstallerId,
          source: "quote",
        })
        .select("id")
        .single();

      if (customerError || !newCustomer) {
        console.error("[Quote] Customer create error:", customerError);
        return { success: false, error: "Failed to create customer record." };
      }
      customerId = newCustomer.id;
    }

    // ── 2. Calculate Totals Server-Side ─────────────────────────────────
    const serverBuildTotal = effectiveQuoteData.reduce((sum, unit) => sum + unit.price, 0);
    const serverIndoorTotal = effectiveQuoteData.reduce((sum, unit) =>
      sum + (unit.indoorDelivery && unit.indoorDeliveryFee ? unit.indoorDeliveryFee : 0), 0);
    const serverTotal = serverBuildTotal + serverIndoorTotal + (delivery_fee || 0);
    const finalTotal = serverTotal > 0 ? serverTotal : effectiveTotal;

    // Use the effective installer's custom deposit config (min 15% enforced by fee engine)
    const depositAmount = await getDepositAmount(finalTotal, effectiveInstallerId);

    // ── Validate discount code (if provided) ─────────────────────────
    let discountAmount = 0;
    if (discount_code?.trim()) {
      const discountResult = await validateDiscountCode(
        discount_code,
        effectiveInstallerId,
        finalTotal,
        { noDepositCap: true, unitCount: effectiveQuoteData.length }
      );
      if (discountResult.valid) {
        discountAmount = discountResult.discountAmount;
      }
    }

    // ── Estimated Sales Tax ─────────────────────────────────────────────
    // Derive state from the entered ZIP and compute tax at quote time.
    // Delivery fees and indoor delivery are tax-exempt (tracked separately).
    // Cleanout / custom_service items are also tax-exempt (labor).
    const hasServiceItem = effectiveQuoteData.some(
      (u) => u.toteType === "cleanout" || u.toteType === "custom_service"
    );
    const taxableAmount = hasServiceItem
      ? effectiveQuoteData
          .filter((u) => u.toteType !== "cleanout" && u.toteType !== "custom_service")
          .reduce((sum, u) => sum + (u.price || 0), 0)
      : serverBuildTotal;

    const taxQuote = await getEstimatedSalesTax(taxableAmount, deliveryZip, installer_id);

    const balanceDue = roundMoney(finalTotal - depositAmount - discountAmount + taxQuote.taxAmount);

    // ── Marketing-campaign attribution ────────────────────────────────────
    // A quote answering a request that came from a platform marketing email
    // is a network lead (15%), not the installer's own (3%). The request's
    // campaign link is read from the DB; the signed-in installer must own it
    // and the quote must stay with them (not handed off to a covering one).
    let campaignSendId: string | null = null;
    let campaignRequestIdToClose: string | null = null;
    if (effectiveInstallerId === installer_id) {
      const user = await getAuthenticatedUser();
      if (user?.id === installer_id) {
        if (quote_request_id) {
          const { data: reqRow } = await supabase
            .from("quote_requests")
            .select("installer_id, marketing_send_id, status")
            .eq("id", quote_request_id)
            .maybeSingle();
          if (
            reqRow?.installer_id === installer_id &&
            reqRow.status === "open" &&
            reqRow.marketing_send_id
          ) {
            campaignSendId = reqRow.marketing_send_id as string;
          }
        } else if (normalizedEmail) {
          // The installer built this quote from scratch rather than from the
          // request. If the same customer has an open campaign request with
          // them, it's still that order — attribute it and close the request.
          const { data: reqRow } = await supabase
            .from("quote_requests")
            .select("id, marketing_send_id")
            .eq("installer_id", installer_id)
            .eq("status", "open")
            .eq("customer_email", normalizedEmail)
            .not("marketing_send_id", "is", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (reqRow?.marketing_send_id) {
            campaignSendId = reqRow.marketing_send_id as string;
            campaignRequestIdToClose = reqRow.id as string;
          }
        }
      }
    }

    // ── 2b. Duplicate guard ───────────────────────────────────────────────
    // Same installer, same customer email, identical units + total, still
    // unpaid, sent in the last 24h → a double-tap or a re-send of an
    // unchanged quote. Return the existing lead instead of creating a second
    // one and emailing the customer the same quote again. (Editing a quote
    // goes through updateQuote, not here; a changed quote is a new one.)
    if (normalizedEmail) {
      const existing = await findDuplicateLead(supabase, {
        email: normalizedEmail,
        installerId: effectiveInstallerId,
        quoteData: effectiveQuoteData,
        total: finalTotal,
        statuses: ["pending_payment"],
        withinHours: 24,
      });
      if (existing) {
        console.log(`[Quote] Identical quote already sent to customer — reusing lead ${existing.id}, no email`);
        return {
          success: true,
          lead_id: existing.id,
          customer_id: customerId ?? undefined,
          email_sent: false,
          already_sent: true,
          referral_status: referralStatus,
          covering_installer_name: coveringInstallerName,
        };
      }
    }

    // ── 3. Create Lead Record ─────────────────────────────────────────────
    const { data: lead, error: leadError } = await supabase
      .from("leads")
      .insert({
        installer_id: effectiveInstallerId,
        customer_id: customerId,
        customer_name: customer_name.trim(),
        customer_email: normalizedEmail,
        customer_phone: customer_phone?.trim() || null,
        address: customer_address?.trim() || null,
        quote_data: effectiveQuoteData,
        estimated_price: finalTotal,
        deposit_amount: depositAmount,
        balance_due: balanceDue,
        source: campaignSendId ? "platform_campaign" : "installer_manual",
        marketing_send_id: campaignSendId,
        status: "pending_payment",
        deposit_paid: false,
        discount_code: discount_code?.toUpperCase() || null,
        discount_amount: discountAmount || 0,
        // Delivery / installation address
        delivery_address_line1: delivery_address?.line1 || null,
        delivery_address_line2: delivery_address?.line2 || null,
        delivery_address_city: delivery_address?.city || null,
        delivery_address_state: delivery_address?.state || null,
        delivery_address_zip: delivery_address?.zip || null,
        // Distance-based delivery fee (tax-exempt, included in estimated_price)
        delivery_fee: delivery_fee || 0,
        // Estimated sales tax (recomputed at /pay from customer's billing state)
        sales_tax_amount: taxQuote.taxAmount,
        billing_state: taxQuote.stateCode,
        // Network Referral Bounty tracking
        // Soft-locked installers (trial expired, active jobs in grace period)
        // don't earn new bounties — that's a paid-subscriber benefit.
        // Self-referral guard: rerouteToLocalInstaller already excludes the
        // originating installer, so this should never fire — it's here so a
        // change to that lookup can't quietly start paying installers a
        // bounty for handing a job to themselves.
        referring_installer_id:
          referringInstallerId === effectiveInstallerId ? null : referringInstallerId,
        bounty_status:
          referringInstallerId &&
          referringInstallerId !== effectiveInstallerId &&
          !referrerSoftLocked
            ? "pending"
            : "none",
      })
      .select("id")
      .single();

    if (leadError || !lead) {
      console.error("[Quote] Lead create error:", JSON.stringify(leadError));
      const detail = leadError?.message || leadError?.code || "Unknown DB error";
      return { success: false, error: `Failed to create quote: ${detail}` };
    }

    if (campaignRequestIdToClose) {
      await supabase
        .from("quote_requests")
        .update({ status: "quoted", quoted_lead_id: lead.id, updated_at: new Date().toISOString() })
        .eq("id", campaignRequestIdToClose)
        .eq("status", "open");
    }
    if (campaignSendId) {
      await markSendConverted(supabase, campaignSendId, lead.id).catch((err) =>
        console.error("[Quote] Failed to record campaign conversion:", err)
      );
    }

    // ── 4. Send Email ────────────────────────────────────────────────────
    // If handed off, the email comes FROM the covering installer, not the
    // originating installer.  The customer's experience is seamless — they
    // interact with the installer who will actually do the work.
    let emailSent = false;

    if (normalizedEmail) {
      const baseUrl = siteConfig.baseUrl;
      const checkoutUrl = `${baseUrl}/pay/${lead.id}`;

      const quoteItems = effectiveQuoteData.map((unit) => {
        let description = unit.desc || `${unit.cols}×${unit.rows} Storage Unit`;

        // Append addon summary if present
        const addons = unit.addons ?? [];
        if (addons.length > 0) {
          const addonCounts: Record<string, number> = {};
          for (const a of addons) {
            const label =
              a.type === "plywood_door" ? (a.target === "doors_on" ? "Plywood Doors (All Columns)" : "Plywood Door") :
              a.type === "side_panel" ? "Side Panel" :
              a.type === "hinge_concealed" ? "Blum Concealed Hinge" :
              a.type === "rail_removed" ? "Rail Removed" : a.type;
            addonCounts[label] = (addonCounts[label] ?? 0) + 1;
          }
          const parts = Object.entries(addonCounts).map(
            ([name, count]) => count > 1 ? `${count}× ${name}` : name
          );
          description += ` + ${parts.join(", ")}`;
        }

        return { description, price: unit.price };
      });

      const emailHtml = buildQuoteEmailTemplate({
        customerName: customer_name.trim(),
        businessName: effectiveBusinessName || "Your Installer",
        installerFirstName: effectiveFirstName || undefined,
        installerPhone: effectivePhone || undefined,
        quoteItems,
        totalPrice: finalTotal,
        depositAmount,
        checkoutUrl,
        cleanoutServices: cleanoutServices.length > 0 ? cleanoutServices : undefined,
        estimatedTax: taxQuote.stateCode && taxQuote.taxAmount > 0
          ? { amount: taxQuote.taxAmount, rate: taxQuote.taxRate, stateCode: taxQuote.stateCode }
          : null,
        deliveryFee: delivery_fee || 0,
        buildSnapshotUrl: build_snapshot_url || undefined,
      });

      const bizName = effectiveBusinessName || "Your Installer";
      const subjectTitle = project_title
        ? `Quote for ${customer_name.trim()} - ${project_title}`
        : `Your Custom Storage Quote from ${bizName}`;

      const emailResult = await sendTransactionalEmail({
        to: normalizedEmail,
        toName: customer_name.trim(),
        subject: subjectTitle,
        html: emailHtml,
        senderName: effectiveBusinessName || undefined,
        replyTo: effectiveEmail || undefined,
        // Money renders as CA$ for Canadian installers' jobs.
        currency: await currencyForInstaller(effectiveInstallerId),
      });

      if (!emailResult.success) {
        console.error("[Quote] Email send failed:", emailResult.error);
      }
      emailSent = emailResult.success;
    }

    // ── 5. Notify referrer (fire-and-forget) ─────────────────────────────
    if (referringInstallerId) {
      (async () => {
        try {
          const { data: referrer } = await supabase
            .from("profiles")
            .select("email, business_name, first_name")
            .eq("id", referringInstallerId)
            .single();

          if (referrer?.email) {
            const estimatedBounty = Math.max(
              roundMoney(depositAmount * 0.30),
              15
            );

            await sendReferralHandoffEmail(referrer.email, {
              referrerName: referrer.business_name || referrer.first_name || "Installer",
              customerCity: delivery_address?.city || null,
              customerState: delivery_address?.state || null,
              customerZip: delivery_address?.zip || null,
              localInstallerName: coveringInstallerName || null,
              estimatedBounty,
            }, await currencyForInstaller(effectiveInstallerId));
          }
        } catch (emailErr) {
          console.error("[Quote] Referral handoff email failed (non-fatal):", emailErr);
        }
      })();
    }

    return {
      success: true,
      lead_id: lead.id,
      customer_id: customerId,
      email_sent: emailSent,
      referral_status: referralStatus,
      covering_installer_name: coveringInstallerName,
    };
  } catch (err) {
    console.error("[Quote] Unexpected error:", err);
    return {
      success: false,
      error: "An unexpected error occurred. Please try again.",
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Re-price quote units using a different installer's pricing
// ═══════════════════════════════════════════════════════════════════════════

async function repriceQuoteUnits(
  units: QuoteUnit[],
  pricing?: InstallerPricing
): Promise<{ units: QuoteUnit[]; total: number }> {
  const repriced: QuoteUnit[] = [];

  for (const unit of units) {
    try {
      const result = await calculateBuild({
        cols: unit.cols,
        rows: unit.rows,
        toteModel: unit.toteType as "HDX" | "GM",
        toteColor: "black",
        unitType: "standard",
        orientation: "standard",
        addOns: {
          totes: unit.hasTotes,
          wheels: unit.hasWheels,
          top: unit.hasTop,
        },
        mode: "manual",
        installerPricing: pricing,
      });

      if (result.success) {
        repriced.push({
          ...unit,
          price: result.price,
          totalW: result.dimensions.totalW,
          totalH: result.dimensions.totalH,
        });
      } else {
        // Calculation failed — keep original price as fallback
        repriced.push(unit);
      }
    } catch {
      repriced.push(unit);
    }
  }

  const total = repriced.reduce((sum, u) => sum + u.price, 0);
  return { units: repriced, total };
}
