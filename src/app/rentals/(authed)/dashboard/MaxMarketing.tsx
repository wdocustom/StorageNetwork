"use client";

// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing: an add-on on the dashboard home, right under the tiles once
// they're live. Tapping it opens the pitch: we go out and find your customers
// in local conversations, among realtors, movers and property managers, on
// moving-supply pages and by email, and send them to you.
// "Start" ($249/mo, or annual at 10 months) opens Stripe Checkout for the
// subscription; the webhook flips max_marketing_status and emails the team.
// MAX with Marketing includes the Storage Network plan: the business's own
// monthly plan stops when it starts (tote-business-billing maxPlanHandover).
// A first monthly checkout gets the first month half off.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { AlertTriangle, BookOpenText, Check, Loader2, Mail, Megaphone, MessageCircle, Store, Users, X } from "lucide-react";

const MONTHLY = 249;
const ANNUAL = MONTHLY * 10;
const SAVINGS = MONTHLY * 12 - ANNUAL;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
import { MyBillLine } from "./MyPlanBill";
import { MAX_FIRST_MONTH_PERCENT_OFF, maxFirstMonthEligible } from "@/lib/tote-business";
const FIRST_MONTH = (MONTHLY * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100;
import { getMaxMarketingState, openToteBusinessBillingPortal, startMaxMarketing, type MaxMarketingState } from "@/app/actions/tote-business";

const POINTS: { icon: React.ReactNode; title: string; body: string; live?: boolean }[] = [
  {
    icon: <MessageCircle className="h-5 w-5" />,
    title: "We start the conversation and keep it going",
    body: "People in your area post about moving every day. We reply, stay in the conversation and encourage them to book, then send your business name and link in a DM or comment.",
  },
  {
    icon: <Users className="h-5 w-5" />,
    title: "We reach everyone around a move",
    body: "Not just the person moving. We also talk to realtors, moving companies and property managers in your area, so your name comes up from every direction.",
  },
  {
    icon: <Store className="h-5 w-5" />,
    title: "We show up where people shop for boxes",
    body: "On pages that sell totes and moving supplies, we make the case that renting totes is the smarter move, and that you're who to rent from.",
  },
  {
    icon: <Mail className="h-5 w-5" />,
    title: "Emails that follow up for you",
    body: "Quote reminders, moving-day tips and win-back offers go out on their own, timed to each customer's move, so no lead goes cold.",
  },
  {
    icon: <BookOpenText className="h-5 w-5" />,
    title: "Pages that sell against cardboard",
    body: "Local moving guides on the pain of boxes: tape, collapses, the curb pile after. They rank in your city and send readers straight to your booking site.",
    live: true,
  },
];

export default function MaxMarketing({
  name,
  initialStatus,
  open,
  setOpen,
  live,
  quiet,
  payingCents,
  onGoLive,
}: {
  name: string;
  initialStatus?: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Their booking site is public */
  live: boolean;
  /** Live with nothing booked ahead */
  quiet: boolean;
  /** Their own monthly plan today, which MAX replaces (null: none, or it isn't a flat price) */
  payingCents: number | null;
  onGoLive: () => void;
}) {
  // Start from the status the dashboard already loaded, so an active tile
  // never flashes "Locked" while the full state is fetched.
  const [st, setSt] = useState<MaxMarketingState>({ status: (initialStatus as MaxMarketingState["status"]) ?? "none", plan: null });
  const [plan, setPlan] = useState<"monthly" | "annual">("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Back from Stripe: the webhook may land a moment after the redirect.
  const [justPaid, setJustPaid] = useState(false);
  const on = st.status === "active" || st.status === "trialing";
  // Never had it: the first month half off (monthly)
  const agreed = st.introMonths ?? 0;
  const halfOff = agreed > 0 || maxFirstMonthEligible(st.status);
  const firstHalf = halfOff && plan === "monthly";

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const back = q.get("max");
    if (back) {
      setOpen(true);
      if (back === "success") setJustPaid(true);
      q.delete("max");
      const rest = q.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
    }
    let tries = back === "success" ? 6 : 1;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      getMaxMarketingState()
        .then((v) => {
          setSt(v);
          if (v.plan) setPlan(v.plan);
          if (--tries > 0 && v.status !== "active" && v.status !== "trialing") timer = setTimeout(load, 2500);
        })
        .catch(() => {});
    load();
    return () => clearTimeout(timer);
  }, [setOpen]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [open, setOpen]);

  const go = async (fn: () => Promise<{ ok: true; url: string } | { ok: false; error: string }>) => {
    setBusy(true);
    setError("");
    const r = await fn().catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    window.location.href = r.url;
  };
  const priceLabel = (p: "monthly" | "annual") => (p === "annual" ? `${usd(ANNUAL)} / year` : `${usd(MONTHLY)} / month`);

  return (
    <>
      {/* The tile: muted, locked, a slow shimmer */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`group relative mt-1 flex w-full items-center overflow-hidden rounded-2xl border text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
          on ? "gap-3 border-slate-800 bg-slate-900/60 px-3.5 py-3 hover:border-yellow-400/60" : "gap-4 border-dashed p-4 border-slate-700 bg-slate-900/40 hover:border-yellow-400/50 hover:bg-slate-900/70"
        }`}
        aria-label={on ? "MAX with Marketing is on. See details." : "MAX with Marketing. See what it does."}
      >
        {!on && <span
          className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-yellow-300/[0.07] to-transparent motion-safe:animate-[maxshine_4.5s_ease-in-out_infinite]"
          aria-hidden
        />}
        <span className={`relative flex shrink-0 items-center justify-center ${on ? "text-yellow-400" : "h-12 w-12 rounded-xl bg-gradient-to-br from-yellow-400/25 to-cyan-400/10 text-yellow-300/80 ring-1 ring-yellow-400/20"}`}>
          <Megaphone className={on ? "h-5 w-5" : "h-6 w-6"} />
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`tracking-tight ${on ? "font-bold text-white" : "text-lg font-black"} ${on ? "" : "text-slate-200"}`}>
              MAX with <span className={on ? "" : "text-yellow-300/80"}>Marketing</span>
            </span>
            {on ? (
              <span className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                <Check className="h-3 w-3" /> Active
              </span>
            ) : st.status === "past_due" ? (
              <span className="flex items-center gap-1 rounded-full bg-red-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-red-300">
                <AlertTriangle className="h-3 w-3" /> Payment failed
              </span>
            ) : (
              <span className="whitespace-nowrap rounded-full bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-200">
                {halfOff ? `${usd(FIRST_MONTH)} first month` : "Add-on"}
              </span>
            )}
          </span>
          <span className={`mt-0.5 block text-sm ${on ? "text-slate-400" : "text-slate-300"}`}>
            {on ? "We're out finding your customers." : quiet ? "Nothing booked ahead? We'll look for customers in your area and send them to you." : "We find customers in your area and send them to your booking site."}
          </span>
        </span>
        <span className="relative hidden shrink-0 items-center -space-x-2 opacity-60 sm:flex" aria-hidden>
          {[MessageCircle, Mail, BookOpenText].map((I, i) => (
            <span key={i} className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-slate-400 ring-2 ring-slate-950">
              <I className="h-4 w-4" />
            </span>
          ))}
        </span>
      </button>
      <style>{`@keyframes maxshine { 0%, 55% { transform: translateX(0) skewX(-12deg); } 100% { transform: translateX(420%) skewX(-12deg); } }`}</style>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="max-title">
          <div className="absolute inset-0" onClick={() => setOpen(false)} aria-hidden />
          <div className="relative max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-800 bg-[#0B1220] shadow-2xl sm:rounded-3xl">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/rentals/max-marketing.webp" alt="" className="aspect-[16/9] w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/20 to-transparent" aria-hidden />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70"
              >
                <X className="h-5 w-5" />
              </button>
              {on && (
                <span className="absolute left-4 top-4 flex items-center gap-1.5 rounded-full bg-yellow-400 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg">
                  <Check className="h-3.5 w-3.5" /> Active
                </span>
              )}
            </div>

            <div className="-mt-8 px-5 pb-6 sm:px-7">
              <h2 id="max-title" className="relative text-3xl font-black tracking-tight sm:text-4xl">
                MAX with <span className="text-yellow-400">Marketing</span>
              </h2>
              <p className="mt-2 text-lg leading-snug text-slate-300">
                We go out and find {name}&apos;s customers, then bring them back to you. <b className="text-white">We are your lead generator, outreach manager and sales team.</b>
              </p>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
                Built for high achievers who want to scale fast and stay focused on the physical work. Sales and social media outreach is the biggest time suck in this business, and we all agree it has to happen to get to the next level. Hand it to us.
              </p>

              <ul className="mt-5 space-y-3">
                {POINTS.map((p) => (
                  <li key={p.title} className="flex gap-3 rounded-2xl bg-slate-900/70 p-3.5 ring-1 ring-slate-800">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">{p.icon}</span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 font-extrabold">
                        {p.title}
                        {p.live && <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">Already working for you</span>}
                      </span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-slate-400">{p.body}</span>
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 grid grid-cols-3 divide-x divide-slate-800 rounded-2xl bg-slate-900/70 py-3 text-center ring-1 ring-slate-800">
                {[
                  ["24/7", "Outreach"],
                  ["3", "Channels"],
                  ["0", "Hours of your time"],
                ].map(([v, k]) => (
                  <div key={k} className="px-2">
                    <p className="text-2xl font-black text-yellow-400">{v}</p>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{k}</p>
                  </div>
                ))}
              </div>

              <p className="mt-5 text-center text-sm text-slate-400">You run the totes. We bring the customers.</p>
              {on || justPaid ? (
                <div className="mt-3 rounded-xl bg-emerald-400/10 px-4 py-3 text-center ring-1 ring-emerald-400/25" role="status">
                  <p className="flex items-center justify-center gap-2 font-bold text-emerald-300">
                    {on ? <Check className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin" />}
                    {on ? "MAX with Marketing is on" : "Payment received. Turning it on…"}
                  </p>
                  <p className="mt-1 text-sm text-emerald-200/80">Our team will reach out to kick off your campaigns.</p>
                  {!live && (
                    <>
                      <p className="mt-3 font-semibold text-white">One step left: open your site, so the customers we find can book.</p>
                      <button type="button" onClick={onGoLive} className="mt-2 min-h-11 rounded-lg bg-yellow-400 px-6 font-bold text-slate-950 hover:bg-yellow-300">
                        Go live
                      </button>
                    </>
                  )}
                  {on && <MyBillLine />}
                  {on && (
                    <button type="button" onClick={() => go(openToteBusinessBillingPortal)} disabled={busy} className="mt-2 text-sm font-semibold text-slate-300 underline underline-offset-4 hover:text-white">
                      Manage billing
                    </button>
                  )}
                </div>
              ) : st.status === "past_due" ? (
                <button
                  type="button"
                  onClick={() => go(openToteBusinessBillingPortal)}
                  disabled={busy}
                  className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-base font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <AlertTriangle className="h-5 w-5" />} Payment failed: update your card
                </button>
              ) : (
                <>
                  <p className="mt-4 rounded-xl bg-emerald-400/10 px-4 py-2.5 text-center text-sm font-bold text-emerald-300 ring-1 ring-emerald-400/25">
                    {st.networkCovered
                      ? "Your network keeps paying your plan. This adds MAX with Marketing."
                      : payingCents
                        ? `Replaces your ${usd(payingCents / 100)}/month plan, so it's ${usd(MONTHLY - payingCents / 100)} more a month. Unused days are credited.`
                        : "Includes your Storage Network plan. There's no separate monthly plan to pay."}
                    {halfOff ? (agreed > 1 ? ` Half off your first ${agreed} months on monthly: ${usd(FIRST_MONTH)}/month.` : ` First month half off on monthly: ${usd(FIRST_MONTH)}.`) : ""}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Billing">
                    {(
                      [
                        ["monthly", "Monthly", usd(MONTHLY), "/ month", halfOff ? (agreed > 1 ? `${agreed} months ½ off` : "1st month ½ off") : null, halfOff ? `${usd(FIRST_MONTH)} your first ${agreed > 1 ? `${agreed} months` : "month"}` : "Cancel any time"],
                        ["annual", "Annual", usd(ANNUAL), "/ year", `Save ${usd(SAVINGS)}`, "Pay for 10 months, get 12"],
                      ] as const
                    ).map(([v, label, price, per, save, sub]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={plan === v}
                        onClick={() => setPlan(v)}
                        className={`relative rounded-xl p-3 text-left transition ${
                          plan === v ? "bg-yellow-400/10 ring-2 ring-yellow-400" : "bg-slate-900/70 ring-1 ring-slate-800 hover:ring-slate-600"
                        }`}
                      >
                        {save && (
                          <span className="absolute -top-2.5 right-2 rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                            {save}
                          </span>
                        )}
                        <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">{label}</span>
                        <span className="mt-0.5 block text-xl font-black text-white">
                          {price} <span className="text-sm font-semibold text-slate-400">{per}</span>
                        </span>
                        <span className="block text-xs text-slate-500">{sub}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => go(() => startMaxMarketing(plan))}
                    disabled={busy}
                    className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-base font-black text-slate-950 shadow-lg shadow-yellow-400/20 hover:bg-yellow-300 disabled:opacity-60"
                  >
                    {busy && <Loader2 className="h-5 w-5 animate-spin" />}
                    {firstHalf ? `Start · ${usd(FIRST_MONTH)} ${agreed > 1 ? "a month" : "first month"}` : `Start · ${priceLabel(plan)}`}
                  </button>
                  <p className="mt-2 text-center text-xs text-slate-500">
                    {firstHalf ? `Then ${priceLabel(plan)}. ` : ""}Secure checkout by Stripe. Cancel any time from Manage billing.
                  </p>
                </>
              )}
              {error && (
                <p className="mt-2 text-center text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
