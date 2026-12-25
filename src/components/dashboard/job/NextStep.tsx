"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The top of the ticket: where this job stands and the one thing to do next.
// Exactly one yellow button at a time; everything else that could be done
// now sits beside it in grey.
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2 } from "lucide-react";
import type { LeadDetail } from "@/app/dashboard/leads/[id]/JobTicketView";
import { setInstallStage, type InstallTrackingState } from "@/app/actions/install-tracking";
import { logActivityClient } from "@/lib/activity-client";
import { dayWord, quoteActivity, shortDate, type JobStage } from "@/lib/job-stage";
import { formatInstallDate } from "@/utils/installDate";
import { primaryBtn, quietBtn, secondaryBtn, shareLink } from "@/components/dashboard/ui";

type Step = "built" | "loaded" | "on_the_way";
const STEPS: { id: Step; label: string }[] = [
  { id: "built", label: "Built" },
  { id: "loaded", label: "Loaded" },
  { id: "on_the_way", label: "On the way" },
];

export default function NextStep({
  lead,
  stage,
  due,
  fmt,
  tracking,
  clearing,
  onPay,
  onDate,
  onRefresh,
}: {
  lead: LeadDetail;
  stage: JobStage;
  due: number;
  fmt: (n: number) => string;
  tracking: InstallTrackingState | null;
  /** A card was just charged and the payment is on its way in */
  clearing: boolean;
  onPay: () => void;
  onDate: () => void;
  onRefresh: () => void;
}) {
  const first = lead.customer_name.split(" ")[0] || "The customer";
  const [shared, setShared] = useState<string | null>(null);
  const reached = STEPS.findIndex((s) => s.id === tracking?.stage);
  const underway = ["needs_date", "overdue", "today", "scheduled"].includes(stage);

  async function sendQuote() {
    const how = await shareLink(`${window.location.origin}/pay/${lead.id}`, "Your quote");
    if (how === "cancelled") return;
    logActivityClient({ action: "quote_link_copied", pagePath: "/dashboard/leads", detail: { lead_id: lead.id } });
    setShared(how === "copied" ? "Copied. Paste it in a text or message." : "Sent.");
    setTimeout(() => setShared(null), 4000);
  }

  if (clearing) {
    return (
      <Shell title="Payment going through" text="The card was charged. This job updates by itself in a moment, so there's no need to charge it again.">
        <Loader2 className="h-6 w-6 animate-spin text-yellow-400" aria-hidden />
      </Shell>
    );
  }

  if (stage === "quote") {
    return (
      <Shell title={`${first} hasn't booked yet`} text={`${quoteActivity(lead)}. The link lets them pick a date and pay the deposit.`}>
        <button type="button" onClick={sendQuote} className={primaryBtn}>
          Send the quote link
        </button>
        {shared && <p role="status" className="text-center text-sm font-medium text-emerald-400">{shared}</p>}
        <button type="button" onClick={onPay} className={secondaryBtn}>
          Take a payment
        </button>
      </Shell>
    );
  }

  if (stage === "expired") {
    return (
      <Shell title="This quote expired" text="Quotes close after 7 days without a deposit, and the link stops working. Open it, check the price and save to send it again.">
        <Link href={`/dashboard/build?edit=${lead.id}`} className={primaryBtn}>
          Update and resend
        </Link>
        <button type="button" onClick={onPay} className={secondaryBtn}>
          Take a payment
        </button>
      </Shell>
    );
  }

  if (stage === "payment") {
    const sent = lead.payout_status === "invoice_sent" ? "You emailed a payment link. " : lead.payout_status === "payment_link_sent" ? "You opened the card page, but no payment has come in. " : "";
    return (
      <Shell title={due > 0 ? `${fmt(due)} still to collect` : "Nothing left to collect"} text={due > 0 ? `${sent}The job closes when you're paid.` : "Mark it paid to close the job."}>
        <button type="button" onClick={onPay} className={primaryBtn}>
          Get paid
        </button>
      </Shell>
    );
  }

  if (!underway) return null;

  const [title, text] =
    stage === "needs_date"
      ? ["Pick an install date", lead.customer_email ? `${first} gets an email once it's set.` : `Agree a day with ${first} and save it here.`]
      : stage === "overdue"
        ? ["Is this one installed?", `The date was ${formatInstallDate(lead.scheduled_at, { weekday: "long", month: "long", day: "numeric" })}.`]
        : stage === "today"
          ? [`Installing ${dayWord(lead.time_preference)}`, reached === 2 ? `Collect ${fmt(due)} when you're done.` : `Tap each step as you go, so ${first} knows when to expect you.`]
          : [
              `${reached >= 0 ? "Ready for" : "Build it for"} ${formatInstallDate(lead.scheduled_at, { weekday: "long", month: "short", day: "numeric" })}`,
              reached >= 1 ? "Loaded and ready to go." : reached === 0 ? "Built and waiting for install day." : lead.customer_email ? `Mark it built and ${first} gets an email.` : "Mark each step as you go.",
            ];

  // The step to nudge: on the day itself, the drive over
  const next = stage === "today" ? Math.max(reached + 1, 2) : stage === "scheduled" && reached < 0 ? 0 : -1;
  const payFirst = stage === "overdue" || (stage === "today" && (reached === 2 || !tracking));

  return (
    <Shell title={title} text={text}>
      {stage === "needs_date" && (
        <button type="button" onClick={onDate} className={primaryBtn}>
          Pick a date
        </button>
      )}
      {tracking && stage !== "overdue" && <Steps leadId={lead.id} email={lead.customer_email} first={first} tracking={tracking} reached={reached} next={next} onRefresh={onRefresh} />}
      <button type="button" onClick={onPay} className={payFirst ? primaryBtn : secondaryBtn}>
        {stage === "overdue" ? "Yes, get paid" : "Get paid"} {fmt(due)}
      </button>
      {stage === "overdue" && (
        <button type="button" onClick={onDate} className={secondaryBtn}>
          Not yet, change the date
        </button>
      )}
    </Shell>
  );
}

