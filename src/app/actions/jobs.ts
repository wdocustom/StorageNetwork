"use server";

import { PRO_FREE_PROMO } from "@/config/pro-pricing";
import { getServiceClient } from "@/lib/supabase-server";
import { sendInstallScheduledNotice } from "@/lib/email";
import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import type { MaterialConfig, MaterialPrices } from "@/utils/calculateMaterials";
import { updateInventoryAfterJob, getInstallerInventory } from "@/app/actions/inventory";
import type { MaterialPricingConfig } from "@/app/actions/material-pricing";
import { getAuthenticatedUser } from "@/lib/auth";
import { getDepositAmount } from "@/app/actions/fee-engine";
import { validateDiscountCode } from "@/app/actions/discount-codes";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { isSameInstallDate } from "@/utils/installDate";
import { requestQuoteUrl } from "@/lib/server/request-link";
import { roundMoney } from "@/utils/mathHelpers";
import { currencyForInstaller } from "@/lib/server/currency-lookup";
import { currencySymbol } from "@/lib/geo/currency";

const supabase = getServiceClient();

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

// ═══════════════════════════════════════════════════════════════════════════
// updateOperationalStatus — Pipeline state toggle from CRM cards
// Updates the installer-facing operational status independently of payment.
// ═══════════════════════════════════════════════════════════════════════════

export type OperationalStatus = "new" | "scheduled" | "completed";

const VALID_OP_STATUSES: OperationalStatus[] = ["new", "scheduled", "completed"];

export async function updateOperationalStatus(
  leadId: string,
  status: OperationalStatus
): Promise<{ success: boolean; error?: string }> {
  if (!leadId) return { success: false, error: "Lead ID is required." };
  if (!VALID_OP_STATUSES.includes(status)) {
    return { success: false, error: `Invalid status: ${status}` };
  }

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { error } = await supabase
    .from("leads")
    .update({
      operational_status: status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);

  if (error) {
    console.error("[OperationalStatus] DB error:", error);
    return { success: false, error: "Failed to update status." };
  }

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "job_status_update", { leadId, status });

  return { success: true };
}

/** Convert DB material_pricing_config to MaterialPrices for the calculator. */
function toMaterialPrices(mpc: MaterialPricingConfig | null | undefined): MaterialPrices | undefined {
  if (!mpc) return undefined;
  const p: Record<string, number> = {};
  if (mpc.lumber_2x4_8ft !== undefined) p.lumber_2x4_8ft = mpc.lumber_2x4_8ft;
  if (mpc.plywood_sheet !== undefined) p.plywood_sheet = mpc.plywood_sheet;
  if (mpc.tote !== undefined) p.tote = mpc.tote;
  if (mpc.wheels_4pk !== undefined) p.wheels_4pk = mpc.wheels_4pk;
  // Normalize custom screw packages to equivalent default-box-size price
  if (mpc.screw_1in) p.screw_1in_90ct = mpc.screw_1in.price / mpc.screw_1in.count * 90;
  if (mpc.screw_1_5_8in) p.screw_1_5_8in_158ct = mpc.screw_1_5_8in.price / mpc.screw_1_5_8in.count * 158;
  if (mpc.screw_3in) p.screw_3in_137ct = mpc.screw_3in.price / mpc.screw_3in.count * 137;
  return Object.keys(p).length > 0 ? (p as MaterialPrices) : undefined;
}

/**
 * Update material inventory after a job is completed.
 * Fetches the lead's quote_data, calculates raw material usage,
 * and adjusts the installer's running inventory.
 * Uses the installer's custom material pricing for accurate cost tracking.
 */
