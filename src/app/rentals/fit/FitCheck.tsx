"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, Loader2, Minus } from "lucide-react";
import { FIT_QUESTIONS, STAGE_CTA, STAGE_OPENING, comparisonsFor, stageFor, type FitAnswers, type FitStage } from "@/lib/rentals-fit";
import { recordFitCheck, sendPartnerInquiry } from "@/app/actions/rentals-fit";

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
  toteManagerIntro: string;
  max: string;
  maxFreeMonth: boolean;
}

const cta =
  "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
const quiet =
  "inline-flex min-h-14 items-center justify-center rounded-xl border-2 border-[#0E1A2B] px-6 text-lg font-bold text-[#0E1A2B] hover:bg-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/20";

function utm() {
  const q = new URLSearchParams(window.location.search);
  return { source: q.get("utm_source") ?? undefined, medium: q.get("utm_medium") ?? undefined, campaign: q.get("utm_campaign") ?? undefined };
}

/** Keep ?stage in the address bar (shareable), leaving utm_* alone. */
function setStageParam(stage: FitStage | null) {
  const url = new URL(window.location.href);
  if (stage) url.searchParams.set("stage", stage);
  else url.searchParams.delete("stage");
  window.history.replaceState(null, "", url.toString());
}

export default function FitCheck({ initialStage, prices }: { initialStage: FitStage | null; prices: FitPrices }) {
  const [answers, setAnswers] = useState<FitAnswers>({});
  const [step, setStep] = useState(0);
  const [stage, setStage] = useState<FitStage | null>(initialStage);
  const top = useRef<HTMLDivElement>(null);

  const restart = () => {
    setAnswers({});
    setStep(0);
    setStage(null);
    setStageParam(null);
    top.current?.scrollIntoView({ block: "start" });
  };

  const choose = (key: string) => {
    const q = FIT_QUESTIONS[step];
    const next = { ...answers, [q.key]: key };
    setAnswers(next);
    if (step < FIT_QUESTIONS.length - 1) {
      setStep(step + 1);
      return;
    }
    const s = stageFor(next);
    setStage(s);
    setStageParam(s);
    recordFitCheck(s, next, utm()).catch(() => undefined);
    top.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={top} className="scroll-mt-4">
      {stage ? (
        <Result stage={stage} answers={answers} answered={Object.keys(answers).length > 0} prices={prices} onRestart={restart} />
      ) : (
        <Questions step={step} answers={answers} onChoose={choose} onBack={() => setStep(Math.max(0, step - 1))} />
      )}
    </div>
  );
}

