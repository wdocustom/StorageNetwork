"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Loader2, ScanLine } from "lucide-react";
import { FIT_STEPS, STAGE_CHOICES, STAGE_CTA, STAGE_INTRO, handCounts, todayFor, type FitStage } from "@/lib/rentals-fit";
import { recordFitCheck, sendPartnerInquiry } from "@/app/actions/rentals-fit";

// /rentals/fit: one booking, two ways (content in src/lib/rentals-fit.ts).
// Phones flip between "your way today" and "on Storage Network" with a
// sticky switch; wider screens show both side by side.

export interface FitPrices {
  offer: boolean;
  spotsLeft: number;
  introPercent: number;
  introMonths: number;
  feeNow: number;
  fee: number;
  own: string;
  ownIntro: string;
  city: string;
  cityIntro: string;
  toteManager: string;
  max: string;
  maxHalfOff: boolean;
}

type View = "today" | "network";

const cta =
  "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";

function utm() {
  const q = new URLSearchParams(window.location.search);
  return { source: q.get("utm_source") ?? undefined, medium: q.get("utm_medium") ?? undefined, campaign: q.get("utm_campaign") ?? undefined };
}

export default function FitCheck({ initialStage, prices }: { initialStage: FitStage | null; prices: FitPrices }) {
  const [stage, setStage] = useState<FitStage>(initialStage ?? "2");
  const [picked, setPicked] = useState(initialStage !== null);
  const [view, setView] = useState<View>("today");
  const counts = handCounts(stage);

  const pick = (s: FitStage) => {
    setStage(s);
    setPicked(true);
    const url = new URL(window.location.href);
    url.searchParams.set("stage", s);
    window.history.replaceState(null, "", url.toString());
    recordFitCheck(s, { stage: s }, utm()).catch(() => undefined);
  };

  return (
    <>
      <section className="bg-[#0E1A2B] pb-10 text-white sm:pb-14">
        <div className="mx-auto max-w-5xl px-4 pt-10 sm:pt-14">
          <h1 className="max-w-3xl text-[40px] font-extrabold leading-[1.03] tracking-tight sm:text-[60px]">One booking, two ways.</h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#C3CEDD] sm:text-xl">
            Follow a single tote rental from the first message to the next customer. Count what you do by hand each way.
          </p>

          <fieldset className="mt-8">
            <legend className="text-lg font-bold">Where are you today?</legend>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              {STAGE_CHOICES.map((c) => {
                const on = picked && c.stage === stage;
                return (
                  <button
                    key={c.stage}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(c.stage)}
                    className={`min-h-[84px] rounded-xl border-2 px-3 py-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50 sm:px-4 ${
                      on ? "border-[#FFC42E] bg-[#FFC42E] text-[#0E1A2B]" : "border-[#2A3D5E] bg-[#13233A] text-white hover:border-[#4A6085]"
                    }`}
                  >
                    <span className="block text-base font-extrabold leading-snug sm:text-lg">{c.title}</span>
                    <span className={`mt-0.5 block text-sm leading-snug ${on ? "text-[#0E1A2B]/75" : "text-[#9FB0C6]"}`}>{c.detail}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </section>

      <section aria-labelledby="week" className="mx-auto max-w-5xl px-4 pt-10 sm:pt-14">
        <h2 id="week" className="sr-only">
          One booking, your way today and on Storage Network
        </h2>
        <p className="max-w-2xl text-lg leading-relaxed text-[#3F5068]">{STAGE_INTRO[stage]}</p>

        {/* The count, and on phones the switch. Sticky so it stays in view through the steps. */}
        <div className="sticky top-0 z-20 -mx-4 mt-6 border-b border-[#D5DCE6] bg-[#F5F7FA]/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div className="grid grid-cols-2 gap-2 md:gap-6" role="tablist" aria-label="Show">
            <Tally
              label="Your way today"
              count={counts.today}
              active={view === "today"}
              onClick={() => setView("today")}
              tone="today"
            />
            <Tally label="On Storage Network" count={counts.network} active={view === "network"} onClick={() => setView("network")} tone="network" />
          </div>
          <p className="mt-2 text-center text-sm font-semibold text-[#56657B] md:hidden">Tap either one to switch every step below</p>
        </div>

        <ol id="steps" className="relative mt-6 scroll-mt-32 md:mt-8">
          {FIT_STEPS.map((step, i) => {
            const t = todayFor(step, stage);
            return (
              <li key={step.key} className="relative grid grid-cols-[2.25rem_1fr] gap-x-3 pb-8 sm:grid-cols-[3rem_1fr] sm:gap-x-5">
                {i < FIT_STEPS.length - 1 && <span className="absolute bottom-0 left-[1.0625rem] top-10 w-0.5 bg-[#D5DCE6] sm:left-[1.4375rem] sm:top-12" aria-hidden />}
                <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#0E1A2B] text-base font-extrabold text-[#FFC42E] sm:h-12 sm:w-12 sm:text-xl">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xl font-extrabold leading-tight sm:pt-2.5 sm:text-2xl">
                    {step.title}
                  </h3>
                  <div className="mt-3 grid gap-3 md:grid-cols-2 md:gap-6">
                    <div className={`${view === "today" ? "" : "hidden"} rounded-xl border-2 border-[#D5DCE6] bg-white p-4 md:block`}>
                      <p className="mb-1 hidden text-sm font-bold text-[#56657B] md:block">Your way today</p>
                      <p className="text-base leading-relaxed text-[#3F5068]">{t.text}</p>
                      <HandList items={t.byHand} tone="today" />
                    </div>
                    <div className={`${view === "network" ? "" : "hidden"} rounded-xl bg-[#0E1A2B] p-4 text-white md:block`}>
                      <p className="mb-1 hidden text-sm font-bold text-[#FFC42E] md:block">On Storage Network</p>
                      <p className="text-base leading-relaxed text-[#E4E9F0]">{step.network.text}</p>
                      <HandList items={step.network.byHand} tone="network" />
                      {step.toteManager && (
                        <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-[#9FB0C6]">
                          <ScanLine className="h-4 w-4" aria-hidden /> Tote Manager, free with every plan
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mb-2 grid grid-cols-[2.25rem_1fr] gap-x-3 sm:grid-cols-[3rem_1fr] sm:gap-x-5">
          <span />
          <div className="rounded-xl bg-[#FFC42E] p-5 text-[#0E1A2B]">
            <p className="text-xl font-extrabold leading-snug sm:text-2xl">
              {counts.today} things by hand, down to {counts.network}. Every booking.
            </p>
            {view === "today" && (
              <button
                type="button"
                onClick={() => {
                  setView("network");
                  document.getElementById("steps")?.scrollIntoView({ block: "start" });
                }}
                className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-[#0E1A2B] px-5 text-lg font-extrabold text-white hover:bg-[#13233A] md:hidden"
              >
                Now see it on Storage Network
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="mt-12 border-t border-[#D5DCE6] bg-white sm:mt-16" aria-labelledby="path">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
          {stage === "3-network" ? <PartnerPath stage={stage} /> : <PlanPath stage={stage} prices={prices} />}

          <div className="mt-12 rounded-xl border-2 border-dashed border-[#B5C0CF] p-5 sm:p-6">
            <p className="text-lg font-extrabold">When you want more bookings on top: MAX with Marketing</p>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-[#3F5068]">
              The third plan. Everything above, plus we find people near you who are about to move, talk with them, and send you the ones ready to book. {prices.max}/month
              with your plan included{prices.maxHalfOff ? ", first month half off" : ""}. Nothing above needs it.
            </p>
            {stage === "3-volume" && (
              <Link href="/rentals/scale" className="mt-3 inline-flex font-bold underline underline-offset-4">
                How it works at your volume
              </Link>
            )}
            {(stage === "2" || stage === "3-volume") && (
              <p className="mt-3 text-base text-[#3F5068]">
                Keeping your own website and booking instead?{" "}
                <Link href="/max" className="font-bold text-[#0E1A2B] underline underline-offset-4">
                  MAX Marketing on its own, $179/month
                </Link>
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function Tally({ label, count, active, onClick, tone }: { label: string; count: number; active: boolean; onClick: () => void; tone: View }) {
  const dark = tone === "network";
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50 md:cursor-default md:px-5 md:py-4 ${
        dark ? "border-[#0E1A2B] bg-[#0E1A2B] text-white" : "border-[#D5DCE6] bg-white text-[#0E1A2B]"
      } ${active ? "ring-4 ring-[#FFC42E] md:ring-0" : "opacity-60 md:opacity-100"}`}
    >
      <span className={`text-4xl font-extrabold leading-none tabular-nums md:text-6xl ${dark ? "text-[#FFC42E]" : ""}`}>{count}</span>
      <span className="text-sm font-bold leading-tight md:text-lg">
        <span className="md:hidden">{dark ? "Storage Network" : "Today"}</span>
        <span className="hidden md:inline">{label}</span>
        <span className={`block font-semibold ${dark ? "text-[#9FB0C6]" : "text-[#56657B]"}`}>by hand</span>
      </span>
    </button>
  );
}

function HandList({ items, tone }: { items: string[]; tone: View }) {
  if (!items.length) {
    return <p className={`mt-3 text-sm font-bold ${tone === "network" ? "text-[#FFC42E]" : "text-[#56657B]"}`}>{tone === "network" ? "Nothing for you to do" : "Nothing for you here, but nothing for them either"}</p>;
  }
  return (
    <ul className="mt-3 space-y-1.5" aria-label="What you do by hand">
      {items.map((x) => (
        <li key={x} className={`flex items-center gap-2 text-sm font-bold ${tone === "network" ? "text-white" : "text-[#0E1A2B]"}`}>
          <span className={`h-4 w-4 shrink-0 rounded border-2 ${tone === "network" ? "border-[#FFC42E]" : "border-[#8A97A9]"}`} aria-hidden />
          {x}
        </li>
      ))}
    </ul>
  );
}

function Price({ full, intro, offer, months }: { full: string; intro: string; offer: boolean; months: number }) {
  if (!offer) {
    return (
      <span className="flex items-baseline gap-2">
        <span className="text-5xl font-extrabold tabular-nums">{full}</span>
        <span className="text-lg font-semibold text-[#56657B]">/month</span>
      </span>
    );
  }
  return (
    <span className="block">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <s className="text-2xl font-bold text-[#56657B]">{full}</s>
        <span className="text-5xl font-extrabold tabular-nums">{intro}</span>
        <span className="text-lg font-semibold text-[#56657B]">/month</span>
      </span>
      <span className="mt-1 block text-base font-semibold text-[#56657B]">
        First {months} months, then {full}
      </span>
    </span>
  );
}

function PlanPath({ stage, prices: p }: { stage: Exclude<FitStage, "3-network">; prices: FitPrices }) {
  const go = STAGE_CTA[stage]!;
  const plan =
    stage === "1"
      ? null
      : stage === "2"
        ? { name: "Own-Brand", full: p.own, intro: p.ownIntro, what: "Your booking site at yourname.storage-network.app with your logo and color. Point your website's Book button at it." }
        : { name: "City Site", full: p.city, intro: p.cityIntro, what: "Storage Network <your city>, featured on your city's main page and matched to movers by ZIP code." };
  return (
    <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr]">
      <div>
        <h2 id="path" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
          {stage === "1" ? "Start with nothing to pay up front" : stage === "2" ? "Keep your website. Swap the busywork." : "Lock in your city"}
        </h2>
        <div className="mt-6 rounded-2xl border-2 border-[#0E1A2B] p-5 sm:p-7">
          <p className="text-lg font-extrabold">{plan ? plan.name : "Pay per booking"}</p>
          <div className="mt-2">
            {plan ? (
              <Price full={plan.full} intro={plan.intro} offer={p.offer} months={p.introMonths} />
            ) : (
              <span className="block">
                <span className="flex items-baseline gap-2">
                  <span className="text-5xl font-extrabold">$0</span>
                  <span className="text-lg font-semibold text-[#56657B]">/month</span>
                </span>
                <span className="mt-1 block text-base font-semibold text-[#56657B]">
                  {p.feeNow}% of each booking{p.feeNow !== p.fee ? ` for ${p.introMonths} months, then ${p.fee}%` : ""}. Nothing until customers book.
                </span>
              </span>
            )}
          </div>
          <p className="mt-4 text-base leading-relaxed text-[#3F5068]">
            {plan ? plan.what : "Your own booking site with card payments, signed agreements, scheduling and customer emails. Switch to a monthly plan whenever it costs less."}
          </p>
          <p className="mt-4 border-t border-[#D5DCE6] pt-4 text-base leading-relaxed text-[#3F5068]">
            <strong className="text-[#0E1A2B]">
              Tote Manager included free <s className="font-semibold text-[#56657B]">({p.toteManager}/month value)</s>:
            </strong>{" "}
            the scanning, photos, damage charges and packing lists in steps 3 to 6.
          </p>
          {p.offer && (
            <p className="mt-4 rounded-lg bg-[#FFF3D1] px-3 py-2 text-base font-bold">
              {p.introPercent}% off your first {p.introMonths} months: {p.spotsLeft} {p.spotsLeft === 1 ? "spot" : "spots"} left
            </p>
          )}
          <Link href={go.href} className={`${cta} mt-6 w-full sm:w-auto`}>
            {go.label}
          </Link>
          <p className="mt-3 text-sm text-[#56657B]">No contract, no setup fee. Build your site and look around before you pay anything.</p>
        </div>
      </div>
      <div className="lg:pt-16">
        <p className="text-lg font-extrabold">Other ways to start</p>
        <ul className="mt-3 divide-y divide-[#D5DCE6] border-y border-[#D5DCE6]">
          {stage !== "1" && (
            <li className="py-4">
              <p className="font-bold">Pay per booking: $0/month</p>
              <p className="text-base text-[#3F5068]">
                {p.feeNow}% of each booking{p.feeNow !== p.fee ? `, ${p.fee}% after ${p.introMonths} months` : ""}. Good while you&apos;re slow.
              </p>
            </li>
          )}
          {stage !== "2" && (
            <li className="py-4">
              <p className="font-bold">Own-Brand: {p.own}/month</p>
              <p className="text-base text-[#3F5068]">Your name, logo and color on your booking site.</p>
            </li>
          )}
          {stage !== "3-volume" && (
            <li className="py-4">
              <p className="font-bold">City Site: {p.city}/month</p>
              <p className="text-base text-[#3F5068]">Storage Network &lt;your city&gt;, featured on your city&apos;s main page.</p>
            </li>
          )}
        </ul>
        <Link href="/rentals" className="mt-4 inline-flex font-bold underline underline-offset-4">
          See everything that&apos;s included
        </Link>
      </div>
    </div>
  );
}

const field =
  "w-full rounded-xl border-2 border-[#D5DCE6] bg-white px-4 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8A97A9] focus:border-[#0E1A2B]";

function PartnerPath({ stage }: { stage: FitStage }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", business: "", website: "", locations: "", message: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  if (state === "sent") {
    return (
      <div role="status">
        <h2 id="path" className="flex items-center gap-3 text-[30px] font-extrabold leading-tight sm:text-[40px]">
          <Check className="h-9 w-9 shrink-0 rounded-full bg-[#FFC42E] p-1.5" aria-hidden /> Sent. We&apos;ll reply within a business day.
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">We&apos;ll write to {f.email}. Meanwhile, here&apos;s how a network runs on Storage Network.</p>
        <Link href="/rentals/network" className="mt-4 inline-flex font-bold underline underline-offset-4">
          How networks work
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h2 id="path" className="text-[30px] font-extrabold leading-tight sm:text-[40px]">
          Talk to us about partnering
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-[#3F5068]">
          Every location or buyer you launch gets the week above from day one: their own booking site and dashboard under your name and logo. You set your cut of their bookings and
          choose who pays each location&apos;s plan.
        </p>
        <p className="mt-3 text-lg leading-relaxed text-[#3F5068]">Tell us what you&apos;ve built and we&apos;ll set up a time to talk.</p>
        <Link href="/rentals/network" className="mt-4 inline-flex font-bold underline underline-offset-4">
          How networks work
        </Link>
      </div>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setState("sending");
          setError("");
          const r = await sendPartnerInquiry(stage, { stage }, f, utm()).catch(() => ({ ok: false as const, error: "That didn't go through. Please try again." }));
          if (r.ok) setState("sent");
          else {
            setState("idle");
            setError(r.error);
          }
        }}
      >
        <label className="grid gap-1 font-bold">
          Your name
          <input required autoComplete="name" value={f.name} onChange={set("name")} className={field} />
        </label>
        <label className="grid gap-1 font-bold">
          Email
          <input required type="email" autoComplete="email" value={f.email} onChange={set("email")} className={field} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 font-bold">
            Phone
            <input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} className={field} placeholder="Optional" />
          </label>
          <label className="grid gap-1 font-bold">
            Business or brand
            <input autoComplete="organization" value={f.business} onChange={set("business")} className={field} placeholder="Optional" />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 font-bold">
            Website
            <input type="url" inputMode="url" value={f.website} onChange={set("website")} className={field} placeholder="Optional" />
          </label>
          <label className="grid gap-1 font-bold">
            How many locations or buyers
            <input value={f.locations} onChange={set("locations")} className={field} placeholder="For example, 6 cities" />
          </label>
        </div>
        <label className="grid gap-1 font-bold">
          Anything else
          <textarea rows={3} value={f.message} onChange={set("message")} className={field} placeholder="Optional" />
        </label>
        {error && (
          <p className="text-base font-bold text-red-700" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={state === "sending"} className={`${cta} mt-2 disabled:opacity-60`}>
          {state === "sending" && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
          Send to Storage Network
        </button>
      </form>
    </div>
  );
}