function Shell({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby="next-step" className="rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-700">
      <h2 id="next-step" className="text-2xl font-extrabold leading-tight text-white [text-wrap:balance]">
        {title}
      </h2>
      <p className="mt-1 text-slate-300">{text}</p>
      <div className="mt-4 space-y-2.5">{children}</div>
    </section>
  );
}

/** Built, Loaded, On the way: what the customer's tracking page shows. */
function Steps({ leadId, email, first, tracking, reached, next, onRefresh }: { leadId: string; email: string | null; first: string; tracking: InstallTrackingState; reached: number; next: number; onRefresh: () => void }) {
  const [busy, setBusy] = useState<Step | "clear" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function mark(step: Step | null) {
    setBusy(step ?? "clear");
    setMessage(null);
    try {
      const r = await setInstallStage(leadId, step);
      if (!r.success) setMessage({ ok: false, text: r.error || "Couldn't save. Please try again." });
      else {
        setMessage(
          !step
            ? null
            : step === "built"
              ? { ok: true, text: r.emailed ? `${first} was emailed that it's built.` : email ? "Marked built, but the email didn't send." : "Marked built. There's no email to tell them." }
              : { ok: true, text: `${first}'s tracking page is updated.` },
        );
        onRefresh();
      }
    } catch {
      setMessage({ ok: false, text: "Couldn't reach the server. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => {
          const done = i <= reached;
          const at = tracking.stepTimes[s.id];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => mark(s.id)}
              disabled={!!busy || done}
              aria-label={done ? `${s.label}, done` : `Mark ${s.label.toLowerCase()}`}
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl px-1 font-bold leading-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
                done ? "bg-emerald-500/15 text-emerald-300" : i === next ? "bg-yellow-400 text-slate-950 hover:bg-yellow-300" : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              {busy === s.id ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-label="Saving" />
              ) : (
                <>
                  <span className="flex items-center gap-1">
                    {done && <Check className="h-4 w-4" aria-hidden />}
                    {s.label}
                  </span>
                  {done && at && (
                    <span className="text-sm font-medium text-emerald-400/80" suppressHydrationWarning>
                      {stepTime(at)}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
      {(message || reached >= 0) && (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className={`text-sm ${message?.ok === false ? "text-red-300" : "text-slate-300"}`}>
            {message?.text}
          </p>
          {reached >= 0 && (
            <button type="button" onClick={() => mark(null)} disabled={!!busy} className={`${quietBtn} shrink-0`}>
              Clear steps
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function stepTime(iso: string): string {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : shortDate(iso);
}
