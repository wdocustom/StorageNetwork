"use client";

import { PRO_FREE_PROMO } from "@/config/pro-pricing";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDepositAmount } from "@/app/actions/fee-engine";
import { getSessionUser, getSupabaseBrowserClient } from "@/lib/supabase-browser";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { Box, CheckCircle2, ExternalLink, Loader2, Mail, MapPin, Navigation, AlertCircle, Pencil, Phone, X } from "lucide-react";
import JobTicket from "@/components/dashboard/JobTicket";
import StatusBadge from "@/components/ui/StatusBadge";
import { startTripNotify } from "@/app/actions/sms";
import { updateCustomerContact } from "@/app/actions/jobs";
import { maskName, maskEmail, maskPhone } from "@/lib/mask";
import Link from "next/link";
import { LEAD_COLUMNS, type InstallerTicketData, type SavedCard } from "./ticket-data";
import PageHeader from "@/components/dashboard/PageHeader";

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface LeadDetail {
  id: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  address: string | null;
  status: string;
  estimated_price: number | null;
  deposit_paid: boolean;
  deposit_amount: number | null;
  balance_due: number | null;
  payout_status: string | null;
  fee_status: string | null;
  photo_url: string | null;
  quote_data: QuoteUnit[] | null;
  created_at: string;
  scheduled_at: string | null;
  time_preference: string | null;
  installer_id: string | null;
  address_line1: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  delivery_address_line1: string | null;
  delivery_address_line2: string | null;
  delivery_address_city: string | null;
  delivery_address_state: string | null;
  delivery_address_zip: string | null;
  source: string | null;
  en_route_notified: boolean;
  sales_tax_amount: number | null;
  review_token: string | null;
  review_submitted: boolean;
  discount_code: string | null;
  discount_amount: number | null;
  stripe_payment_method_id: string | null;
  stripe_payment_method_brand: string | null;
  stripe_payment_method_last4: string | null;
  customer_id: string | null;
  /** Set when the customer designed this build in the DIY plans designer */
  plan_design: string | null;
  plan_design_name: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Job Ticket Page — Mobile-First Work Order
// ═══════════════════════════════════════════════════════════════════════════

// The page (page.tsx) loads the ticket on the server and hands it in;
// fetchLead only re-loads after an edit.
export default function JobTicketView({
  initialLead,
  initialSavedCard,
  installer,
  initialDeposit,
}: {
  initialLead: LeadDetail;
  initialSavedCard: SavedCard | null;
  installer: InstallerTicketData;
  initialDeposit: number;
}) {
  const leadId = initialLead.id;
  const supabase = getSupabaseBrowserClient();

  const [lead, setLead] = useState<LeadDetail | null>(initialLead);
  const [error, setError] = useState("");

  // Fallback saved card — from a PREVIOUS quote for the same customer, used
  // only when this lead has no saved card of its own. See migration 134.
  const [customerSavedCard, setCustomerSavedCard] = useState<SavedCard | null>(initialSavedCard);

  // Installer Stripe account for payment routing, inventory and prices
  const { stripeId: installerStripeId, inventory: installerInventory, materialPrices: installerMaterialPrices } = installer;

  // Deposit amount — computed server-side (black box)
  const [depositAmt, setDepositAmt] = useState(initialDeposit);

  // Start Trip SMS state
  const [tripSending, setTripSending] = useState(false);
  const [tripSent, setTripSent] = useState(!!initialLead.en_route_notified);
  const [tripError, setTripError] = useState("");

  // Customer contact editing popup
  const [showContactEdit, setShowContactEdit] = useState(false);
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [contactSaving, setContactSaving] = useState(false);

  const fetchLead = useCallback(async () => {
    const user = await getSessionUser(supabase);
    if (!user) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      return;
    }

    const { data, error: err } = await supabase
      .from("leads")
      .select(LEAD_COLUMNS)
      .eq("id", leadId)
      .eq("installer_id", user.id)
      .single();

    if (err || !data) {
      console.error("[JobTicket] Lead fetch error:", err);
      setError("Lead not found or access denied.");
      return;
    }

    const leadData = data as unknown as LeadDetail;
    setLead(leadData);
    setTripSent(!!leadData.en_route_notified);

    // This lead has no saved card of its own — check whether the same
    // customer saved one on a previous quote with this installer, so
    // "Charge Card on File" can still be offered here.
    if (!leadData.stripe_payment_method_id && leadData.customer_id) {
      const { data: customerRow } = await supabase
        .from("customers")
        .select("stripe_payment_method_id, stripe_payment_method_brand, stripe_payment_method_last4")
        .eq("id", leadData.customer_id)
        .maybeSingle();
      setCustomerSavedCard(
        customerRow?.stripe_payment_method_id
          ? { brand: customerRow.stripe_payment_method_brand, last4: customerRow.stripe_payment_method_last4 }
          : null,
      );
    } else {
      setCustomerSavedCard(null);
    }
  }, [supabase, leadId]);

  // Compute deposit from server (must be above early returns — rules of hooks)
  const totalPrice = lead?.estimated_price || 0;
  const depositLoaded = useRef(true); // the server computed it for the first render
  useEffect(() => {
    if (depositLoaded.current) {
      depositLoaded.current = false;
      return;
    }
    // Use the actual deposit stored on the lead (reflects custom installer rates
    // and actual Stripe charge). Only fall back to computed deposit if missing.
    if (lead?.deposit_amount && lead.deposit_amount > 0) {
      setDepositAmt(lead.deposit_amount);
    } else if (totalPrice > 0 && lead?.installer_id) {
      getDepositAmount(totalPrice, lead.installer_id).then(setDepositAmt);
    } else if (totalPrice > 0) {
      getDepositAmount(totalPrice).then(setDepositAmt);
    }
  }, [totalPrice, lead?.deposit_amount, lead?.installer_id]);

  async function handleStartTrip() {
    if (!lead?.installer_id || tripSent || tripSending) return;
    setTripSending(true);
    setTripError("");

    const result = await startTripNotify(lead.id, lead.installer_id);

    if (result.success) {
      setTripSent(true);
    } else {
      setTripError(result.error || "Failed to send notification.");
    }
    setTripSending(false);
  }

  function openContactEdit() {
    // Block editing for waitlisted leads — contact details are masked
    if (lead?.status === "waitlisted") return;
    setEditEmail(lead?.customer_email || "");
    setEditPhone(lead?.customer_phone || "");
    setShowContactEdit(true);
  }

  async function handleSaveContact() {
    setContactSaving(true);
    const result = await updateCustomerContact(leadId, {
      email: editEmail || null,
      phone: editPhone || null,
    });
    setContactSaving(false);
    if (result.success) {
      setShowContactEdit(false);
      fetchLead(); // refresh data
    }
  }

  // ── Loading / Error ───────────────────────────────────────────────────
  if (error || !lead) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4">
        <p className="mb-4 text-lg font-bold text-red-400">{error}</p>
        <Link
          href="/dashboard/leads"
          className="text-sm text-yellow-400 underline hover:text-yellow-300"
        >
          Back to Jobs
        </Link>
      </div>
    );
  }

  const balance = totalPrice - depositAmt;

  // ── Render ────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-950">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <PageHeader
        title="Job ticket"
        subtitle={`#${leadId.slice(0, 8)}`}
        back="/dashboard/leads"
        actions={<StatusBadge status={lead.status} depositPaid={lead.deposit_paid} />}
      />

      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {/* ── Customer Info ────────────────────────────────────────── */}
        {lead.status === "waitlisted" ? (
          /* Waitlisted lead — mask contact details, show upgrade CTA */
          <section className="rounded-xl border border-amber-500/30 bg-slate-900 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Waitlisted Customer
              </h2>
            </div>
            <p className="text-lg font-bold text-white">{maskName(lead.customer_name)}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-500">
              <Mail className="h-3 w-3 text-stone-600" />
              {lead.customer_email ? maskEmail(lead.customer_email) : "Hidden"}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-500">
              <Phone className="h-3 w-3 text-stone-600" />
              {lead.customer_phone ? maskPhone(lead.customer_phone) : "Hidden"}
            </p>

            <div className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-center">
              <p className="mb-2 text-xs font-semibold text-amber-300">
                {PRO_FREE_PROMO
                  ? "Pro is free right now — turn it on to unlock this customer's full details and accept the job."
                  : "Subscribe to Pro to unlock this customer's full details and accept the job."}
              </p>
              <Link
                href="/upgrade"
                className="inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300"
              >
                {PRO_FREE_PROMO ? "Get Pro Free & Unlock" : "Subscribe & Unlock"}
              </Link>
            </div>

            <p className="mt-3 text-xs text-stone-600">
              Submitted {new Date(lead.created_at).toLocaleDateString()}
            </p>
          </section>
        ) : (
          /* Normal lead — full contact info, editable */
          <section
            onClick={openContactEdit}
            className="cursor-pointer rounded-xl border border-slate-800 bg-slate-900 p-4 transition-colors hover:border-yellow-400/40"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Customer
              </h2>
              <Pencil className="h-3.5 w-3.5 text-stone-600" />
            </div>
            <p className="text-lg font-bold text-white">{lead.customer_name}</p>
            {lead.customer_email ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-400">
                <Mail className="h-3 w-3 text-stone-500" />
                {lead.customer_email}
              </p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-600 italic">
                <Mail className="h-3 w-3" />
                No email — tap to add
              </p>
            )}
            {lead.customer_phone ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-400">
                <Phone className="h-3 w-3 text-stone-500" />
                {lead.customer_phone}
              </p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-600 italic">
                <Phone className="h-3 w-3" />
                No phone — tap to add
              </p>
            )}
            {lead.address ? (
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(lead.address)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-yellow-400 hover:text-yellow-300"
              >
                <MapPin className="h-3 w-3" />
                {lead.address}
              </a>
            ) : lead.address_line1 ? (
              <div className="mt-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2">
                <p className="flex items-center gap-1 text-sm font-semibold text-white">
                  <MapPin className="h-3 w-3 text-yellow-400" />
                  {lead.address_line1}
                </p>
                <p className="text-xs text-stone-400">
                  {[lead.address_city, lead.address_state, lead.address_zip].filter(Boolean).join(", ")}
                </p>
              </div>
            ) : null}

            {/* Delivery / Installation Address */}
            {lead.delivery_address_line1 && (
              <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Delivery / Installation Address
                </p>
                <a
                  href={`https://maps.google.com/?q=${encodeURIComponent(
                    [lead.delivery_address_line1, lead.delivery_address_city, lead.delivery_address_state, lead.delivery_address_zip].filter(Boolean).join(", ")
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 text-sm font-semibold text-white hover:text-emerald-300"
                >
                  <Navigation className="h-3 w-3 text-emerald-400" />
                  {lead.delivery_address_line1}
                  {lead.delivery_address_line2 ? `, ${lead.delivery_address_line2}` : ""}
                </a>
                <p className="text-xs text-stone-400">
                  {[lead.delivery_address_city, lead.delivery_address_state, lead.delivery_address_zip].filter(Boolean).join(", ")}
                </p>
              </div>
            )}

            <p className="mt-2 text-xs text-stone-600">
              Submitted {new Date(lead.created_at).toLocaleDateString()}
            </p>
          </section>
        )}

        {/* ── Customer Contact Edit Modal ─────────────────────────────── */}
        {showContactEdit && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                  Edit Contact Info
                </h3>
                <button
                  onClick={() => setShowContactEdit(false)}
                  className="rounded-lg p-1 text-stone-500 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mb-4 text-sm font-semibold text-stone-300">
                {lead.customer_name}
              </p>

              {/* Email */}
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-500">
                Email
              </label>
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5">
                <Mail className="h-4 w-4 shrink-0 text-stone-500" />
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full bg-transparent text-sm text-white placeholder-stone-600 outline-none"
                />
              </div>

              {/* Phone */}
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-500">
                Phone
              </label>
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5">
                <Phone className="h-4 w-4 shrink-0 text-stone-500" />
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="(555) 123-4567"
                  className="w-full bg-transparent text-sm text-white placeholder-stone-600 outline-none"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button
                  onClick={() => setShowContactEdit(false)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-stone-400 transition-colors hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveContact}
                  disabled={contactSaving}
                  className="flex-1 rounded-lg bg-yellow-400 py-2.5 text-xs font-black uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300 disabled:opacity-50"
                >
                  {contactSaving ? (
                    <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                  ) : (
                    "Save"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Start Trip & Notify Customer — temporarily disabled ──────
        {lead.deposit_paid &&
          lead.status === "open" &&
          lead.customer_phone && (
          <section className="overflow-hidden rounded-xl border border-yellow-400/20 bg-gradient-to-r from-yellow-400/5 to-slate-900">
            <div className="p-4">
              {tripSent ? (
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-emerald-400">
                      Customer Notified
                    </p>
                    <p className="text-xs text-stone-500">
                      {lead.customer_name} received your en-route SMS.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    onClick={handleStartTrip}
                    disabled={tripSending}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3.5 text-sm font-black uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
                  >
                    {tripSending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Navigation className="h-4 w-4" />
                    )}
                    {tripSending
                      ? "Sending Notification..."
                      : "Start Trip & Notify Customer"}
                  </button>
                  <p className="mt-2 text-center text-[11px] text-stone-500">
                    Sends an SMS to {lead.customer_name} with your ETA, prep
                    instructions, and their remaining balance.
                  </p>
                </>
              )}

              {tripError && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                  <p className="text-xs font-medium text-red-400">
                    {tripError}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
        ── End disabled SMS section ── */}

        {/* ── Customer's own plan (lead came from the plans designer) ── */}
        {lead.plan_design && (
          <a
            href={`/plans/build?lead=${lead.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/5 p-4 transition hover:border-yellow-400/60"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10">
              <Box className="h-5 w-5 text-yellow-400" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-white">Customer&apos;s plan</span>
              <span className="block text-xs text-stone-400">
                The exact design {lead.status === "waitlisted" ? "they" : lead.customer_name.split(" ")[0] || "they"} built
                {lead.plan_design_name ? ` (${lead.plan_design_name})` : ""}: cut list, shopping list and PDF. The 3D build guide comes with a purchased plan.
              </span>
            </span>
            <ExternalLink className="h-4 w-4 shrink-0 text-stone-500" />
          </a>
        )}

        {/* ── Financial Breakdown (Materials / Collect / Profit) ──────── */}
        <JobTicket
          leadId={lead.id}
          totalPrice={totalPrice}
          depositAmount={depositAmt}
          depositPaid={lead.deposit_paid}
          payoutStatus={lead.payout_status}
          status={lead.status}
          photoUrl={lead.photo_url}
          quoteData={lead.quote_data}
          customerEmail={lead.status === "waitlisted" ? null : lead.customer_email}
          customerName={lead.status === "waitlisted" ? maskName(lead.customer_name) : lead.customer_name}
          customerPhone={lead.status === "waitlisted" ? null : lead.customer_phone}
          scheduledAt={lead.scheduled_at}
          timePreference={lead.time_preference}
          installerStripeId={installerStripeId}
          source={lead.source}
          inventory={installerInventory}
          customMaterialPrices={installerMaterialPrices}
          salesTaxAmount={lead.sales_tax_amount}
          addressState={lead.delivery_address_state || lead.address_state}
          installerId={lead.installer_id}
          reviewToken={lead.review_token}
          reviewSubmitted={lead.review_submitted}
          savedDiscountCode={lead.discount_code}
          savedDiscountAmount={lead.discount_amount}
          hasSavedCard={!!lead.stripe_payment_method_id || !!customerSavedCard}
          savedCardBrand={lead.stripe_payment_method_brand || customerSavedCard?.brand || null}
          savedCardLast4={lead.stripe_payment_method_last4 || customerSavedCard?.last4 || null}
          savedCardFromPreviousOrder={!lead.stripe_payment_method_id && !!customerSavedCard}
          onRefresh={fetchLead}
        />
      </main>
    </div>
  );
}
