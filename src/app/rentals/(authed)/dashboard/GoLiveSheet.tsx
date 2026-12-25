"use client";

// Go live, for a business with no plan yet: pick the plan and pay in one
// place. Coming back from checkout, the dashboard publishes the site
// (?golive=1), so paying and going live are one step.

import { useEffect, useState } from "react";
import { ChevronRight, Loader2, X } from "lucide-react";
import { getMaxMarketingState, startMaxMarketing, startToteBusinessSubscription, type ToteBusiness } from "@/app/actions/tote-business";
import {
  INTRO_OFFER,
  MAX_FIRST_MONTH_PERCENT_OFF,
  MAX_MARKETING_MONTHLY_CENTS,
  TOTE_BUSINESS_PLANS,
  formatCents,
  inIntro,
  introCents,
  maxFirstMonthEligible,
  planPriceCents,
} from "@/lib/tote-business";

export default function GoLiveSheet({
  biz,
  missing,
  onClose,
}: {
  biz: ToteBusiness;
  /** What the site can't open without, and where to fix it */
  missing: { label: string; fix: () => void }[];
  onClose: () => void;
}) {
  const [pick, setPick] = useState<"core" | "max">("core");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Half-off months agreed with this business, if any
  const [agreed, setAgreed] = useState(0);
  useEffect(() => {
    getMaxMarketingState()
      .then((s) => setAgreed(s.introMonths ?? 0))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const price = planPriceCents(biz);
  const intro = !biz.installer_rate && inIntro(biz.intro_ends_at);
  const half = agreed > 0 || maxFirstMonthEligible(biz.max_marketing_status);
  const maxFirst = (MAX_MARKETING_MONTHLY_CENTS * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100;
  const core = {
    name: biz.installer_rate ? "Tote rentals, installer rate" : TOTE_BUSINESS_PLANS[biz.plan].name,
    now: intro ? introCents(price) : price,
    note: intro ? `${INTRO_OFFER.percentOff}% off intro price, then ${formatCents(price)}/month` : "Cancel any time",
    body: "Your booking site, payments, calendar and tote tracking. You bring in the customers.",
  };
  const max = {
    name: "MAX with Marketing",
    now: half ? maxFirst : MAX_MARKETING_MONTHLY_CENTS,
    note: half ? `First ${agreed > 1 ? `${agreed} months` : "month"}, then ${formatCents(MAX_MARKETING_MONTHLY_CENTS)}/month` : "Cancel any time",
    body: "Everything above, plus we look for customers in your area and send them to your booking site.",
  };
  const chosen = pick === "core" ? core : max;

  const pay = async () => {
    setBusy(true);
    setError("");
    const r = await (pick === "core" ? startToteBusinessSubscription(true) : startMaxMarketing("monthly", true)).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    window.location.href = r.url;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="golive-title">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div className="relative max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-800 bg-[#0B1220] p-5 sm:rounded-3xl sm:p-7">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-5 w-5" />
        </button>
        <h2 id="golive-title" className="pr-12 text-2xl font-black">
          {missing.length ? "Almost ready to go live" : "Pick your plan and go live"}
        </h2>
        {missing.length > 0 ? (
          <>
            <p className="mt-2 text-slate-300">Your site needs {missing.length === 1 ? "one more thing" : "these"} before customers can book:</p>
            <ul className="mt-4 space-y-2">
              {missing.map((m) => (
                <li key={m.label}>
                  <button type="button" onClick={m.fix} className="flex min-h-12 w-full items-center gap-2 rounded-xl bg-slate-800 px-4 text-left font-bold hover:bg-slate-700">
                    <span className="flex-1">{m.label}</span>
                    <ChevronRight className="h-4 w-4 text-yellow-400" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="mt-4 space-y-3" role="radiogroup" aria-label="Plan">
              {([["core", core], ["max", max]] as const).map(([id, o]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={pick === id}
                  onClick={() => setPick(id)}
                  className={`w-full rounded-2xl p-4 text-left ${pick === id ? "bg-yellow-400/10 ring-2 ring-yellow-400" : "bg-slate-900/70 ring-1 ring-slate-700 hover:ring-slate-500"}`}
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-extrabold">{o.name}</span>
                    <span className="text-xl font-black">
                      {formatCents(o.now)}
                      <span className="text-sm font-semibold text-slate-400">/month</span>
                    </span>
                  </span>
                  <span className="block text-sm text-slate-400">{o.note}</span>
                  <span className="mt-2 block text-sm text-slate-300">{o.body}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={pay} disabled={busy} className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-lg font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
              {busy && <Loader2 className="h-5 w-5 animate-spin" />} Pay {formatCents(chosen.now)} and go live
            </button>
            <p className="mt-2 text-center text-sm text-slate-400">Your site opens to the public once you&apos;ve paid. Secure checkout by Stripe.</p>
            {error && <p className="mt-2 text-center text-sm text-red-400" role="alert">{error}</p>}
          </>
        )}
      </div>
    </div>
  );
}
