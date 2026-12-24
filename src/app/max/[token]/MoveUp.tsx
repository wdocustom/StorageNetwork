"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { switchToFullMax } from "@/app/actions/max-client-billing";
import { ChargeList } from "@/components/rentals/PlanBillView";
import { moveUpCharges, type MoveUpPrice } from "@/lib/max-move-up";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS } from "@/lib/tote-business";

// On Leads Only: switch to MAX with Marketing, which adds the booking
// site. Says exactly what's charged before they press the button.

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const FULL = usd(MAX_MARKETING_MONTHLY_CENTS).replace(".00", "");

export default function MoveUp({ token, price, name, now }: { token: string; price: MoveUpPrice; name: string; now: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section id="full" className="mt-6 scroll-mt-4 rounded-2xl border border-yellow-400/40 bg-slate-900/80 p-5 sm:p-6" aria-labelledby="full-h">
      <h2 id="full-h" className="text-2xl font-extrabold">Switch to MAX with Marketing</h2>
      <p className="mt-2 text-slate-300">You&apos;re on Leads Only. This is the full plan: it adds the booking site and dashboard for {name}, started for you with what we know.</p>
      <ul className="mt-3 space-y-2 text-slate-300">
        {["Customers pick dates, sign and pay online", "Your bookings, totes and schedule in one place", "We keep finding customers, and send them to your booking site", "Until you go live, they still go to your own website"].map((x) => (
          <li key={x} className="flex gap-2">
            <Check className="mt-1 h-4 w-4 shrink-0 text-yellow-400" strokeWidth={3} aria-hidden /> {x}
          </li>
        ))}
      </ul>
      <dl className="mt-5 space-y-2 border-t border-slate-800 pt-4 tabular-nums">
        <div className="flex justify-between gap-4 text-slate-300">
          <dt>First month, {MAX_FIRST_MONTH_PERCENT_OFF}% off {FULL}</dt>
          <dd>{usd(price.halfCents)}</dd>
        </div>
        {price.creditCents > 0 && (
          <div className="flex justify-between gap-4 text-slate-300">
            <dt>Credit for what you already paid</dt>
            <dd>-{usd(price.creditCents)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 text-lg font-extrabold">
          <dt>Due today</dt>
          <dd>{usd(price.dueCents)}</dd>
        </div>
      </dl>
      <h3 className="mt-6 font-extrabold">{price.months > 1 ? `Half off for ${price.months} months` : "What you'll pay"}</h3>
      <ChargeList rows={moveUpCharges(price, now)} fullCents={MAX_MARKETING_MONTHLY_CENTS} per="month" />
      <p className="mt-3 text-sm text-slate-400">Charged to the card you used before, instead of Leads Only. Cancel anytime.</p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const r = await switchToFullMax(token, price.dueCents).catch(() => ({ ok: false as const, error: "We lost the connection. Refresh this page to see if it went through before trying again." }));
          if (r.ok) window.location.href = r.url;
          else {
            setBusy(false);
            setError(r.error);
          }
        }}
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60 sm:w-auto"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {busy ? "Switching and setting up your site" : `Pay ${usd(price.dueCents)} and switch`}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
