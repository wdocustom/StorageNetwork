"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Jobs: every job and quote, sorted by what it needs from the installer.
//
//   Active    date passed, today, needs a date, coming up, waiting on payment
//   Quotes    sent, not booked yet
//   Requests  past customers asking for another quote
//   Past      paid
//
// The page (page.tsx) loads every list; after a change it's asked to load
// again (router.refresh).
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Link as LinkIcon, Mail, PenLine, Phone, Plus, Search, Trash2 } from "lucide-react";
import { deleteUnpaidQuote } from "@/app/actions/jobs";
import { dismissQuoteRequest, type QuoteRequestItem } from "@/app/actions/quote-requests";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { copyText, ErrorNote, primaryBtn, secondaryBtn } from "@/components/dashboard/job/ui";
import PageHeader from "@/components/dashboard/PageHeader";
import { logActivityClient } from "@/lib/activity-client";
import { jobStage, money, quoteActivity, shortDate, timeWord, type JobStage } from "@/lib/job-stage";
import { computeBalanceDue } from "@/lib/lead-money";
import { formatInstallDate, todayInstallDateKey } from "@/utils/installDate";

export interface LeadItem {
  id: string;
  customer_name: string;
  customer_email: string | null;
  address: string | null;
  delivery_address_line1: string | null;
  delivery_address_city: string | null;
  status: string;
  source: string;
  estimated_price: number | null;
  deposit_paid: boolean;
  deposit_amount: number | null;
  discount_amount: number | null;
  sales_tax_amount: number | null;
  created_at: string;
  scheduled_at: string | null;
  time_preference?: string | null;
  paid_at: string | null;
  viewed_at?: string | null;
  view_count?: number | null;
  last_step_reached?: string | null;
}

export type TabKey = "active" | "past" | "unpaid" | "requests";

const GROUPS: { stage: JobStage; title: string }[] = [
  { stage: "overdue", title: "Install date passed" },
  { stage: "today", title: "Today" },
  { stage: "needs_date", title: "Needs a date" },
  { stage: "scheduled", title: "Coming up" },
  { stage: "payment", title: "Waiting on payment" },
];

/** Past jobs only need a search box once there are more than a screenful */
const SEARCH_FROM = 9;

const placeOf = (l: LeadItem) => [l.delivery_address_line1, l.delivery_address_line1 && l.delivery_address_city].filter(Boolean).join(", ") || l.address || null;

