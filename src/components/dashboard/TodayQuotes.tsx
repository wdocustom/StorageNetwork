"use client";

// Quotes customers have but haven't booked, closest to booking first, each a
// tap from a follow-up. Text opens the installer's own messages app; nothing
// is sent for them.

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, MessageSquare } from "lucide-react";
import type { OpenQuote } from "@/lib/server/marketing";
import { messageFor } from "@/components/dashboard/CloseQuotes";
import { logActivityClient } from "@/lib/activity-client";
import { useCurrency } from "@/components/currency/CurrencyContext";

const SHOW = 3;

const days = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const when = (iso: string) => (days(iso) <= 0 ? "today" : days(iso) === 1 ? "yesterday" : `${days(iso)} days ago`);

function where(q: OpenQuote): string {
  if (q.heat === "payment") return "Got as far as paying";
  if (q.heat === "review") return "Started booking";
  if (q.heat === "opened") return q.views > 1 ? `Opened ${q.views} times` : "Opened it";
  return `Not opened, sent ${when(q.sentAt)}`;
}

const btn = "flex min-h-11 items-center justify-center rounded-lg bg-slate-800 font-semibold text-white hover:bg-slate-700";

export default function TodayQuotes({ quotes, me, baseUrl }: { quotes: OpenQuote[]; me: string; baseUrl: string }) {
  const symbol = useCurrency().symbol;
  const [copied, setCopied] = useState<string | null>(null);
  const [followed, setFollowed] = useState<string[]>([]);
  if (quotes.length === 0) return null;

  const mark = (q: OpenQuote, channel: string) => {
    setFollowed((f) => [...f, q.id]);
    logActivityClient({ action: "quote_followup", pagePath: "/dashboard", detail: { lead_id: q.id, channel } });
  };

  return (
    <section aria-labelledby="today-quotes">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 id="today-quotes" className="text-lg font-extrabold text-white">
          Quotes not booked yet
        </h2>
        <Link href="/dashboard/leads?tab=unpaid" className="flex min-h-10 items-center text-sm font-semibold text-yellow-400 hover:text-yellow-300">
          All quotes
        </Link>
      </div>
      <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
        {quotes.slice(0, SHOW).map((q) => {
          const message = messageFor(q, me, `${baseUrl}/pay/${q.id}`);
          const last = followed.includes(q.id) ? "today" : q.lastFollowUpAt ? when(q.lastFollowUpAt) : null;
          return (
            <li key={q.id} className="flex items-center gap-2 pr-3">
              <Link href={`/dashboard/leads/${q.id}`} className="min-w-0 flex-1 py-3 pl-4 hover:bg-slate-800/60">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-bold text-white">{q.customerName}</span>
                  <span className="shrink-0 text-sm tabular-nums text-slate-300">{symbol}{Math.round(q.total).toLocaleString()}</span>
                </span>
                <span className="block truncate text-sm text-slate-400" suppressHydrationWarning>
                  {last ? `You followed up ${last}` : where(q)}
                </span>
              </Link>
              {q.phone && (
                <a href={`sms:${q.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(message)}`} onClick={() => mark(q, "text")} className={`${btn} gap-1.5 px-3.5 text-sm`}>
                  <MessageSquare className="h-4 w-4 text-yellow-400" aria-hidden /> Text
                </a>
              )}
              <button
                type="button"
                aria-label={copied === q.id ? "Copied" : `Copy a follow-up message for ${q.customerName}`}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(message);
                  } catch {
                    window.prompt("Copy this message:", message);
                  }
                  setCopied(q.id);
                  setTimeout(() => setCopied(null), 2000);
                  mark(q, "copy");
                }}
                className={`${btn} ${q.phone ? "w-11" : "gap-1.5 px-3.5 text-sm"}`}
              >
                {copied === q.id ? <Check className="h-4 w-4 text-emerald-300" aria-hidden /> : <Copy className="h-4 w-4 text-yellow-400" aria-hidden />}
                {!q.phone && (copied === q.id ? "Copied" : "Copy message")}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