async function syncInventoryForLead(leadId: string) {
  try {
    const { data: lead } = await supabase
      .from("leads")
      .select("installer_id, quote_data")
      .eq("id", leadId)
      .single();

    if (!lead?.installer_id || !lead?.quote_data) return;

    const quoteData = lead.quote_data as MaterialConfig[];
    if (!Array.isArray(quoteData) || quoteData.length === 0) return;

    // Fetch current inventory AND custom pricing so the calculator uses accurate values
    const [currentInventory, pricingData] = await Promise.all([
      getInstallerInventory(lead.installer_id),
      supabase
        .from("profiles")
        .select("material_pricing_config")
        .eq("id", lead.installer_id)
        .single(),
    ]);

    const customPrices = toMaterialPrices(
      pricingData.data?.material_pricing_config as MaterialPricingConfig | null
    );

    const breakdown = await calculateMaterialCostServer(quoteData, customPrices, currentInventory);
    await updateInventoryAfterJob(lead.installer_id, breakdown.rawCounts);
  } catch (err) {
    // Non-blocking: inventory sync failure should never block job completion
    console.error("[Inventory] Sync failed for lead:", leadId, err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// completeJobWithProof — Upload proof sets status to payment_pending
// Does NOT set completed_at. Job stays "active" until paid.
// No auto-email — installer chooses how to collect payment.
// ═══════════════════════════════════════════════════════════════════════════

export async function completeJobWithProof(
  leadId: string,
  photoUrl: string,
  customerEmail: string | null,
  customerName: string,
  amountDue: number,
  paymentUrl?: string
) {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // 1. Update DB — mark proof uploaded, status = payment_pending
  await supabase
    .from("leads")
    .update({
      status: "payment_pending",
      photo_url: photoUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);

  // 2. Update material inventory (non-blocking)
  syncInventoryForLead(leadId);

  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// completeJob — Simple completion without requiring proof photo
// Sets status to payment_pending so installer can collect payment
// ═══════════════════════════════════════════════════════════════════════════

export async function completeJob(leadId: string) {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { error } = await supabase
    .from("leads")
    .update({
      status: "payment_pending",
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);

  if (error) {
    console.error("[CompleteJob] DB error:", error);
    return { success: false, error: "Failed to complete job." };
  }

  // Update material inventory (non-blocking)
  syncInventoryForLead(leadId);

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "job_completed", { leadId });

  console.log(`[CompleteJob] Lead ${leadId} marked as payment_pending (no photo required)`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// markJobPaidManual — Manual override for cash/venmo/check payments
// Moves job to "paid" status (goes to Past Jobs).
// ═══════════════════════════════════════════════════════════════════════════

export async function markJobPaidManual(
  leadId: string,
  method: string = "cash"
) {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // Status precondition: only allow marking paid from valid pre-paid states
  const { data: updated, error } = await supabase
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
    .in("status", ["payment_pending", "open", "pending_payment"])
    .select("id, customer_name, customer_email, estimated_price, deposit_amount, discount_amount, installer_id, quote_data")
    .maybeSingle();

  if (error) {
    console.error("[MarkPaidManual] DB error:", error);
    return { success: false, error: "Failed to update payment status." };
  }

  if (!updated) {
    return { success: false, error: "Job is not in a payable state. It may already be paid." };
  }

  console.log(`[MarkPaidManual] Lead ${leadId} marked paid via ${method}`);

  // Add-ons whose own deposit was never collected still owe their platform
  // fee; with no Stripe charge to take it from, it's invoiced instead.
  const { invoicePendingAddonFees } = await import("@/app/actions/payments");
  await invoicePendingAddonFees(leadId).catch((err: unknown) =>
    console.error("[MarkPaidManual] Add-on fee invoicing failed (non-fatal):", err)
  );

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "job_paid_manual", { leadId, method });

  // Fire-and-forget: send receipt/alert emails (same as webhook path)
  import("@/lib/email").then(async ({ sendJobReceipt, sendPaymentReceivedAlert, quoteDataToBookingUnits }) => {
    try {
      const balanceCollected = (updated.estimated_price || 0) - (updated.deposit_amount || 0) - (updated.discount_amount || 0);

      let installerName = "Your Installer";
      let installerEmail: string | null = null;

      if (updated.installer_id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("first_name, last_name, business_name")
          .eq("id", updated.installer_id)
          .single();
        if (profile) {
          installerName = profile.business_name || [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Your Installer";
        }
        const { data: authUser } = await supabase.auth.admin.getUserById(updated.installer_id);
        installerEmail = authUser?.user?.email || null;
      }

      const customerName = updated.customer_name ?? "Customer";

      if (updated.customer_email) {
        // Generate review token for this job
        const { ensureLeadReviewToken } = await import("@/lib/server/review-token");
        const { getAppUrl } = await import("@/lib/url-helper");
        const reviewToken = await ensureLeadReviewToken(leadId);
        const reviewUrl = reviewToken ? `${getAppUrl()}/review/${reviewToken}` : undefined;

        await sendJobReceipt(updated.customer_email, {
          customerName,
          installerName,
          totalAmount: updated.estimated_price ?? balanceCollected,
          depositPaid: updated.deposit_amount ?? 0,
          balanceCollected,
          jobDescription: "Storage unit installation",
          units: quoteDataToBookingUnits(updated.quote_data),
          completedDate: new Date().toISOString(),
          reviewUrl,
          requestQuoteUrl: requestQuoteUrl(leadId, "receipt"),
        }, await currencyForInstaller(updated.installer_id));
        console.log("[MarkPaidManual] Receipt email sent to customer");
      }

      if (installerEmail) {
        await sendPaymentReceivedAlert(installerEmail, {
          installerName,
          customerName,
          amountReceived: balanceCollected,
          jobTotal: updated.estimated_price ?? balanceCollected,
          leadId,
        }, await currencyForInstaller(updated.installer_id));
        console.log("[MarkPaidManual] Payment alert sent to installer:", installerEmail);
      }
    } catch (emailErr) {
      console.error("[MarkPaidManual] Email failed (non-fatal):", emailErr);
    }
  }).catch((err: unknown) => console.error("[MarkPaidManual] Email import failed:", err));

  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// writeInstallDate — Shared date write for scheduleJob / rescheduleJob
//
// DO NOT put a .or() filter on this UPDATE. PostgREST rejects it:
//
//   code 42703 — column leads.scheduled_at does not exist
//
// The `or=(...)` logic tree emits table-qualified column references that don't
// resolve against a mutation's target relation, so the whole statement fails
// even though the column plainly exists and every SELECT on it works. That is
// what broke manual scheduling: the conditional-UPDATE dedupe was written as
// `.or("scheduled_at.is.null,scheduled_at.neq.<date>")`, and from the day it
// shipped, every "Schedule Install Date" submit failed. Plain `.eq()` / `.is()`
// filters on a mutation are fine — the rest of this codebase uses them.
//
// So the dedupe is a compare-and-swap instead: read the current value, then
// guard the UPDATE on that exact value. Two concurrent submits can't both win,
// which is what keeps a double-click from sending two confirmation emails.
//
// "No row updated" is ambiguous on its own, so we re-read and only treat it as
// a duplicate when the stored date really is the requested one. Anything else
// is a failed write and is reported as such — it used to return success, and
// the installer saw the modal close with nothing saved.
// ═══════════════════════════════════════════════════════════════════════════

type InstallDateWrite =
  | { changed: true }
  | { changed: false }
  | { error: string };

const INSTALL_DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

async function writeInstallDate(
  leadId: string,
  date: string,
  label: string
): Promise<InstallDateWrite> {
  // The date is interpolated into a PostgREST filter below, so it has to be a
  // plain calendar date. Anything else is rejected here rather than becoming a
  // malformed filter that fails deep in the query.
  if (!INSTALL_DATE_FORMAT.test(date)) {
    console.error(`[${label}] Rejected install date "${date}" for lead ${leadId}`);
    return { error: "That install date isn't valid. Please pick a date." };
  }

  // Current value: both the duplicate check and the compare-and-swap guard.
  const { data: before, error: readError } = await supabase
    .from("leads")
    .select("scheduled_at")
    .eq("id", leadId)
    .maybeSingle();

  if (readError || !before) {
    console.error(`[${label}] Could not read lead ${leadId}:`, readError);
    return { error: "Couldn't save the install date. Please try again." };
  }

  if (isSameInstallDate(before.scheduled_at, date)) {
    console.log(`[${label}] scheduled_at already ${date} for lead ${leadId}, skipping email`);
    return { changed: false };
  }

  const target = supabase
    .from("leads")
    .update({ scheduled_at: date, updated_at: new Date().toISOString() })
    .eq("id", leadId);

  const { data: updated, error: updateError } = await (
    before.scheduled_at === null
      ? target.is("scheduled_at", null)
      : target.eq("scheduled_at", before.scheduled_at)
  )
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error(`[${label}] DB error writing scheduled_at:`, updateError);
    return { error: "Couldn't save the install date. Please try again." };
  }

  if (updated) return { changed: true };

  // Lost the compare-and-swap. If the writer that beat us stored the date we
  // wanted, this was a duplicate submit; anything else is a real failure.
  const { data: current } = await supabase
    .from("leads")
    .select("scheduled_at")
    .eq("id", leadId)
    .maybeSingle();

  if (current && isSameInstallDate(current.scheduled_at, date)) {
    console.log(`[${label}] scheduled_at already ${date} for lead ${leadId}, skipping email`);
    return { changed: false };
  }

  console.error(
    `[${label}] UPDATE matched no row for lead ${leadId}: wanted ${date}, ` +
    `read ${before.scheduled_at}, now ${current?.scheduled_at ?? "unreadable"}`
  );
  return { error: "Couldn't save the install date. Please try again." };
}

// ═══════════════════════════════════════════════════════════════════════════
// setJobDiscount — Apply / change / remove a discount on an unpaid job
//
// Lets the installer discount a job after the fact (e.g. a $100 goodwill
// adjustment on a deposited job). Either a discount code (validated
// server-side) or a flat dollar amount (no code). The discount is saved on
// the lead so every balance path — the emailed /payment/collect link,
// saved-card charge, and the webhook's balance_due — bills the reduced
// amount, not just the job ticket on screen. Amount 0 removes it.
// ═══════════════════════════════════════════════════════════════════════════

export async function setJobDiscount(
  leadId: string,
  input: { code: string } | { amount: number }
): Promise<{ success: boolean; discountAmount?: number; code?: string | null; error?: string }> {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase
    .from("leads")
    .select("installer_id, status, payout_status, estimated_price, deposit_amount, deposit_paid")
    .eq("id", leadId)
    .single();
  if (!lead) return { success: false, error: "Lead not found." };
  if (lead.status === "paid" || lead.payout_status === "paid") {
    return { success: false, error: "This job is already paid." };
  }

  // Discount can't exceed what's left of the build price (tax stays owed).
  const depositCredit = lead.deposit_paid ? Number(lead.deposit_amount) || 0 : 0;
  const maxDiscount = roundMoney((Number(lead.estimated_price) || 0) - depositCredit);

  let amount: number;
  let code: string | null = null;
  if ("code" in input) {
    const result = await validateDiscountCode(input.code, lead.installer_id, Number(lead.estimated_price) || 0, {
      noDepositCap: !lead.deposit_paid,
    });
    if (!result.valid) return { success: false, error: result.error || "Invalid code." };
    amount = result.discountAmount;
    code = result.code ?? input.code.trim().toUpperCase();
  } else {
    amount = roundMoney(Number(input.amount));
    if (!Number.isFinite(amount) || amount < 0) {
      return { success: false, error: "Enter a valid discount amount." };
    }
  }
  if (amount > maxDiscount) {
    return {
      success: false,
      error: `Discount can't be more than the remaining balance (${currencySymbol(await currencyForInstaller(lead.installer_id))}${maxDiscount.toFixed(2)}).`,
    };
  }

  const update: Record<string, unknown> = {
    discount_amount: amount > 0 ? amount : null,
    discount_code: amount > 0 ? code : null,
    updated_at: new Date().toISOString(),
  };
  if (lead.deposit_paid) {
    update.balance_due = roundMoney(maxDiscount - amount);
  }

  const { error } = await supabase.from("leads").update(update).eq("id", leadId);
  if (error) {
    console.error("[SetJobDiscount] DB error:", error);
    return { success: false, error: "Couldn't save the discount. Please try again." };
  }

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "job_discount_set", { leadId, amount, code });

  return { success: true, discountAmount: amount, code };
}

type LeadAddress = {
  address?: string | null;
  delivery_address_line1?: string | null;
  delivery_address_city?: string | null;
  delivery_address_state?: string | null;
} | null;

/** Where the install is, for the calendar invite in the date emails. */
function installAddress(lead: LeadAddress): string | undefined {
  if (!lead) return undefined;
  return (
    [lead.delivery_address_line1, lead.delivery_address_city, lead.delivery_address_state].filter(Boolean).join(", ") ||
    lead.address ||
    undefined
  );
}

/** The customer's morning/afternoon pick, if any (column is optional on older databases). */
async function leadTimePreference(leadId: string): Promise<string | null> {
  const { data } = await supabase.from("leads").select("time_preference").eq("id", leadId).maybeSingle();
  return (data?.time_preference as string | null) ?? null;
}

// ═══════════════════════════════════════════════════════════════════════════
// rescheduleJob — Update date + send reschedule email (replies go to installer)
// ═══════════════════════════════════════════════════════════════════════════

export async function rescheduleJob(
  leadId: string,
  newDate: string,
  customerEmail: string,
  customerName: string
) {
  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const write = await writeInstallDate(leadId, newDate, "Reschedule");
  if ("error" in write) return { success: false, error: write.error };
  if (!write.changed) return { success: true };

  if (customerEmail) {
    try {
      const { data: lead } = await supabase
        .from("leads")
        .select("installer_id, address, delivery_address_line1, delivery_address_city, delivery_address_state")
        .eq("id", leadId)
        .single();

      let installerEmail: string | undefined;
      let installerName: string | undefined;
      if (lead?.installer_id) {
        const [{ data: installerProfile }, { data: installerAuth }] = await Promise.all([
          supabase
            .from("profiles")
            .select("business_name, first_name, last_name")
            .eq("id", lead.installer_id)
            .single(),
          supabase.auth.admin.getUserById(lead.installer_id),
        ]);
        installerEmail = installerAuth?.user?.email || undefined;
        installerName =
          installerProfile?.business_name ||
          [installerProfile?.first_name, installerProfile?.last_name]
            .filter(Boolean)
            .join(" ") ||
          undefined;
      }

      await sendInstallScheduledNotice(customerEmail, {
        customerName,
        installerName,
        scheduledDate: newDate,
        replyTo: installerEmail,
        isReschedule: true,
        leadId,
        address: installAddress(lead),
        timePreference: await leadTimePreference(leadId),
      });
      console.log(
        "[Reschedule] Email sent to:",
        customerEmail,
        "| Reply-to:",
        installerEmail,
      );
    } catch (err) {
      console.error("[Reschedule] Email failed:", err);
    }
  }

  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// scheduleJob — Manually assign an install date to a job ticket
//
// Used when an installer sends a manual quote from /build and then confirms
// a date with the customer via email. Updates scheduled_at so the scheduler
// engine counts this slot toward daily capacity (prevents double-booking).
// ═══════════════════════════════════════════════════════════════════════════

export async function scheduleJob(
  leadId: string,
  date: string,
  customerEmail: string,
  customerName: string
): Promise<{ success: boolean; error?: string }> {
  if (!leadId || !date) {
    return { success: false, error: "Lead ID and date are required." };
  }

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const write = await writeInstallDate(leadId, date, "ScheduleJob");
  if ("error" in write) return { success: false, error: write.error };
  if (!write.changed) return { success: true };

  // Send confirmation email to customer (non-blocking)
  if (customerEmail) {
    try {
      const { data: lead } = await supabase
        .from("leads")
        .select("installer_id, address, delivery_address_line1, delivery_address_city, delivery_address_state")
        .eq("id", leadId)
        .single();

      let installerEmail: string | undefined;
      let installerName: string | undefined;
      if (lead?.installer_id) {
        const [{ data: installerProfile }, { data: installerAuth }] = await Promise.all([
          supabase
            .from("profiles")
            .select("business_name, first_name, last_name")
            .eq("id", lead.installer_id)
            .single(),
          supabase.auth.admin.getUserById(lead.installer_id),
        ]);
        installerEmail = installerAuth?.user?.email || undefined;
        installerName =
          installerProfile?.business_name ||
          [installerProfile?.first_name, installerProfile?.last_name]
            .filter(Boolean)
            .join(" ") ||
          undefined;
      }

      await sendInstallScheduledNotice(customerEmail, {
        customerName,
        installerName,
        scheduledDate: date,
        replyTo: installerEmail,
        leadId,
        address: installAddress(lead),
        timePreference: await leadTimePreference(leadId),
      });
      console.log(
        "[ScheduleJob] Confirmation email sent to:",
        customerEmail,
        "| Reply-to:",
        installerEmail,
      );
    } catch (err) {
      console.error("[ScheduleJob] Email failed:", err);
      // Non-blocking — scheduling succeeded even if email fails
    }
  }

  console.log(`[ScheduleJob] Lead ${leadId} scheduled for ${date}`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// deleteUnpaidQuote — Permanently delete an unpaid quote (pending_payment)
// Only works on leads that have never had a deposit paid.
// ═══════════════════════════════════════════════════════════════════════════

export async function deleteUnpaidQuote(
  leadId: string
): Promise<{ success: boolean; error?: string }> {
  if (!leadId) return { success: false, error: "Lead ID is required." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  // Safety check: only delete leads that are pending_payment and never had deposit paid
  const { data: lead } = await supabase
    .from("leads")
    .select("status, deposit_paid")
    .eq("id", leadId)
    .single();

  if (!lead) {
    return { success: false, error: "Quote not found." };
  }

  if (lead.deposit_paid) {
    return { success: false, error: "Cannot delete a quote that has a deposit paid." };
  }

  const deletableStatuses = ["pending_payment", "waitlisted", "expired"];
  if (!deletableStatuses.includes(lead.status)) {
    return { success: false, error: "Can only delete unpaid quotes." };
  }

  const { error } = await supabase
    .from("leads")
    .delete()
    .eq("id", leadId);

  if (error) {
    console.error("[DeleteUnpaidQuote] DB error:", error);
    return { success: false, error: "Failed to delete quote." };
  }

  console.log(`[DeleteUnpaidQuote] Lead ${leadId} deleted`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// updateCustomerContact — Update customer email/phone from the job ticket
// Updates both the leads table and the linked customers record.
// ═══════════════════════════════════════════════════════════════════════════

export async function updateCustomerContact(
  leadId: string,
  data: { email?: string | null; phone?: string | null }
): Promise<{ success: boolean; error?: string }> {
  if (!leadId) return { success: false, error: "Lead ID is required." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const normalizedEmail = data.email?.trim().toLowerCase() || null;
  const normalizedPhone = data.phone?.trim() || null;

  // Update the lead record
  const leadUpdate: Record<string, unknown> = {};
  if (data.email !== undefined) leadUpdate.customer_email = normalizedEmail;
  if (data.phone !== undefined) leadUpdate.customer_phone = normalizedPhone;

  const { error: leadError } = await supabase
    .from("leads")
    .update(leadUpdate)
    .eq("id", leadId);

  if (leadError) {
    console.error("[UpdateCustomerContact] Lead update error:", leadError);
    return { success: false, error: "Failed to update contact info." };
  }

  // Also update the linked customers record if one exists
  const { data: lead } = await supabase
    .from("leads")
    .select("customer_id")
    .eq("id", leadId)
    .single();

  if (lead?.customer_id) {
    const customerUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.email !== undefined) customerUpdate.email = normalizedEmail;
    if (data.phone !== undefined) customerUpdate.phone = normalizedPhone;

    await supabase
      .from("customers")
      .update(customerUpdate)
      .eq("id", lead.customer_id);
  }

  console.log(`[UpdateCustomerContact] Lead ${leadId} contact updated`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// fetchLeadForEdit — Fetch full lead data for the "Edit Quote" flow
// Requires authentication + lead ownership. Rejects paid quotes.
// ═══════════════════════════════════════════════════════════════════════════

export interface LeadForEdit {
  id: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  quote_data: QuoteUnit[];
  estimated_price: number;
  delivery_address_line1: string | null;
  delivery_address_line2: string | null;
  delivery_address_city: string | null;
  delivery_address_state: string | null;
  delivery_address_zip: string | null;
  delivery_fee: number | null;
  discount_code: string | null;
  deposit_paid: boolean;
  status: string;
}

export async function fetchLeadForEdit(
  leadId: string
): Promise<{ success: boolean; lead?: LeadForEdit; error?: string }> {
  if (!leadId) return { success: false, error: "Lead ID is required." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead, error } = await supabase
    .from("leads")
    .select("id, customer_name, customer_email, customer_phone, quote_data, estimated_price, delivery_address_line1, delivery_address_line2, delivery_address_city, delivery_address_state, delivery_address_zip, delivery_fee, discount_code, deposit_paid, status")
    .eq("id", leadId)
    .single();

  if (error || !lead) {
    return { success: false, error: "Quote not found." };
  }

  // A deposit-paid quote can still be edited, but only upward — each
  // increase becomes an add-on with its own deposit (see
  // addItemsAfterDeposit). A job that's paid in full is closed.
  if (lead.status === "paid") {
    return { success: false, error: "This job is already paid in full." };
  }

  return { success: true, lead: lead as LeadForEdit };
}

// ═══════════════════════════════════════════════════════════════════════════
// updateQuote — Modify an existing quote's items and totals. Before a
// deposit: free edit. After a deposit: increases only, via addItemsAfterDeposit.
// Recalculates deposit and balance. Customer pay link stays valid.
// ═══════════════════════════════════════════════════════════════════════════

export async function updateQuote(input: {
  leadId: string;
  quote_data: QuoteUnit[];
  grand_total: number;
  delivery_fee?: number;
  discount_code?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { leadId, quote_data, grand_total, delivery_fee, discount_code } = input;

  if (!leadId) return { success: false, error: "Lead ID is required." };
  if (!quote_data || quote_data.length === 0) return { success: false, error: "Quote must have at least one item." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase
    .from("leads")
    .select("deposit_paid, installer_id, status")
    .eq("id", leadId)
    .single();

  if (!lead) return { success: false, error: "Quote not found." };
  if (lead.deposit_paid) {
    // After a deposit, edits can only add — the increase is recorded as an
    // add-on with its own deposit and platform fee. Discount code and
    // delivery fee are locked in at deposit time.
    const { addItemsAfterDeposit } = await import("@/app/actions/payments");
    const result = await addItemsAfterDeposit({ leadId, quote_data });
    return { success: result.success, error: result.error };
  }

  // Editing a quote is how an installer resends/revives it — the customer's
  // pay link must work afterward. A quote that expired (7+ days unpaid) has
  // its status flipped to "expired" by the abandoned-cart cron, and
  // fetchPendingLead() refuses to resume anything but "pending_payment", so
  // without this reset the pay link stays dead no matter how many times the
  // installer edits it.
  const needsReactivation = lead.status === "expired";

  const depositAmount = await getDepositAmount(grand_total, lead.installer_id);
  const balanceDue = grand_total - depositAmount;

  let discountAmount: number | null = null;
  if (discount_code && lead.installer_id) {
    const discountResult = await validateDiscountCode(discount_code, lead.installer_id, grand_total);
    if (discountResult.valid && discountResult.discountAmount > 0) {
      discountAmount = discountResult.discountAmount;
    }
  }

  const { error: updateError } = await supabase
    .from("leads")
    .update({
      quote_data,
      estimated_price: grand_total,
      deposit_amount: depositAmount,
      balance_due: balanceDue,
      delivery_fee: delivery_fee ?? 0,
      discount_code: discount_code || null,
      discount_amount: discountAmount,
      updated_at: new Date().toISOString(),
      ...(needsReactivation ? { status: "pending_payment" } : {}),
    })
    .eq("id", leadId);

  if (updateError) {
    console.error("[UpdateQuote] DB error:", updateError);
    return { success: false, error: "Failed to update quote." };
  }

  const { logActivityInternal } = await import("@/app/actions/installer-activity");
  await logActivityInternal(auth.userId, "quote_updated", { leadId, grand_total });

  console.log(`[UpdateQuote] Lead ${leadId} updated — total: $${grand_total}, deposit: $${depositAmount}`);
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// fetchCustomerForNewQuote — start a NEW quote for a customer from one of
// their earlier jobs (Past Jobs, Job Ticket, Sales & Customers). Returns only
// the customer's contact + delivery details; the new quote starts empty.
// ═══════════════════════════════════════════════════════════════════════════

export interface RepeatCustomer {
  sourceLeadId: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  delivery_address_line1: string | null;
  delivery_address_line2: string | null;
  delivery_address_city: string | null;
  delivery_address_state: string | null;
  delivery_address_zip: string | null;
}

export async function fetchCustomerForNewQuote(
  leadId: string
): Promise<{ success: boolean; customer?: RepeatCustomer; error?: string }> {
  if (!leadId) return { success: false, error: "Lead ID is required." };

  const auth = await requireLeadOwnership(leadId);
  if ("error" in auth) return { success: false, error: auth.error };

  const { data: lead } = await supabase
    .from("leads")
    .select(
      "id, status, customer_name, customer_email, customer_phone, delivery_address_line1, delivery_address_line2, delivery_address_city, delivery_address_state, delivery_address_zip, address_line1, address_city, address_state, address_zip"
    )
    .eq("id", leadId)
    .single();

  if (!lead) return { success: false, error: "Job not found." };
  // Waitlisted leads hide the customer's details until the installer
  // subscribes — don't leak them through this path.
  if (lead.status === "waitlisted") {
    return {
      success: false,
      error: PRO_FREE_PROMO
        ? "Turn on Pro (free right now) to unlock this customer's details."
        : "Subscribe to unlock this customer's details.",
    };
  }

  // Prefer the delivery address; fall back to the billing/service address
  // older leads recorded instead.
  const hasDelivery = !!(lead.delivery_address_line1 || lead.delivery_address_zip);
  return {
    success: true,
    customer: {
      sourceLeadId: lead.id,
      customer_name: lead.customer_name || "",
      customer_email: lead.customer_email,
      customer_phone: lead.customer_phone,
      delivery_address_line1: hasDelivery ? lead.delivery_address_line1 : lead.address_line1,
      delivery_address_line2: hasDelivery ? lead.delivery_address_line2 : null,
      delivery_address_city: hasDelivery ? lead.delivery_address_city : lead.address_city,
      delivery_address_state: hasDelivery ? lead.delivery_address_state : lead.address_state,
      delivery_address_zip: hasDelivery ? lead.delivery_address_zip : lead.address_zip,
    },
  };
}
