"use client";

import { useCallback, useMemo, useState } from "react";
import { getSessionUser, getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { Briefcase, ChevronRight, Plus, Loader2, Trash2, PenLine, Link as LinkIcon, UserPlus, Inbox, Mail, Phone } from "lucide-react";
import { deleteUnpaidQuote } from "@/app/actions/jobs";
import {
  listQuoteRequests,
  dismissQuoteRequest,
  type QuoteRequestItem,
} from "@/app/actions/quote-requests";
import StatusBadge from "@/components/ui/StatusBadge";
import { maskName } from "@/lib/mask";
import { formatInstallDate } from "@/utils/installDate";
import Link from "next/link";
import { JOB_COLUMNS, JOBS_EXCLUDED, JOBS_OR, UNPAID_COLUMNS, unpaidOr } from "./queries";
import { logActivityClient } from "@/lib/activity-client";
import PageHeader from "@/components/dashboard/PageHeader";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
// TODO: Re-enable calendar after fixing re-render issues
// import JobCalendar from "@/components/calendar/JobCalendar";

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface LeadItem {
  id: string;
  customer_name: string;
  customer_email: string | null;
  address: string | null;
  status: string;
  source: string;
  estimated_price: number | null;
  deposit_paid: boolean;
  balance_due: number | null;
  created_at: string;
  scheduled_at: string | null;
  viewed_at: string | null;
  view_count: number | null;
  last_step_reached: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Jobs / Leads List — Unified view of all active jobs
// ═══════════════════════════════════════════════════════════════════════════

export type TabKey = "active" | "past" | "unpaid" | "requests";

// Group jobs by scheduled date
function groupByDate(jobs: LeadItem[]): Record<string, LeadItem[]> {
  const groups: Record<string, LeadItem[]> = {};
  const unscheduled: LeadItem[] = [];

  for (const job of jobs) {
    if (job.scheduled_at) {
      const dateStr = formatInstallDate(job.scheduled_at, {
        weekday: "long",
        month: "numeric",
        day: "numeric",
        year: "numeric",
      });
      if (!groups[dateStr]) groups[dateStr] = [];
      groups[dateStr].push(job);
    } else {
      unscheduled.push(job);
    }
  }

  // Sort groups by actual date (soonest first)
  const sorted: Record<string, LeadItem[]> = {};
  const entries = Object.entries(groups).sort((a, b) => {
    const dateA = a[1][0]?.scheduled_at ?? "";
    const dateB = b[1][0]?.scheduled_at ?? "";
    return dateA.localeCompare(dateB);
  });
  for (const [key, val] of entries) sorted[key] = val;

  if (unscheduled.length > 0) {
    sorted["Unscheduled"] = unscheduled;
  }

  return sorted;
}

// The page (page.tsx) loads everything on the server and hands it in; the
// fetchers below only re-load after an edit (delete quote, dismiss request).
export default function JobsView({
  initialLeads,
  initialUnpaid,
  initialRequests,
  initialTab,
}: {
  initialLeads: LeadItem[];
  initialUnpaid: LeadItem[];
  initialRequests: QuoteRequestItem[];
  initialTab: TabKey;
}) {
  const supabase = getSupabaseBrowserClient();
  const [leads, setLeads] = useState<LeadItem[]>(initialLeads);
  const [unpaidLeads, setUnpaidLeads] = useState<LeadItem[]>(initialUnpaid);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [requests, setRequests] = useState<QuoteRequestItem[]>(initialRequests);

  const fetchRequests = useCallback(async () => {
    const r = await listQuoteRequests();
    if (r.success) setRequests(r.requests || []);
  }, []);

  const fetchLeads = useCallback(async () => {
    const user = await getSessionUser(supabase);
    if (!user) {
      window.location.href = "/login";
      return;
    }

    const [{ data }, { data: unpaid }] = await Promise.all([
      supabase
        .from("leads")
        .select(JOB_COLUMNS)
        .eq("installer_id", user.id)
        .or(JOBS_OR)
        .not("status", "in", JOBS_EXCLUDED)
        .order("created_at", { ascending: false }),
      supabase
        .from("leads")
        .select(UNPAID_COLUMNS)
        .eq("installer_id", user.id)
        .eq("deposit_paid", false)
        .or(unpaidOr())
        .order("created_at", { ascending: false }),
    ]);

    if (data) setLeads(data as LeadItem[]);
    if (unpaid) setUnpaidLeads(unpaid as LeadItem[]);
  }, [supabase]);

  // Memoize filtered leads - must be BEFORE any early returns (rules of hooks)
  const activeLeads = useMemo(
    () => leads.filter((l) => !["paid", "archived"].includes(l.status)),
    [leads]
  );
  const pastLeads = useMemo(
    () => leads.filter((l) => l.status === "paid" || l.status === "completed"),
    [leads]
  );
  const filtered = tab === "active" ? activeLeads : tab === "past" ? pastLeads : unpaidLeads;
  const grouped = useMemo(
    () => (tab === "active" ? groupByDate(filtered) : null),
    [tab, filtered]
  );

  return (
    <div className="min-h-screen bg-slate-950">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <PageHeader
        title="Jobs"
        sticky={false}
        actions={
          <Link href="/dashboard/build" className="flex min-h-10 items-center gap-1.5 rounded-xl bg-yellow-400 px-3.5 text-sm font-bold text-slate-950 hover:bg-yellow-300">
            <Plus className="h-4 w-4" aria-hidden /> New quote
          </Link>
        }
      />

      {/* ── Tabs ──────────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl">
          {(
            [
              ["active", "Active", activeLeads.length],
              ["unpaid", "Quotes", unpaidLeads.length],
              ["requests", "Requests", requests.length],
              ["past", "Past", pastLeads.length],
            ] as [TabKey, string, number][]
          ).map(([id, name, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-2 text-sm font-bold ${tab === id ? "border-yellow-400 text-white" : "border-transparent text-slate-400 hover:text-white"}`}
            >
              {name}
              {n > 0 && <span className={`tabular-nums ${tab === id ? "text-yellow-400" : "text-slate-500"}`}>{n}</span>}
            </button>
          ))}
        </div>
      </div>

      <main className="mx-auto max-w-2xl p-4">
        {tab === "requests" ? (
          requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-900">
                <Inbox className="h-10 w-10 text-slate-400" />
              </div>
              <p className="text-lg font-bold text-stone-400">No quote requests</p>
              <p className="mt-1 max-w-xs text-sm text-slate-400">
                Past customers can ask you for a new quote from their receipt, review or rack inventory
                emails. Their requests show up here.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {requests.map((r) => (
                <RequestCard key={r.id} request={r} onDismissed={fetchRequests} />
              ))}
            </ul>
          )
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-900">
              <Briefcase className="h-10 w-10 text-slate-400" />
            </div>
            <p className="text-lg font-bold text-stone-400">
              {tab === "active" ? "No active jobs" : tab === "unpaid" ? "No quotes waiting" : "No past jobs"}
            </p>
            <p className="mt-1 text-sm text-slate-400">
              {tab === "active"
                ? "Bookings from your link and from the network show up here."
                : tab === "unpaid"
                ? "Quotes you've sent stay here until the deposit is paid."
                : "Finished jobs show up here."}
            </p>
          </div>
        ) : tab === "unpaid" ? (
          /* ── Flat list for unpaid quotes ────────────────────────────── */
          <ul className="space-y-3">
            {filtered.map((lead) => (
              <JobCard key={lead.id} lead={lead} showDelete onDelete={fetchLeads} />
            ))}
          </ul>
        ) : tab === "active" && grouped ? (
          /* ── Date-grouped active jobs ────────────────────────────────── */
          <div className="space-y-6">
            {Object.entries(grouped).map(([dateString, jobs]) => (
              <div key={dateString}>
                <h3 className="mb-3 border-b border-slate-700 pb-2 text-base font-bold text-white">
                  {dateString}
                  <span className="ml-2 text-slate-500">{jobs.length}</span>
                </h3>
                <ul className="space-y-3">
                  {jobs.map((lead) => (
                    <JobCard key={lead.id} lead={lead} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          /* ── Flat list for past jobs ──────────────────────────────────── */
          <ul className="space-y-3">
            {filtered.map((lead) => (
              <JobCard key={lead.id} lead={lead} showNewQuote />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// JobCard Component — Single lead row
// ═══════════════════════════════════════════════════════════════════════════

const action = "flex min-h-12 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-1 hover:bg-slate-800/60";

function JobCard({ lead, showDelete, onDelete, showNewQuote }: { lead: LeadItem; showDelete?: boolean; onDelete?: () => void; showNewQuote?: boolean }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [linkCopied, setLinkCopied] = useState<"quote" | "full" | null>(null);

  /** The quote (see it, pick a date, pay the deposit), or a page to pay it all */
  async function copyLink(kind: "quote" | "full") {
    const url = `${window.location.origin}${kind === "quote" ? "/pay/" : "/payment/collect/"}${lead.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link:", url);
    }
    setLinkCopied(kind);
    setTimeout(() => setLinkCopied(null), 2000);
    if (kind === "quote") logActivityClient({ action: "quote_link_copied", pagePath: "/dashboard/leads", detail: { lead_id: lead.id } });
  }

  async function handleDelete() {
    setDeleting(true);
    const result = await deleteUnpaidQuote(lead.id);
    setDeleting(false);
    if (result.success) {
      setConfirmDelete(false);
      onDelete?.();
    }
  }

  return (
    <li className="group relative overflow-hidden rounded-2xl bg-slate-900">
      {/* Delete confirmation overlay */}
      {confirmDelete && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-slate-900/95 backdrop-blur-sm">
          <div className="text-center">
            <p className="mb-3 text-sm font-bold text-red-400">Delete this quote?</p>
            <p className="mb-4 text-xs text-stone-400">
              {lead.status === "waitlisted" ? maskName(lead.customer_name) : lead.customer_name} — <CurrencySymbol />{lead.estimated_price?.toLocaleString() ?? "0"}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-stone-300 transition-colors hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 rounded-lg bg-red-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-red-400 disabled:opacity-50"
              >
                {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <Link
        href={`/dashboard/leads/${lead.id}`}
        className="block p-4 active:scale-[0.99]"
      >
        {/* Top row: name + pills */}
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-base font-bold text-white">
                {lead.status === "waitlisted" ? maskName(lead.customer_name) : lead.customer_name}
              </p>
            </div>
            {lead.status !== "waitlisted" && <QuoteStage lead={lead} />}
            {lead.status === "waitlisted" ? (
              <p className="mt-0.5 truncate text-xs font-semibold text-amber-400">
                On your waitlist. Subscribe to see their details
              </p>
            ) : lead.address ? (
              <p className="mt-0.5 truncate text-sm text-slate-400">
                {lead.address}
              </p>
            ) : null}
          </div>
          <SourceBadge source={lead.source} />
        </div>

        {/* Bottom row: revenue + badge + date */}
        <div className="mt-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {lead.estimated_price ? (
              <span className="text-lg font-bold text-yellow-400">
                <CurrencySymbol />{lead.estimated_price.toLocaleString()}
              </span>
            ) : (
              <span className="text-sm text-slate-400">No quote</span>
            )}
            {!(showDelete && lead.status === "pending_payment") && <StatusBadge status={lead.status} depositPaid={lead.deposit_paid} />}
          </div>
          <div className="flex items-center gap-1 text-xs text-slate-400">
            {new Date(lead.created_at).toLocaleDateString()}
            <ChevronRight className="h-3 w-3 transition-colors group-hover:text-yellow-400" />
          </div>
        </div>

        {/* Collect amount hint */}
        {lead.deposit_paid && !!lead.balance_due && lead.balance_due > 0 && (
          <div className="mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-center text-xs font-semibold text-stone-400">
            Collect when it's done:{" "}
            <span className="text-white">
              <CurrencySymbol />{lead.balance_due.toLocaleString()}
            </span>
          </div>
        )}
      </Link>

      {/* Edit + Delete buttons for unpaid quotes */}
      {showDelete && (
        <div className="flex divide-x divide-slate-800 border-t border-slate-800 text-sm font-semibold text-slate-200">
          <Link href={`/dashboard/build?edit=${lead.id}`} className={action}>
            <PenLine className="h-4 w-4 text-yellow-400" aria-hidden /> Edit
          </Link>
          {lead.status !== "waitlisted" && (
            <button type="button" onClick={() => copyLink("quote")} className={action}>
              <LinkIcon className="h-4 w-4 text-yellow-400" aria-hidden /> {linkCopied === "quote" ? "Copied" : "Quote link"}
            </button>
          )}
          <button type="button" onClick={() => copyLink("full")} className={action}>
            {linkCopied === "full" ? "Copied" : lead.deposit_paid ? "Balance link" : "Full pay link"}
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Delete this quote" className="flex min-h-12 w-12 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-800/60 hover:text-red-400">
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {/* Repeat order: start a fresh quote with this customer's details */}
      {showNewQuote && lead.status !== "waitlisted" && (
        <div className="border-t border-slate-800">
          <Link
            href={`/dashboard/build?from=${lead.id}`}
            className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-400/80 transition-colors hover:bg-emerald-400/10 hover:text-emerald-400"
          >
            <UserPlus className="h-3.5 w-3.5" />
            New quote for them
          </Link>
        </div>
      )}
    </li>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Request Card — a past customer asking for a new quote
// ═══════════════════════════════════════════════════════════════════════════

const ORIGIN_LABEL: Record<string, string> = {
  receipt: "from receipt",
  review: "from review",
  rack: "from rack inventory",
};

function RequestCard({ request, onDismissed }: { request: QuoteRequestItem; onDismissed: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const buildHref = request.sourceLeadId
    ? `/dashboard/build?from=${request.sourceLeadId}&request=${request.id}`
    : `/dashboard/build?request=${request.id}`;

  async function handleDelete() {
    setDeleting(true);
    const r = await dismissQuoteRequest(request.id);
    setDeleting(false);
    if (r.success) onDismissed();
  }

  return (
    <li className="relative rounded-xl border border-emerald-500/20 bg-slate-900">
      {confirmDelete && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-slate-900/95 backdrop-blur-sm">
          <div className="px-4 text-center">
            <p className="mb-1 text-sm font-bold text-red-400">Delete this request?</p>
            <p className="mb-4 text-xs text-stone-400">
              {request.customerName} won&apos;t be notified.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-stone-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 rounded-lg bg-red-500 px-4 py-2 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-50"
              >
                {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-white">{request.customerName}</p>
            <p className="text-xs text-slate-400">
              Returning customer, {new Date(request.createdAt).toLocaleDateString()}
              {ORIGIN_LABEL[request.origin] ? `, ${ORIGIN_LABEL[request.origin]}` : ""}
            </p>
          </div>
          {request.sourceLeadId && (
            <Link
              href={`/dashboard/leads/${request.sourceLeadId}`}
              className="shrink-0 text-xs font-semibold text-slate-400 hover:text-yellow-400"
            >
              Last job
            </Link>
          )}
        </div>

        {request.wantLabels.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {request.wantLabels.map((w) => (
              <span key={w} className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                {w}
              </span>
            ))}
          </div>
        )}
        {request.notes && (
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-800/60 px-3 py-2 text-sm text-stone-300">
            {request.notes}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {request.customerEmail && (
            <a href={`mailto:${request.customerEmail}`} className="flex items-center gap-1 text-blue-400 hover:underline">
              <Mail className="h-3 w-3" />
              {request.customerEmail}
            </a>
          )}
          {request.customerPhone && (
            <a href={`tel:${request.customerPhone}`} className="flex items-center gap-1 text-blue-400 hover:underline">
              <Phone className="h-3 w-3" />
              {request.customerPhone}
            </a>
          )}
        </div>
      </div>

      <div className="flex border-t border-slate-800">
        <Link
          href={buildHref}
          className="flex flex-1 items-center justify-center gap-2 border-r border-slate-800 px-4 py-2.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-400/10"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Build the quote
        </Link>
        <button
          onClick={() => setConfirmDelete(true)}
          className="flex flex-1 items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-red-400/70 transition-colors hover:bg-red-500/10 hover:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete
        </button>
      </div>
    </li>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Quote stage: Shows pay link engagement status for unpaid quotes
// ═══════════════════════════════════════════════════════════════════════════

function QuoteStage({ lead }: { lead: LeadItem }) {
  // Only shown for unpaid quotes (pending_payment / waitlisted)
  if (lead.deposit_paid) return null;

  const days = Math.floor((Date.now() - new Date(lead.created_at).getTime()) / 86_400_000);
  const quiet = days >= 3 ? `, ${days} days old` : "";
  const label =
    lead.last_step_reached === "payment"
      ? "Got as far as paying"
      : lead.last_step_reached === "review"
        ? "Started booking"
        : lead.viewed_at
          ? (lead.view_count ?? 0) > 1
            ? `Opened ${lead.view_count} times`
            : "Opened"
          : "Not opened yet";
  return (
    <p className={`mt-0.5 text-sm ${lead.viewed_at ? "font-semibold text-yellow-400" : "text-slate-400"}`} suppressHydrationWarning>
      {label}
      {quiet}
    </p>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Source Badge Component
// ═══════════════════════════════════════════════════════════════════════════

function SourceBadge({ source }: { source: string }) {
  if (source === "partner_link" || source === "installer_manual") {
    return (
      <span className="ml-2 shrink-0 rounded-full bg-purple-500/20 px-2.5 py-0.5 text-xs font-bold text-purple-400">
        Direct
      </span>
    );
  }

  return (
    <span className="ml-2 shrink-0 rounded-full bg-blue-500/20 px-2.5 py-0.5 text-xs font-bold text-blue-400">
      Network
    </span>
  );
}