function Questions({ step, answers, onChoose, onBack }: { step: number; answers: FitAnswers; onChoose: (k: string) => void; onBack: () => void }) {
  const q = FIT_QUESTIONS[step];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step > 0) heading.current?.focus();
  }, [step]);
  return (
    <>
      <section className="bg-[#0E1A2B] pb-12 text-white sm:pb-16">
        <div className="mx-auto max-w-5xl px-4 pt-10 sm:pt-14">
          <h1 className="max-w-3xl text-[36px] font-extrabold leading-[1.05] tracking-tight sm:text-[52px]">Where is your tote rental business today?</h1>
          <p className="mt-4 max-w-2xl text-lg text-[#C3CEDD]">
            Four quick taps. Then see what one connected platform adds to what you already run, side by side with the tools most operators start with.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-4 py-10 sm:py-14" aria-live="polite">
        <div className="flex items-center gap-3">
          <ol className="flex flex-1 gap-1.5" aria-label={`Question ${step + 1} of ${FIT_QUESTIONS.length}`}>
            {FIT_QUESTIONS.map((x, i) => (
              <li key={x.key} className={`h-2 flex-1 rounded-full ${i <= step ? "bg-[#FFC42E]" : "bg-[#D5DCE6]"}`} />
            ))}
          </ol>
          <span className="text-sm font-bold tabular-nums text-[#56657B]">
            {step + 1} of {FIT_QUESTIONS.length}
          </span>
        </div>
        <h2 ref={heading} tabIndex={-1} className="mt-6 text-[26px] font-extrabold leading-tight outline-none sm:text-[32px]">
          {q.title}
        </h2>
        <div className="mt-6 grid gap-3">
          {q.options.map((o) => {
            const picked = answers[q.key] === o.key;
            return (
              <button
                key={o.key}
                type="button"
                onClick={() => onChoose(o.key)}
                className={`flex min-h-16 w-full items-center gap-4 rounded-2xl border-2 bg-white px-5 py-4 text-left text-lg font-bold transition-colors hover:border-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50 ${
                  picked ? "border-[#0E1A2B]" : "border-[#D5DCE6]"
                }`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${picked ? "border-[#0E1A2B] bg-[#FFC42E]" : "border-[#B5C0CF]"}`}>
                  {picked && <Check className="h-4 w-4" />}
                </span>
                {o.label}
              </button>
            );
          })}
        </div>
        {step > 0 && (
          <button type="button" onClick={onBack} className="mt-6 inline-flex items-center gap-2 text-base font-bold text-[#3F5068] hover:text-[#0E1A2B]">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
        )}
      </section>
    </>
  );
}

function Result({ stage, answers, answered, prices, onRestart }: { stage: FitStage; answers: FitAnswers; answered: boolean; prices: FitPrices; onRestart: () => void }) {
  const o = STAGE_OPENING[stage];
  const rows = comparisonsFor(stage);
  return (
    <>
      <section className="bg-[#0E1A2B] pb-12 text-white sm:pb-16">
        <div className="mx-auto max-w-5xl px-4 pt-10 sm:pt-14">
          <p className="inline-flex rounded-full bg-[#FFC42E] px-3 py-1 text-sm font-extrabold text-[#0E1A2B]">{o.label}</p>
          <h1 className="mt-4 max-w-3xl text-[34px] font-extrabold leading-[1.06] tracking-tight sm:text-[48px]">{o.headline}</h1>
          <p className="mt-4 max-w-2xl text-lg text-[#C3CEDD]">{o.body}</p>
          <p className="mt-6 text-base text-[#C3CEDD]">
            {answered ? "Not quite you? " : "Want this matched to your answers? "}
            <button type="button" onClick={onRestart} className="font-bold text-[#FFC42E] underline underline-offset-4 hover:text-[#FFD35C]">
              {answered ? "Start over" : "Take the 20-second check"}
            </button>
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:py-16" aria-labelledby="compare">
        <h2 id="compare" className="max-w-3xl text-[28px] font-extrabold leading-tight sm:text-[36px]">
          Basic single-purpose tools, or one connected platform
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">Every part of the core platform does more than one job. Tap any row to see how.</p>
        <div className="mt-8 grid gap-3">
          {rows.map((c, i) => (
            <details key={c.key} open={i === 0} className="group rounded-2xl border-2 border-[#D5DCE6] bg-white open:border-[#0E1A2B]">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-xl font-extrabold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50 [&::-webkit-details-marker]:hidden">
                {c.title}
                <ChevronDown className="h-6 w-6 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="grid gap-4 px-5 pb-5 md:grid-cols-[1fr_1.4fr]">
                <div className="rounded-xl bg-[#F0F3F7] p-4">
                  <p className="flex items-center gap-2 font-bold text-[#56657B]">
                    <Minus className="h-5 w-5" aria-hidden /> Basic setup
                  </p>
                  <p className="mt-2 text-base text-[#3F5068]">{c.basic}</p>
                </div>
                <div className="rounded-xl bg-[#0E1A2B] p-4 text-white">
                  <p className="flex items-center gap-2 font-bold text-[#FFC42E]">
                    <Check className="h-5 w-5" aria-hidden /> Storage Network
                  </p>
                  <ul className="mt-2 space-y-2 text-base text-[#E4E9F0]">
                    {c.integrated.map((t) => (
                      <li key={t} className="flex gap-2">
                        <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFC42E]" aria-hidden />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                  {c.note && <p className="mt-3 text-sm text-[#9FB0C6]">{c.note}</p>}
                </div>
              </div>
            </details>
          ))}
        </div>

        <aside className="mt-10 rounded-2xl border-2 border-dashed border-[#9FB0C6] bg-white p-5 sm:p-7" aria-labelledby="addon">
          <p className="text-sm font-bold text-[#56657B]">Optional add-on layer</p>
          <h3 id="addon" className="mt-1 text-2xl font-extrabold">MAX Marketing</h3>
          <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">
            Everything above is the core platform. When you&apos;re ready to add another layer of local demand on top of it, MAX Marketing finds people near you who are about to move, talks with
            them, and sends the ones ready to book into your dashboard and contacts.
          </p>
          <p className="mt-3 text-base font-bold">
            {prices.max}/month{prices.maxFreeMonth ? ", first month free" : ""}. Add it whenever you want, or never.
          </p>
          {stage === "3-volume" && (
            <Link href="/rentals/scale" className="mt-4 inline-flex font-bold underline underline-offset-4">
              How MAX Marketing works at your volume
            </Link>
          )}
        </aside>
      </section>

      <section className="border-t border-[#D5DCE6] bg-white" aria-labelledby="path">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">{stage === "3-network" ? <PartnerPath stage={stage} answers={answers} /> : <PricePath stage={stage} prices={prices} />}</div>
      </section>
    </>
  );
}

function Offer({ prices }: { prices: FitPrices }) {
  if (!prices.offer) return null;
  return (
    <p className="mt-3 inline-flex rounded-lg bg-[#FFF3D1] px-3 py-1.5 text-base font-bold">
      {prices.introPercent}% off your first {prices.introMonths} months. {prices.spotsLeft} {prices.spotsLeft === 1 ? "spot" : "spots"} left.
    </p>
  );
}

function PlanLine({ name, price, intro, offer, months, note }: { name: string; price: string; intro?: string; offer: boolean; months: number; note: string }) {
  return (
    <div className="rounded-2xl border-2 border-[#D5DCE6] p-5">
      <p className="text-lg font-extrabold">{name}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        {offer && intro ? (
          <>
            <s className="text-xl font-bold text-[#56657B]">{price}</s>
            <span className="text-3xl font-extrabold tabular-nums">{intro}</span>
            <span className="font-semibold text-[#56657B]">/month for {months} months</span>
          </>
        ) : (
          <>
            <span className="text-3xl font-extrabold tabular-nums">{price}</span>
            <span className="font-semibold text-[#56657B]">/month</span>
          </>
        )}
      </p>
      <p className="mt-2 text-base text-[#3F5068]">{note}</p>
    </div>
  );
}

function PricePath({ stage, prices: p }: { stage: Exclude<FitStage, "3-network">; prices: FitPrices }) {
  const go = STAGE_CTA[stage]!;
  return (
    <>
      <h2 id="path" className="text-[28px] font-extrabold leading-tight sm:text-[36px]">
        {stage === "1" ? "Start with no monthly cost" : stage === "2" ? "Keep your brand. Connect everything after checkout." : "Lock in your area"}
      </h2>
      {stage === "1" && (
        <>
          <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">
            Pay per booking: $0 a month, and Storage Network keeps {p.feeNow}% of each booking{p.feeNow !== p.fee ? ` for your first ${p.introMonths} months, then ${p.fee}%` : ""}. Nothing to pay until
            customers book. Switch to a monthly plan any time.
          </p>
          <Offer prices={p} />
        </>
      )}
      {stage !== "1" && (
        <>
          <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">
            {stage === "2"
              ? "Your website stays yours. Your booking site links right from it, and every booking flows into tote tracking, damage protection and customer emails."
              : "No contract, no setup fee. Pay per booking instead any time it suits you better."}
          </p>
          <Offer prices={p} />
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            {stage === "2" && (
              <PlanLine name="Tote Manager add-on" price={p.toteManager} intro={p.toteManagerIntro} offer={p.offer} months={p.introMonths} note="QR labels, scan-out and scan-in with photos, damage charges, customer packing lists." />
            )}
            <PlanLine name="Own-Brand" price={p.own} intro={p.ownIntro} offer={p.offer} months={p.introMonths} note="yourname.storage-network.app with your logo and color, linked from your own website." />
            <PlanLine name="City Site" price={p.city} intro={p.cityIntro} offer={p.offer} months={p.introMonths} note="Storage Network <your city>, featured on your city's main page." />
          </div>
        </>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href={go.href} className={cta}>
          {stage === "2" && !p.offer ? "Explore the platform" : go.label}
        </Link>
        {stage === "3-volume" && (
          <Link href="/rentals/scale" className={quiet}>
            Talk scaling
          </Link>
        )}
        {stage !== "3-volume" && (
          <Link href="/rentals" className={quiet}>
            See everything included
          </Link>
        )}
      </div>
    </>
  );
}

const field =
  "w-full rounded-xl border-2 border-[#D5DCE6] bg-white px-4 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8A97A9] focus:border-[#0E1A2B]";

function PartnerPath({ stage, answers }: { stage: FitStage; answers: FitAnswers }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", business: "", website: "", locations: "", message: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  if (state === "sent") {
    return (
      <div role="status">
        <h2 id="path" className="text-[28px] font-extrabold leading-tight sm:text-[36px]">
          Thanks, {f.name.split(" ")[0]}. We&apos;ll be in touch.
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-[#3F5068]">We&apos;ll reply to {f.email} within a business day. In the meantime, see how a network runs on Storage Network.</p>
        <Link href="/rentals/network" className={`${quiet} mt-6`}>
          How networks work
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h2 id="path" className="text-[28px] font-extrabold leading-tight sm:text-[36px]">
          Talk to us about partnering
        </h2>
        <p className="mt-3 text-lg text-[#3F5068]">
          Each of your locations or buyers gets its own booking site and dashboard under your name and logo, live the day they sign up. You set your cut of their bookings and choose who pays
          each location&apos;s plan.
        </p>
        <p className="mt-3 text-lg text-[#3F5068]">Tell us a little about what you&apos;ve built and we&apos;ll set up a time to talk.</p>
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
          const r = await sendPartnerInquiry(stage, answers, f, utm()).catch(() => ({ ok: false as const, error: "That didn't go through. Please try again." }));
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
            Phone <span className="sr-only">(optional)</span>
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
            Locations or buyers so far
            <input value={f.locations} onChange={set("locations")} className={field} placeholder="e.g. 6 cities" />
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
          Partner with Storage Network
        </button>
      </form>
    </div>
  );
}
