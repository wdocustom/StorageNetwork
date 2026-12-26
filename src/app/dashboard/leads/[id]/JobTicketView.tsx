"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Job ticket: the installer's work order, in the order they need it.
//
//   what to do next → who and where → what to build → money → wrap-up
//
// The page (page.tsx) loads everything on the server; after a change the
// ticket asks it to load again (router.refresh), so there is one source for
// what's on screen. Shopping list and cut plan open full screen.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Box, Calendar, ChevronRight, Lock, Mail, MapPin, MessageSquare, Navigation, Phone, Scissors, ShoppingCart } from "lucide-react";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { PRO_FREE_PROMO } from "@/config/pro-pricing";
import { deleteUnpaidQuote } from "@/app/actions/jobs";
import PageHeader from "@/components/dashboard/PageHeader";
import PostDepositAddons from "@/components/dashboard/PostDepositAddons";
import { useCurrency } from "@/components/currency/CurrencyContext";
import CutPlan, { boardKeys } from "@/components/dashboard/job/CutPlan";
import FullView, { useView } from "@/components/dashboard/FullView";
import JobPhoto from "@/components/dashboard/job/JobPhoto";
import { ContactSheet, DateSheet } from "@/components/dashboard/job/JobSheets";
import MoneyCard from "@/components/dashboard/job/MoneyCard";
import NextStep from "@/components/dashboard/job/NextStep";
import { RackLabels, ReviewCard } from "@/components/dashboard/job/PaidExtras";
import PaySheet from "@/components/dashboard/job/PaySheet";
import ShoppingList, { chairsIn, shopKey } from "@/components/dashboard/job/ShoppingList";
import UnitList from "@/components/dashboard/job/UnitList";
import { Busy, Card, CopyButton, ErrorNote, OpenRow, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { useChecks } from "@/components/dashboard/job/useChecks";
import { computeBalanceDue } from "@/lib/lead-money";
import { jobStage, money, shortDate, stageLine, timeWord } from "@/lib/job-stage";
import { formatInstallDate, todayInstallDateKey } from "@/utils/installDate";
import type { SavedCard } from "./ticket-data";
import type { TicketExtras } from "./ticket-extras";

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
  partner_cut_cents?: number | null;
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
  viewed_at: string | null;
  view_count: number | null;
  last_step_reached: string | null;
  paid_at: string | null;
}

const VIEWS = ["shopping", "cuts"] as const;
const DELETABLE = ["pending_payment", "waitlisted", "expired"];

function cardName(card: SavedCard): string {
  if (!card.last4) return "saved card";
  const brand = card.brand ? card.brand[0].toUpperCase() + card.brand.slice(1).replace(/_/g, " ") : "card";
  return `${brand} ending ${card.last4}`;
}

