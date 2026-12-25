"use client";

// The quote is made: get the link to the customer.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Copy, MessageSquare, Share } from "lucide-react";
import type { ReferralStatus } from "@/app/actions/createQuote";
import { logActivityClient } from "@/lib/activity-client";

const btn = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-3 font-bold";

export default function QuoteDone({
  leadId,
  editing,
  postDeposit,
  alreadySent,
  referral,
  coveringName,
  customer,
  businessName,
  onDone,
}: {
  leadId: string | null;
  editing: boolean;
  /** The deposit was already paid: the increase is an add-on with its own */
  postDeposit: boolean;
  /** This exact quote went to this customer in the last 24 hours, so it wasn't emailed again */
  alreadySent: boolean;
  referral: ReferralStatus;
  coveringName: string;
  customer: { name: string; email: string; phone: string };
  businessName: string;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, []);

  const first = customer.name.trim().split(/\s+/)[0] || "them";
  const emailed = !!customer.email.trim();
  const link = leadId && referral !== "waitlisted" ? `${window.location.origin}${postDeposit ? "/payment/addon/" : "/pay/"}${leadId}` : "";
  const message = `Hi ${first}, it's ${businessName}. Here's your ${postDeposit ? "updated order, with the deposit for what we added" : "quote. You can see the design and pick an install date"}: ${link}`;

  const [heading, body] =
    referral === "waitlisted"
      ? [`${first} is on the waitlist`, "Nobody covers their area yet. We'll email them when someone does."]
      : alreadySent
        ? ["You already sent this one", `${first} got this exact quote in the last 24 hours, so we didn't email it again. You can still send the link yourself.`]
        : postDeposit
          ? ["Added to the job", "What you added gets its own deposit. Send this link, or charge the card on file from the job. Anything unpaid goes on the final balance."]
          : editing
            ? ["Quote updated", `${first}'s link now shows the new items and total.`]
            : referral === "handed_off"
              ? [`Sent to ${coveringName}`, `They cover ${first}'s area and will take it from here. You earn 30% of the deposit (at least $15) if it books.`]
              : emailed
                ? [`We emailed ${first} the quote`, "A text with the link helps too: some emails get missed."]
                : ["The quote is ready", `Send ${first} this link to see the design, pick a date and pay the deposit.`];

  const sent = () => leadId && logActivityClient({ action: "quote_link_copied", pagePath: "/build", detail: { lead_id: leadId } });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt("Copy this link:", link);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    sent();
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-300 text-slate-950">
        <Check className="h-6 w-6" aria-hidden />
      </span>
      <h1 ref={title} tabIndex={-1} className="mt-4 text-2xl font-extrabold text-white outline-none">
        {heading}
      </h1>
      <p className="mt-1.5 text-slate-300">{body}</p>

      {link && (
        <section className="mt-6 rounded-2xl bg-slate-900 p-4" aria-label="Quote link">
          <p className="truncate rounded-lg bg-slate-950 px-3 py-3 text-sm text-slate-300">{link.replace(/^https?:\/\//, "")}</p>
          <div className="mt-3 flex gap-2">
            {customer.phone.trim() && (
              <a href={`sms:${customer.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(message)}`} onClick={sent} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
                <MessageSquare className="h-4 w-4" aria-hidden /> Text {first}
              </a>
            )}
            <button type="button" onClick={copy} className={`${btn} ${customer.phone.trim() ? "bg-slate-800 text-white hover:bg-slate-700" : "bg-yellow-400 text-slate-950 hover:bg-yellow-300"}`}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? "Copied" : "Copy link"}
            </button>
            {canShare && (
              <button type="button" onClick={() => navigator.share({ text: message }).then(sent, () => {})} aria-label="Share" className="flex min-h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white hover:bg-slate-700">
                <Share className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
        </section>
      )}

      <div className="mt-4 flex gap-2">
        <button type="button" onClick={onDone} className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}>
          {editing ? "Keep editing" : "New quote"}
        </button>
        {leadId && referral === "none" && (
          <Link href={`/dashboard/leads/${leadId}`} className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}>
            {editing ? "Back to the job" : "See this quote"}
          </Link>
        )}
      </div>
    </main>
  );
}