export default function JobsView({
  leads,
  unpaid,
  requests,
  initialTab,
  serverToday,
}: {
  leads: LeadItem[];
  unpaid: LeadItem[];
  requests: QuoteRequestItem[];
  initialTab: TabKey;
  serverToday: string;
}) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [today, setToday] = useState(serverToday);
  useEffect(() => setToday(todayInstallDateKey()), []);

  const { groups, activeCount, past } = useMemo(() => {
    const byStage = new Map<JobStage, LeadItem[]>();
    for (const l of leads) {
      const s = jobStage(l, today);
      byStage.set(s, [...(byStage.get(s) ?? []), l]);
    }
    const groups = GROUPS.map((g) => ({
      ...g,
      jobs: (byStage.get(g.stage) ?? []).sort((a, b) => (a.scheduled_at ?? a.created_at).localeCompare(b.scheduled_at ?? b.created_at)),
    })).filter((g) => g.jobs.length > 0);
    return {
      groups,
      activeCount: groups.reduce((n, g) => n + g.jobs.length, 0),
      past: (byStage.get("paid") ?? []).sort((a, b) => (b.paid_at ?? b.created_at).localeCompare(a.paid_at ?? a.created_at)),
    };
  }, [leads, today]);

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader
        title="Jobs"
        sticky={false}
        actions={
          <Link href="/dashboard/build" className="flex min-h-10 items-center gap-1.5 rounded-xl bg-yellow-400 px-3.5 text-sm font-bold text-slate-950 hover:bg-yellow-300">
            <Plus className="h-4 w-4" aria-hidden /> New quote
          </Link>
        }
      />

      <div className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl">
          {(
            [
              ["active", "Active", activeCount],
              ["unpaid", "Quotes", unpaid.length],
              ["requests", "Requests", requests.length],
              ["past", "Past", past.length],
            ] as [TabKey, string, number][]
          ).map(([id, name, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                window.scrollTo(0, 0);
              }}
              className={`flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400 ${tab === id ? "border-yellow-400 text-white" : "border-transparent text-slate-400 hover:text-white"}`}
            >
              {name}
              {n > 0 && <span className={`tabular-nums ${tab === id ? "text-yellow-400" : "text-slate-500"}`}>{n}</span>}
            </button>
          ))}
        </div>
      </div>

      <main className="mx-auto max-w-2xl p-4">
        {tab === "active" &&
          (groups.length === 0 ? (
            <Empty title="No jobs right now" text="A quote moves here once its deposit is paid.">
              {unpaid.length > 0 ? (
                <button type="button" onClick={() => setTab("unpaid")} className={secondaryBtn}>
                  See your {unpaid.length === 1 ? "open quote" : `${unpaid.length} open quotes`}
                </button>
              ) : (
                <Link href="/dashboard/build" className={primaryBtn}>
                  Make a quote
                </Link>
              )}
            </Empty>
          ) : (
            <div className="space-y-6">
              {groups.map((g) => (
                <section key={g.stage} aria-labelledby={`group-${g.stage}`}>
                  <h2 id={`group-${g.stage}`} className={`mb-2 text-lg font-extrabold ${g.stage === "overdue" ? "text-amber-300" : "text-white"}`}>
                    {g.title}
                  </h2>
                  <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
                    {g.jobs.map((l) => (
                      <JobRow key={l.id} lead={l} stage={g.stage} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}

        {tab === "unpaid" && <Quotes quotes={unpaid} onChanged={refresh} />}

        {tab === "requests" &&
          (requests.length === 0 ? (
            <Empty title="No requests" text="Past customers can ask for another quote from their receipt, their review or their rack's QR label. Their requests show up here." />
          ) : (
            <ul className="space-y-3">
              {requests.map((r) => (
                <RequestCard key={r.id} request={r} onDismissed={refresh} />
              ))}
            </ul>
          ))}

        {tab === "past" && <Past jobs={past} />}
      </main>
    </div>
  );
}

function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <p className="text-xl font-extrabold text-white">{title}</p>
      <p className="mb-5 mt-1.5 text-slate-300">{text}</p>
      {children}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Active: one line per job, the amount left to collect on the right
// ═══════════════════════════════════════════════════════════════════════════

function whenLine(l: LeadItem, stage: JobStage): string | null {
  switch (stage) {
    case "overdue":
      return `Was set for ${formatInstallDate(l.scheduled_at)}`;
    case "today":
      return l.time_preference ? `This ${l.time_preference}` : null;
    case "scheduled":
      return `${formatInstallDate(l.scheduled_at)}${timeWord(l.time_preference)}`;
    case "needs_date":
      return `Booked ${shortDate(l.created_at)}`;
    default:
      return l.scheduled_at ? `Installed ${formatInstallDate(l.scheduled_at)}` : null;
  }
}

function JobRow({ lead, stage }: { lead: LeadItem; stage: JobStage }) {
  const { currency } = useCurrency();
  const when = whenLine(lead, stage);
  const place = placeOf(lead);
  const due = computeBalanceDue(lead);
  return (
    <li>
      <Link href={`/dashboard/leads/${lead.id}`} className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3 hover:bg-slate-800/60 active:bg-slate-800">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold text-white">{lead.customer_name || "Customer"}</span>
          {when && (
            <span className={`block text-sm font-medium ${stage === "scheduled" ? "text-yellow-400" : "text-slate-300"}`} suppressHydrationWarning>
              {when}
            </span>
          )}
          {place && <span className="block truncate text-sm text-slate-400">{place}</span>}
        </span>
        {due > 0 && (
          <span className="shrink-0 text-right">
            <span className="block font-extrabold tabular-nums text-white">{money(due, currency)}</span>
            <span className="block text-sm text-slate-400">to collect</span>
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
      </Link>
    </li>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Quotes
// ═══════════════════════════════════════════════════════════════════════════

function Quotes({ quotes, onChanged }: { quotes: LeadItem[]; onChanged: () => void }) {
  if (quotes.length === 0) {
    return (
      <Empty title="No open quotes" text="Quotes stay here until the deposit is paid.">
        <Link href="/dashboard/build" className={primaryBtn}>
          Make a quote
        </Link>
      </Empty>
    );
  }
  const live = quotes.filter((q) => q.status !== "expired");
  const expired = quotes.filter((q) => q.status === "expired");
  return (
    <div className="space-y-6">
      {live.length > 0 && (
        <ul className="space-y-3">
          {live.map((q) => (
            <QuoteCard key={q.id} lead={q} onChanged={onChanged} />
          ))}
        </ul>
      )}
      {expired.length > 0 && (
        <section aria-labelledby="expired">
          <h2 id="expired" className="text-lg font-extrabold text-white">
            Expired
          </h2>
          <p className="mb-2 text-sm text-slate-400">The link stopped working after 7 days. Update a quote to send it again.</p>
          <ul className="space-y-3">
            {expired.map((q) => (
              <QuoteCard key={q.id} lead={q} onChanged={onChanged} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const action = "flex min-h-12 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";

function QuoteCard({ lead, onChanged }: { lead: LeadItem; onChanged: () => void }) {
  const { currency } = useCurrency();
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const waitlisted = lead.status === "waitlisted";
  const expired = lead.status === "expired";

  async function copyLink() {
    await copyText(`${window.location.origin}/pay/${lead.id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    logActivityClient({ action: "quote_link_copied", pagePath: "/dashboard/leads", detail: { lead_id: lead.id } });
  }

  if (confirm) {
    return (
      <ConfirmDelete
        title={`Delete ${lead.customer_name}'s quote?`}
        text="Their link stops working. This can't be undone."
        onKeep={() => setConfirm(false)}
        onDelete={() => deleteUnpaidQuote(lead.id)}
        onDeleted={onChanged}
      />
    );
  }

  return (
    <li className="overflow-hidden rounded-2xl bg-slate-900">
      <Link href={`/dashboard/leads/${lead.id}`} className="flex items-center gap-3 p-4 hover:bg-slate-800/60 active:bg-slate-800">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold text-white">{lead.customer_name || "Customer"}</span>
          <span className={`block truncate text-sm font-medium ${!waitlisted && !expired && !lead.viewed_at ? "text-slate-300" : expired ? "text-slate-400" : "text-yellow-400"}`}>
            {waitlisted ? "On your waitlist" : quoteActivity(lead)}
          </span>
          <span className="block text-sm text-slate-400" suppressHydrationWarning>
            Sent {shortDate(lead.created_at)}
          </span>
        </span>
        <span className="shrink-0 font-extrabold tabular-nums text-white">{lead.estimated_price ? money(lead.estimated_price, currency) : "No price"}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
      </Link>
      {!waitlisted && (
        <div className="flex divide-x divide-slate-800 border-t border-slate-800 text-sm font-semibold text-slate-200">
          {!expired && (
            <button type="button" onClick={copyLink} className={action}>
              <LinkIcon className="h-4 w-4 text-yellow-400" aria-hidden /> {copied ? "Copied" : "Copy quote link"}
            </button>
          )}
          <Link href={`/dashboard/build?edit=${lead.id}`} className={action}>
            <PenLine className="h-4 w-4 text-yellow-400" aria-hidden /> {expired ? "Update and resend" : "Edit"}
          </Link>
          <DeleteButton label="Delete this quote" onClick={() => setConfirm(true)} />
        </div>
      )}
    </li>
  );
}

function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex min-h-12 w-12 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-800/60 hover:text-red-400">
      <Trash2 className="h-4 w-4" aria-hidden />
    </button>
  );
}

function ConfirmDelete({ title, text, onKeep, onDelete, onDeleted }: { title: string; text: string; onKeep: () => void; onDelete: () => Promise<{ success: boolean; error?: string }>; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const r = await onDelete();
      if (r.success) return onDeleted(); // the card goes away with the reload
      setError(r.error || "Couldn't delete it. Please try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <li className="space-y-3 rounded-2xl bg-slate-900 p-4">
      <div>
        <p className="font-bold text-white">{title}</p>
        <p className="text-sm text-slate-300">{text}</p>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2.5">
        <button type="button" autoFocus onClick={onKeep} className={secondaryBtn}>
          Keep it
        </button>
        <button type="button" onClick={go} disabled={busy} className={`${secondaryBtn} !bg-red-500 hover:!bg-red-400`}>
          {busy ? "Deleting…" : "Delete"}
        </button>
      </div>
    </li>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Requests: a past customer asking for another quote
// ═══════════════════════════════════════════════════════════════════════════

const ORIGIN_LABEL: Record<string, string> = {
  receipt: "from their receipt",
  review: "from their review",
  rack: "from their rack's QR label",
};

function RequestCard({ request: r, onDismissed }: { request: QuoteRequestItem; onDismissed: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const build = r.sourceLeadId ? `/dashboard/build?from=${r.sourceLeadId}&request=${r.id}` : `/dashboard/build?request=${r.id}`;

  if (confirm) {
    return (
      <ConfirmDelete title={`Delete ${r.customerName}'s request?`} text="They won't be told." onKeep={() => setConfirm(false)} onDelete={() => dismissQuoteRequest(r.id)} onDeleted={onDismissed} />
    );
  }

  return (
    <li className="rounded-2xl bg-slate-900 p-4">
      <p className="text-base font-bold text-white">{r.customerName}</p>
      <p className="text-sm text-slate-400" suppressHydrationWarning>
        Asked {shortDate(r.createdAt)}
        {ORIGIN_LABEL[r.origin] ? ` ${ORIGIN_LABEL[r.origin]}` : ""}
      </p>
      {r.wantLabels.length > 0 && <p className="mt-2 font-semibold text-yellow-400">Wants: {r.wantLabels.join(", ")}</p>}
      {r.notes && <p className="mt-1 whitespace-pre-wrap text-slate-200">&ldquo;{r.notes}&rdquo;</p>}
      <div className="mt-2 flex flex-wrap gap-x-5">
        {r.customerPhone && (
          <a href={`tel:${r.customerPhone}`} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-200 hover:text-white">
            <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> {r.customerPhone}
          </a>
        )}
        {r.customerEmail && (
          <a href={`mailto:${r.customerEmail}`} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-200 hover:text-white">
            <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> {r.customerEmail}
          </a>
        )}
      </div>
      <div className="mt-2 flex gap-2.5">
        <Link href={build} className={`${primaryBtn} !min-h-12 !text-base`}>
          Build the quote
        </Link>
        {r.sourceLeadId && (
          <Link href={`/dashboard/leads/${r.sourceLeadId}`} className={`${secondaryBtn} !w-auto shrink-0`}>
            Last job
          </Link>
        )}
        <DeleteButton label="Delete this request" onClick={() => setConfirm(true)} />
      </div>
    </li>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Past
// ═══════════════════════════════════════════════════════════════════════════

function Past({ jobs }: { jobs: LeadItem[] }) {
  const { currency } = useCurrency();
  const [q, setQ] = useState("");
  if (jobs.length === 0) return <Empty title="No finished jobs yet" text="A job moves here once it's paid." />;
  const find = q.trim().toLowerCase();
  const shown = find ? jobs.filter((l) => [l.customer_name, l.customer_email, placeOf(l)].some((v) => v?.toLowerCase().includes(find))) : jobs;
  return (
    <>
      {jobs.length >= SEARCH_FROM && (
        <label className="relative mb-3 block">
          <span className="sr-only">Find a past customer</span>
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or street" className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-900 pl-11 pr-3.5 text-base text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none" />
        </label>
      )}
      {shown.length === 0 ? (
        <p className="py-8 text-center text-slate-300">Nobody matches &ldquo;{q.trim()}&rdquo;.</p>
      ) : (
        <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
          {shown.map((l) => (
            <li key={l.id} className="flex items-center pr-2">
              <Link href={`/dashboard/leads/${l.id}`} className="min-w-0 flex-1 px-4 py-3 hover:bg-slate-800/60 active:bg-slate-800">
                <span className="block truncate font-bold text-white">{l.customer_name || "Customer"}</span>
                <span className="block text-sm text-slate-400" suppressHydrationWarning>
                  {l.estimated_price ? `${money(l.estimated_price, currency)}, ` : ""}
                  {l.paid_at ? `paid ${shortDate(l.paid_at)}` : `added ${shortDate(l.created_at)}`}
                </span>
              </Link>
              <Link href={`/dashboard/build?from=${l.id}`} aria-label={`New quote for ${l.customer_name}`} className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-yellow-400 hover:bg-slate-800">
                New quote
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
