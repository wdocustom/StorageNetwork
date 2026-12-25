"use client";

// Unpaid quotes from the last 30 days, closest to booking first. One open at
// a time, showing the message before it goes anywhere.

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Mail, MessageSquare } from "lucide-react";
import type { OpenQuote } from "@/lib/server/marketing";
import { daysAgo, messageFor, quoteStanding, smsHref } from "@/lib/quote-followup";
import { logActivityClient } from "@/lib/activity-client";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { CopyButton, quietBtn } from "@/components/dashboard/ui";

const SHOW = 3;
const btn =
  "flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

export default function QuoteFollowUps({ quotes, me, baseUrl }: { quotes: OpenQuote[]; me: string; baseUrl: string }) {
  const { symbol } = useCurrency();
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [followed, setFollowed] = useState<Record<string, true>>({});
  if (quotes.length === 0) return null;

  const cash = (n: number) => symbol + Math.round(n).toLocaleString();
  const waiting = quotes.reduce((s, q) => s + q.total, 0);

  function mark(q: OpenQuote, channel: string) {
    setFollowed((f) => ({ ...f, [q.id]: true }));
    logActivityClient({ action: "quote_followup", pagePath: "/dashboard/marketing", detail: { lead_id: q.id, channel } });
  }

  return (
    <section id="quotes" aria-labelledby="quotes-title" className="scroll-mt-20 overflow-hidden rounded-2xl bg-slate-900">
      <div className="px-4 pb-1 pt-4">
        <h2 id="quotes-title" className="text-lg font-extrabold text-white">
          {cash(waiting)} in quotes not booked yet
        </h2>
        <p className="text-slate-300">Tap a name for a message that&apos;s ready to send.</p>
      </div>
      <ul className="divide-y divide-slate-800">
        {(all ? quotes : quotes.slice(0, SHOW)).map((q) => {
          const on = open === q.id;
          const msg = messageFor(q, me, `${baseUrl}/pay/${q.id}`);
          const last = followed[q.id] ? "today" : q.lastFollowUpAt ? daysAgo(q.lastFollowUpAt) : null;
          return (
            <li key={q.id}>
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : q.id)}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-white">{q.customerName}</span>
                  <span className={`block truncate text-sm ${last || q.heat === "sent" ? "text-slate-400" : "font-medium text-yellow-400"}`} suppressHydrationWarning>
                    {last ? `You followed up ${last}` : quoteStanding(q)}
                  </span>
                </span>
                <span className="shrink-0 font-extrabold tabular-nums text-white">{cash(q.total)}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${on ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {on && (
                <div className="px-4 pb-4">
                  <p className="break-words rounded-xl bg-slate-950 p-3.5 leading-relaxed text-white">{msg}</p>
                  <div className="mt-2.5 flex gap-2">
                    {q.phone && (
                      <a href={smsHref(q.phone, msg)} onClick={() => mark(q, "text")} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
                        <MessageSquare className="h-4 w-4" aria-hidden /> Text
                      </a>
                    )}
                    {q.email && (
                      <a
                        href={`mailto:${q.email}?subject=${encodeURIComponent(`Your quote from ${me}`)}&body=${encodeURIComponent(msg)}`}
                        onClick={() => mark(q, "email")}
                        className={`${btn} ${q.phone ? "bg-slate-800 text-white hover:bg-slate-700" : "bg-yellow-400 text-slate-950 hover:bg-yellow-300"}`}
                      >
                        <Mail className="h-4 w-4" aria-hidden /> Email
                      </a>
                    )}
                    <CopyButton text={msg} label="Copy" onCopied={() => mark(q, "copy")} className={`${btn} bg-slate-800 text-white hover:bg-slate-700`} />
                  </div>
                  <Link href={`/dashboard/leads/${q.id}`} className={`${quietBtn} -mb-2 mt-1 inline-flex items-center`}>
                    See the quote
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {quotes.length > SHOW && (
        <button type="button" onClick={() => setAll(!all)} className={`${quietBtn} w-full border-t border-slate-800`}>
          {all ? "Show fewer" : `Show all ${quotes.length}`}
        </button>
      )}
    </section>
  );
}