export default function JobTicketView({
  lead,
  savedCard,
  savedCardFromPreviousOrder,
  stripeReady,
  deposit,
  extras,
  serverToday,
}: {
  lead: LeadDetail;
  savedCard: SavedCard | null;
  savedCardFromPreviousOrder: boolean;
  stripeReady: boolean;
  deposit: number;
  extras: TicketExtras;
  serverToday: string;
}) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  const { currency } = useCurrency();
  const fmt = useCallback((n: number) => money(n, currency), [currency]);

  // The server's date first so the page matches, then the installer's own
  const [today, setToday] = useState(serverToday);
  useEffect(() => setToday(todayInstallDateKey()), []);

  const [sheet, setSheet] = useState<"pay" | "date" | "contact" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const { view, open, close } = useView(VIEWS);
  const { checks, toggle } = useChecks(lead.id);

  const stage = jobStage(lead, today);
  const paid = stage === "paid";
  const units = lead.quote_data ?? [];
  const first = lead.customer_name.split(" ")[0] || "The customer";
  const due = Math.max(0, computeBalanceDue(lead));
  const plan = extras.plan;

  // ── A card charge is recorded a few seconds after it goes through ─────
  const paidKey = `${lead.status}:${lead.deposit_paid}`;
  const keyAtCharge = useRef(paidKey);
  useEffect(() => {
    if (!clearing) return;
    if (keyAtCharge.current !== paidKey) return setClearing(false);
    const timers = [1500, 4000, 8000, 15000, 30000].map((ms) => setTimeout(refresh, ms));
    timers.push(setTimeout(() => setClearing(false), 45000));
    return () => timers.forEach(clearTimeout);
  }, [clearing, paidKey, refresh]);

  // ── The card page is open in another tab: look again when they're back ─
  const away = useRef(false);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible" && away.current) refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  if (stage === "waitlisted") return <Waitlisted lead={lead} />;

  const buy = plan?.shopping.filter((i) => !i.covered) ?? [];
  const bought = buy.filter((i) => checks[shopKey(i.name)]).length;
  const boards = plan ? boardKeys(plan) : [];
  const cut = boards.filter((k) => checks[k]).length;
  const chairs = chairsIn(units);
  const hasShopping = !!plan && (plan.shopping.length > 0 || plan.overhead.length > 0 || chairs.total > 0);

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title={lead.customer_name || "Customer"} subtitle={stageLine(lead, today)} back="/dashboard/leads" />

      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <NextStep
          lead={lead}
          stage={stage}
          due={due}
          fmt={fmt}
          tracking={extras.tracking}
          clearing={clearing}
          onPay={() => setSheet("pay")}
          onDate={() => setSheet("date")}
          onRefresh={refresh}
        />

        {paid && (
          <>
            <ReviewCard leadId={lead.id} customerName={lead.customer_name} customerEmail={lead.customer_email} token={lead.review_token} submitted={lead.review_submitted} />
            <Link href={`/dashboard/build?from=${lead.id}`} className={secondaryBtn}>
              New quote for {first}
            </Link>
          </>
        )}

        <CustomerCard lead={lead} open={!paid && stage !== "closed"} trackUrl={extras.tracking?.trackUrl ?? null} viewedAt={extras.tracking?.viewedAt ?? null} onDate={() => setSheet("date")} onContact={() => setSheet("contact")} />

        {/* ── What to build ─────────────────────────────────────── */}
        <section className="overflow-hidden rounded-2xl bg-slate-900">
          <div className="p-4 pb-2">
            <div className="flex min-h-8 items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-white">{units.length > 1 ? `The build, ${units.length} pieces` : "The build"}</h2>
              {!paid && stage !== "closed" && (
                <Link href={`/dashboard/build?edit=${lead.id}`} className={`${quietBtn} -my-2 flex shrink-0 items-center`}>
                  {lead.deposit_paid ? "Add items" : "Edit quote"}
                </Link>
              )}
            </div>
            {units.length > 0 ? <UnitList units={units} fmt={fmt} /> : <p className="pb-2 text-slate-300">No items on this job.</p>}
          </div>
          <div className="divide-y divide-slate-800 border-t border-slate-800">
            {lead.plan_design && (
              <a href={`/plans/build?lead=${lead.id}`} target="_blank" rel="noopener noreferrer" className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60">
                <Box className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-white">{first}&apos;s own design</span>
                  <span className="block text-sm text-slate-400">{lead.plan_design_name ? `${lead.plan_design_name}, ` : ""}with its cut list, shopping list and PDF</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
              </a>
            )}
            {hasShopping && (
              <OpenRow
                icon={ShoppingCart}
                title="Shopping list"
                detail={
                  buy.length === 0
                    ? plan!.shopping.length > 0 ? "Your stock covers it" : "Materials for this job"
                    : bought === buy.length
                      ? "Everything's bought"
                      : bought > 0
                        ? `${bought} of ${buy.length} bought`
                        : `${buy.length} ${buy.length === 1 ? "thing" : "things"} to buy, about ${fmt(Math.round(plan!.materialCost))}`
                }
                tone={buy.length > 0 && bought === buy.length ? "done" : undefined}
                onClick={() => open("shopping")}
              />
            )}
            {boards.length > 0 && (
              <OpenRow
                icon={Scissors}
                title="Cut plan"
                detail={
                  cut === boards.length
                    ? "Every board is cut"
                    : cut > 0
                      ? `${cut} of ${boards.length} boards cut`
                      : `${boards.length} ${boards.length === 1 ? "board" : "boards"} to cut${plan!.cuts.length > 1 ? ` for ${plan!.cuts.length} modules` : ""}`
                }
                tone={cut === boards.length ? "done" : undefined}
                onClick={() => open("cuts")}
              />
            )}
            {!lead.deposit_paid && units.length > 0 && (
              <p className="flex min-h-16 items-center gap-3 px-4 py-2.5">
                <Lock className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
                <span>
                  <span className="block font-bold text-slate-300">Shopping list and cut plan</span>
                  <span className="block text-sm text-slate-400">These open once the deposit is paid.</span>
                </span>
              </p>
            )}
          </div>
        </section>

        <PostDepositAddons
          leadId={lead.id}
          addons={extras.addons}
          customerEmail={lead.customer_email}
          savedCard={savedCard && cardName(savedCard)}
          isPaid={paid}
          fmt={fmt}
          onRefresh={refresh}
        />

        <MoneyCard lead={lead} extras={extras} due={due} deposit={deposit} paid={paid} canDiscount={!paid && stage !== "closed"} fmt={fmt} onRefresh={refresh} />

        {paid && <RackLabels leadId={lead.id} customerName={lead.customer_name} customerEmail={lead.customer_email} installerId={lead.installer_id} units={units} />}

        {(paid || stage === "payment" || stage === "today" || stage === "overdue" || lead.photo_url) && <JobPhoto leadId={lead.id} photoUrl={lead.photo_url} onSaved={refresh} />}

        <Footer lead={lead} first={first} showNewQuote={lead.deposit_paid && !paid} />
      </main>

      {view === "shopping" && plan && (
        <FullView title="Shopping list" subtitle={lead.customer_name} onClose={close}>
          <ShoppingList plan={plan} units={units} checks={checks} toggle={toggle} currency={currency} />
        </FullView>
      )}
      {view === "cuts" && plan && (
        <FullView title="Cut plan" subtitle={lead.customer_name} onClose={close}>
          <CutPlan plan={plan} checks={checks} toggle={toggle} />
        </FullView>
      )}

      <PaySheet
        isOpen={sheet === "pay"}
        onClose={() => setSheet(null)}
        leadId={lead.id}
        customerName={lead.customer_name}
        customerEmail={lead.customer_email}
        due={due}
        deposit={stage === "quote" && deposit > 0 && deposit < due ? deposit : null}
        savedCard={savedCard && cardName(savedCard)}
        savedCardFromPreviousOrder={savedCardFromPreviousOrder}
        stripeReady={stripeReady}
        askInstalled={lead.deposit_paid && stage !== "payment"}
        installedDefault={stage !== "scheduled"}
        fmt={fmt}
        onAway={() => (away.current = true)}
        onDone={(message, isClearing) => {
          setSheet(null);
          setToast(message);
          if (isClearing) {
            keyAtCharge.current = paidKey;
            setClearing(true);
          }
          refresh();
        }}
      />
      <DateSheet
        isOpen={sheet === "date"}
        onClose={() => setSheet(null)}
        leadId={lead.id}
        scheduledAt={lead.scheduled_at}
        customerName={lead.customer_name}
        customerEmail={lead.customer_email}
        onSaved={() => {
          setToast("Install date saved.");
          refresh();
        }}
      />
      <ContactSheet
        isOpen={sheet === "contact"}
        onClose={() => setSheet(null)}
        leadId={lead.id}
        customerName={lead.customer_name}
        email={lead.customer_email}
        phone={lead.customer_phone}
        onSaved={() => {
          setToast("Saved.");
          refresh();
        }}
      />

      {toast && !sheet && (
        <p role="status" className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md rounded-xl bg-emerald-400 px-4 py-3 text-center font-bold text-slate-950 lg:bottom-6">
          {toast}
        </p>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Who, when and where
// ═══════════════════════════════════════════════════════════════════════════

const contactBtn =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-800 text-sm font-bold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

function CustomerCard({
  lead,
  open,
  trackUrl,
  viewedAt,
  onDate,
  onContact,
}: {
  lead: LeadDetail;
  /** The job isn't finished: the date can change, the customer is following along */
  open: boolean;
  trackUrl: string | null;
  viewedAt: string | null;
  onDate: () => void;
  onContact: () => void;
}) {
  const delivery = [lead.delivery_address_line1, lead.delivery_address_line2, lead.delivery_address_city, lead.delivery_address_state, lead.delivery_address_zip].filter(Boolean).join(", ");
  const billing = lead.address || [lead.address_line1, lead.address_city, lead.address_state, lead.address_zip].filter(Boolean).join(", ");
  const hasDelivery = !!lead.delivery_address_line1;
  const where = hasDelivery ? delivery : billing;
  // A city or ZIP alone isn't somewhere to drive to
  const map = where && (hasDelivery || lead.address || lead.address_line1) ? `https://maps.google.com/?q=${encodeURIComponent(where)}` : null;

  return (
    <Card
      title={open ? "Customer" : lead.customer_name}
      action={
        <button type="button" onClick={onContact} className={quietBtn}>
          Edit contact
        </button>
      }
    >
      <div className="flex gap-2">
        {lead.customer_phone ? (
          <>
            <a href={`tel:${lead.customer_phone}`} className={contactBtn}>
              <Phone className="h-5 w-5 text-yellow-400" aria-hidden /> Call
            </a>
            <a href={`sms:${lead.customer_phone}`} className={contactBtn}>
              <MessageSquare className="h-5 w-5 text-yellow-400" aria-hidden /> Text
            </a>
          </>
        ) : (
          <button type="button" onClick={onContact} className={contactBtn}>
            <Phone className="h-5 w-5 text-yellow-400" aria-hidden /> Add a phone
          </button>
        )}
        {lead.customer_email && !lead.customer_phone && (
          <a href={`mailto:${lead.customer_email}`} className={contactBtn}>
            <Mail className="h-5 w-5 text-yellow-400" aria-hidden /> Email
          </a>
        )}
        {map && (
          <a href={map} target="_blank" rel="noopener noreferrer" className={contactBtn}>
            <Navigation className="h-5 w-5 text-yellow-400" aria-hidden /> Directions
          </a>
        )}
      </div>

      <ul className="mt-3 space-y-1 text-slate-200">
        {/* A quote's date is picked by the customer when they book */}
        {(lead.scheduled_at || (open && (lead.deposit_paid || lead.status === "payment_pending"))) && (
          <li className="flex min-h-11 items-center gap-3">
            <Calendar className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
            <span className="flex-1">
              {lead.scheduled_at ? `${formatInstallDate(lead.scheduled_at, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}${timeWord(lead.time_preference)}` : "No install date"}
            </span>
            {open && (
              <button type="button" onClick={onDate} className={quietBtn}>
                {lead.scheduled_at ? "Change" : "Pick a date"}
              </button>
            )}
          </li>
        )}
        {where && (
          <li className="flex min-h-11 items-center gap-3">
            <MapPin className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
            <span className="min-w-0 flex-1 py-1.5">
              {where}
              {hasDelivery && billing && billing !== delivery && <span className="block text-sm text-slate-400">Billing: {billing}</span>}
            </span>
          </li>
        )}
        {lead.customer_phone && (
          <li className="flex min-h-11 items-center gap-3">
            <Phone className="h-5 w-5 shrink-0 text-slate-500" aria-hidden /> {lead.customer_phone}
          </li>
        )}
        <li className="flex min-h-11 items-center gap-3">
          <Mail className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
          {lead.customer_email ? <span className="min-w-0 break-words">{lead.customer_email}</span> : <span className="text-slate-400">No email, so no receipts or reminders</span>}
        </li>
      </ul>

      {open && trackUrl && (
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-800 pt-2">
          <p className="text-sm text-slate-400" suppressHydrationWarning>
            {viewedAt ? `Opened their tracking page ${shortDate(viewedAt)}` : "Hasn't opened their tracking page"}
          </p>
          <CopyButton text={trackUrl} label="Copy tracking link" className={`${quietBtn} shrink-0`} />
        </div>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// The small print, and deleting a quote
// ═══════════════════════════════════════════════════════════════════════════

function Footer({ lead, first, showNewQuote }: { lead: LeadDetail; first: string; showNewQuote: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const own = lead.source === "partner_link" || lead.source === "installer_manual";

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const r = await deleteUnpaidQuote(lead.id);
      if (r.success) {
        window.location.href = "/dashboard/leads?tab=unpaid";
        return;
      }
      setError(r.error || "Couldn't delete the quote. Please try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <footer className="space-y-3 pb-4 pt-1">
      {showNewQuote && (
        <Link href={`/dashboard/build?from=${lead.id}`} className={secondaryBtn}>
          New quote for {first}
        </Link>
      )}
      <p className="px-1 text-sm text-slate-500" suppressHydrationWarning>
        {own ? "Your own customer" : "From the network"}, added {shortDate(lead.created_at)}. Job {lead.id.slice(0, 8)}.
      </p>
      {!lead.deposit_paid && DELETABLE.includes(lead.status) &&
        (confirm ? (
          <div className="space-y-2.5 rounded-2xl bg-slate-900 p-4">
            <p className="font-bold text-white">Delete this quote for good?</p>
            <p className="text-slate-300">{first}&apos;s link stops working. This can&apos;t be undone.</p>
            <ErrorNote>{error}</ErrorNote>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setConfirm(false)} className={secondaryBtn}>
                Keep it
              </button>
              <button type="button" onClick={remove} disabled={busy} className={`${secondaryBtn} !bg-red-500 hover:!bg-red-400`}>
                <Busy on={busy}>Delete</Busy>
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="min-h-11 px-1 text-sm font-semibold text-red-400 hover:text-red-300">
            Delete this quote
          </button>
        ))}
    </footer>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Waitlisted: the server sends the customer's details masked until Pro is on
// ═══════════════════════════════════════════════════════════════════════════

function Waitlisted({ lead }: { lead: LeadDetail }) {
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title={lead.customer_name} subtitle="On your waitlist" back="/dashboard/leads" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <Card title="Someone wants to hire you">
          <p className="text-slate-300">
            {PRO_FREE_PROMO ? "Pro is free right now. Turn it on to see their details and take the job." : "Subscribe to Pro to see their details and take the job."}
          </p>
          <ul className="my-4 space-y-2 text-slate-300">
            <li className="flex items-center gap-3">
              <Mail className="h-5 w-5 text-slate-500" aria-hidden /> {lead.customer_email || "Hidden"}
            </li>
            <li className="flex items-center gap-3">
              <Phone className="h-5 w-5 text-slate-500" aria-hidden /> {lead.customer_phone || "Hidden"}
            </li>
          </ul>
          <Link href="/upgrade" className={primaryBtn}>
            {PRO_FREE_PROMO ? "Turn on Pro, free" : "Subscribe and unlock"}
          </Link>
        </Card>
        {(lead.quote_data ?? []).length > 0 && (
          <Card title="What they want">
            <UnitList units={lead.quote_data!} fmt={(n) => money(n)} />
          </Card>
        )}
        <Footer lead={lead} first="The customer" showNewQuote={false} />
      </main>
    </div>
  );
}
