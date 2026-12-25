"use client";

// Signup for tote rental businesses, in three short steps so the first one
// is light on a phone: (1) city and email, (2) plan, (3) name, subdomain
// and, last, a password.
//
// Credentials never touch the URL: every step is a POST form whose submit is
// handled here, and its button stays disabled until this script is running
// (a slow in-app browser could otherwise submit the bare HTML form, which
// browsers send as GET, query string and all). The password field only
// exists on step 3, which only this script can reach.
//
// From a lead pack (?pack=<token>) the business name and area come filled in
// and the plan step is skipped (it can still be changed); the rest of the
// pack carries over when the business is created. MAX with Marketing is the
// own-brand site plus MAX: after signup its checkout opens on the dashboard. No plan is picked for
// anyone else unless the link they tapped named one.
//
// The page is cached for everyone, so whether the visitor is signed in (and
// already runs a business) is asked here, after load.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink, Loader2, X } from "lucide-react";
import { checkToteBusinessSlug, getJoinState, getPackSignup, onboardToteBusiness } from "@/app/actions/tote-business";
import {
  INTRO_OFFER,
  MAX_FIRST_MONTH_PERCENT_OFF,
  MAX_MARKETING_MONTHLY_CENTS,
  PLAN_INCLUDES,
  SIGNUP_STAGES,
  TOTE_RACK_ADDON,
  introCents,
  TOTE_BUSINESS_PLANS,
  TOTE_BUSINESS_ROOT_DOMAIN,
  citySlugSuggestions,
  formatCents,
  readSignupStage,
  splitCity,
  storefrontUrl,
  suggestSlug,
  titleCase,
  type SignupStage,
  type ToteBusinessPlan,
} from "@/lib/tote-business";
import { trackFunnel } from "@/lib/rentals-funnel-client";

const field =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const primary =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Our sample booking sites, one per plan */
const SAMPLE: Record<ToteBusinessPlan, string> = { network: storefrontUrl("demo-bellevue"), own_brand: storefrontUrl("demo-totes") };

export default function RentalsJoinClient({ introOpen, blueprintOffer }: { introOpen: boolean; blueprintOffer: string | null }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [plan, setPlan] = useState<ToteBusinessPlan | null>(null);
  // MAX with Marketing: an own-brand site, then MAX's checkout on the dashboard
  const [max, setMax] = useState(false);
  const [stage, setStage] = useState<SignupStage | null>(null);
  const [pack, setPack] = useState<{ token: string; name: string; slug: string; partners: number } | null>(null);
  const [f, setF] = useState({ business: "", slug: "", name: "", email: "", password: "", city: "", state: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ ok: boolean; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isCity = plan === "network";

  // From the sales page: ?plan=network|own_brand and ?city=…; then who's here
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("plan");
    if (p === "network" || p === "own_brand") setPlan(p);
    if (p === "max") {
      setPlan("own_brand");
      setMax(true);
    }
    const c = q.get("city")?.slice(0, 60);
    if (c) setF((x) => ({ ...x, ...splitCity(c) }));
    setStage(readSignupStage(q.get("stage")));
    const token = q.get("pack");
    if (token) {
      getPackSignup(token)
        .then((k) => {
          if (!k) return;
          setPack({ token, name: k.name, slug: k.slug, partners: k.partners });
          setPlan((x) => x ?? "own_brand");
          // Anything typed while this loaded stays
          setF((x) => ({ ...x, business: x.business || k.name, city: x.city || k.city, state: x.state || k.state, email: x.email || (k.email ?? "") }));
        })
        .catch(() => {})
        .finally(() => setReady(true));
    } else setReady(true);
    getJoinState()
      .then((s) => {
        if (s.hasBusiness) window.location.replace(p === "max" ? "/rentals/dashboard?max=monthly" : "/rentals/dashboard");
        // Rack installers: set up from their profile, at the installer rate
        else if (s.installer && !token) window.location.replace(`/dashboard/tote-rentals${p === "max" ? "?plan=max" : ""}`);
        else setSignedIn(s.signedIn);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    trackFunnel(step === 1 ? "join_step_1" : step === 2 ? "join_step_2" : "join_step_3_view");
  }, [step]);

  // The subdomain follows the city (city site) or the business name (own brand) until edited by hand.
  useEffect(() => {
    if (slugEdited) return;
    const next = isCity ? (citySlugSuggestions(f.city, f.state)[0] ?? suggestSlug(f.city)) : pack && f.business === pack.name ? pack.slug : suggestSlug(f.business);
    setF((x) => (x.slug === next ? x : { ...x, slug: next }));
  }, [isCity, f.city, f.state, f.business, slugEdited, pack]);

  // Live subdomain check on the last step, debounced. A taken city name falls to "city-st".
  useEffect(() => {
    if (step !== 3 || !f.slug) {
      setSlugCheck(null);
      return;
    }
    const t = setTimeout(async () => {
      const res = await checkToteBusinessSlug(f.slug).catch(() => null);
      if (res && !res.ok && isCity && !slugEdited) {
        for (const alt of citySlugSuggestions(f.city, f.state).filter((s) => s !== f.slug)) {
          if ((await checkToteBusinessSlug(alt).catch(() => null))?.ok) {
            setF((x) => ({ ...x, slug: alt }));
            return;
          }
        }
      }
      setSlugCheck(res);
    }, 350);
    return () => clearTimeout(t);
  }, [step, f.slug, isCity, slugEdited, f.city, f.state]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = (s: 1 | 2 | 3) => {
    setError("");
    setStep(s);
    window.scrollTo({ top: 0 });
  };

  const stepOne = (e: React.FormEvent) => {
    e.preventDefault();
    // "Austin, TX" typed in the city box fills both
    const place = splitCity(f.city);
    const state = f.state.trim() || place.state;
    if (!place.city || !state) return setError("Enter your city and state.");
    setF((x) => ({ ...x, city: place.city, state }));
    if (!signedIn && !EMAIL_RE.test(f.email.trim())) return setError("Enter a valid email.");
    go(pack ? 3 : 2);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return go(2);
    setBusy(true);
    setError("");
    const res = await onboardToteBusiness({
      plan,
      businessName: f.business,
      slug: f.slug,
      ownerName: f.name,
      email: f.email,
      password: f.password,
      city: f.city,
      state: f.state,
      stage,
      packToken: pack?.token ?? null,
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    if (!signedIn) {
      // Loaded only now: the sign-in client isn't needed to show the page
      const { getSupabaseBrowserClient } = await import("@/lib/supabase-browser");
      await getSupabaseBrowserClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
    }
    window.location.href = max ? `${res.redirectUrl}?max=monthly` : res.redirectUrl;
  };

  const errorLine = error && (
    <p className="text-sm font-semibold text-red-400" role="alert">
      {error}
    </p>
  );
  const back = (to: 1 | 2) => (
    <button type="button" onClick={() => go(to)} className="flex items-center gap-1 text-sm font-semibold text-slate-400 hover:text-white">
      <ArrowLeft className="h-4 w-4" /> Back
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:py-10">
      <div className="mx-auto max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-widest text-yellow-400">For tote rental businesses</p>
        <h1 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">
          {pack ? `${pack.name}, your booking site is ready to build.` : "Your tote rental booking site, ready today."}
        </h1>
        <p className="mt-3 text-lg text-slate-300">
          {pack
            ? `Your name, area, packages, what we found on your website${pack.partners > 0 ? ` and the ${pack.partners} ${pack.partners === 1 ? "partner" : "partners"} we found` : ""} carry over. No card needed until you ${max ? "turn MAX on" : "go live"}.`
            : `Set it up free. No card needed until you ${max ? "turn MAX on" : "go live"}.`}
        </p>
        {introOpen && !max && (
          <p className="mt-3 inline-flex rounded-full bg-yellow-400 px-3 py-1 text-sm font-extrabold text-slate-950">
            {INTRO_OFFER.percentOff}% off your first {INTRO_OFFER.months} months, applied for you
          </p>
        )}

        <div className="mt-6 flex items-center justify-between gap-4">
          <a href={SAMPLE[plan ?? "own_brand"]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-bold text-yellow-400 underline underline-offset-4">
            See a live sample booking page <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
          <span className="shrink-0 text-sm font-semibold text-slate-400">{pack ? `Step ${step === 1 ? 1 : 2} of 2` : `Step ${step} of 3`}</span>
        </div>

        {step === 1 && (
          <form method="post" onSubmit={stepOne} className="mt-6 space-y-4" noValidate>
            <p className="text-lg font-extrabold">Where do you deliver?</p>
            <div className="grid grid-cols-[1fr_5.5rem] gap-3">
              <input className={field} placeholder="City" aria-label="City" name="city" required value={f.city} onChange={set("city")} autoComplete="address-level2" />
              <input className={field} placeholder="State" aria-label="State" name="state" required maxLength={30} value={f.state} onChange={set("state")} autoComplete="address-level1" />
            </div>
            {!signedIn && (
              <input className={field} type="email" inputMode="email" placeholder="Email" aria-label="Email" name="email" required value={f.email} onChange={set("email")} autoComplete="email" />
            )}
            {!pack && (
              <fieldset>
                <legend className="mb-2 text-lg font-extrabold">
                  Where are you today? <span className="text-sm font-semibold text-slate-400">Optional</span>
                </legend>
                <div className="space-y-2">
                  {SIGNUP_STAGES.map((s) => (
                    <label
                      key={s.stage}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 ${stage === s.stage ? "border-yellow-400 bg-yellow-400/5" : "border-slate-700 bg-slate-900"}`}
                    >
                      <input type="radio" name="stage" value={s.stage} checked={stage === s.stage} onChange={() => setStage(s.stage)} className="h-5 w-5 shrink-0 accent-yellow-400" />
                      <span>
                        <span className="block font-bold leading-snug">{s.title}</span>
                        <span className="block text-sm text-slate-400">{s.detail}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {stage === "website" && (
                  <p className="mt-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-slate-300">
                    Keep your website and link its Book button to the booking page you&apos;re about to build. Happy with your booking software?{" "}
                    <Link href="/max" className="font-semibold text-yellow-400 underline">
                      Get just the customers
                    </Link>
                    .
                  </p>
                )}
              </fieldset>
            )}
            {errorLine}
            <button type="submit" disabled={!ready} className={primary}>
              Continue
            </button>
            {!signedIn && (
              <p className="text-center text-sm text-slate-400">
                Already have a Storage Network account?{" "}
                <Link href="/login?redirect=/rentals/join" className="font-semibold text-yellow-400 underline">
                  Sign in first
                </Link>
              </p>
            )}
          </form>
        )}

        {step === 2 && (
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              if (plan) go(3);
            }}
            className="mt-6"
          >
            {back(1)}
            <fieldset className="mt-3">
              <legend className="mb-3 text-lg font-extrabold">Pick your plan</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(TOTE_BUSINESS_PLANS) as ToteBusinessPlan[]).map((id) => {
                  const p = TOTE_BUSINESS_PLANS[id];
                  const on = plan === id && !max;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPlan(id);
                        setMax(false);
                        setSlugEdited(false);
                      }}
                      aria-pressed={on}
                      className={`rounded-2xl border-2 p-4 text-left transition ${on ? "border-yellow-400 bg-yellow-400/5" : "border-slate-700 bg-slate-900 hover:border-slate-500"}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-lg font-extrabold">{p.name}</p>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${on ? "bg-yellow-400 text-slate-950" : "border-2 border-slate-600"}`}>
                          {on && <Check className="h-4 w-4" />}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                        {introOpen && <s className="text-lg font-bold text-slate-500">{formatCents(p.priceCents)}</s>}
                        <span className="text-2xl font-black">{formatCents(introOpen ? introCents(p.priceCents) : p.priceCents)}</span>
                        <span className="text-base font-semibold text-slate-400">/month</span>
                      </p>
                      <p className="text-sm text-slate-400">
                        {introOpen ? `First ${INTRO_OFFER.months} months, then ${formatCents(p.priceCents)}/month. ` : ""}Bookings can pay it down.
                      </p>
                      <p className="mt-2 text-sm text-slate-300">{p.pitch}</p>
                      <ul className="mt-3 space-y-1 text-sm text-slate-300">
                        {[...p.points, ...PLAN_INCLUDES].map((pt) => (
                          <li key={pt} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" aria-hidden /> {pt}
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlan("own_brand");
                  setMax(true);
                  setSlugEdited(false);
                }}
                aria-pressed={max}
                className={`mt-3 w-full rounded-2xl border-2 p-4 text-left transition ${max ? "border-yellow-400 bg-yellow-400/5" : "border-slate-700 bg-slate-900 hover:border-slate-500"}`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-lg font-extrabold">MAX with Marketing</span>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${max ? "bg-yellow-400 text-slate-950" : "border-2 border-slate-600"}`}>{max && <Check className="h-4 w-4" />}</span>
                </span>
                <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-2xl font-black">{formatCents(MAX_MARKETING_MONTHLY_CENTS)}</span>
                  <span className="text-base font-semibold text-slate-400">/month, first month {MAX_FIRST_MONTH_PERCENT_OFF}% off</span>
                </span>
                <span className="mt-2 block text-sm text-slate-300">
                  Everything in Your own brand, and we find people about to move, talk with them and sell the tote rental for you.
                </span>
              </button>
            </fieldset>
            <p className="mt-4 text-sm text-slate-300">{TOTE_RACK_ADDON}.</p>
            {blueprintOffer && <p className="mt-2 text-sm font-bold text-yellow-400">{blueprintOffer}</p>}
            <button type="submit" disabled={!ready || !plan} className={`${primary} mt-5`}>
              {plan ? "Continue" : "Pick a plan to continue"}
            </button>
          </form>
        )}

        {step === 3 && (
          <form method="post" onSubmit={create} className="mt-6 space-y-4">
            {back(pack ? 1 : 2)}
            {(pack || max) && plan && (
              <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-slate-900 px-4 py-3 text-sm text-slate-300">
                <span>
                  <strong className="text-white">{max ? "MAX with Marketing" : TOTE_BUSINESS_PLANS[plan].name}</strong>
                  {max
                    ? `, ${formatCents(MAX_MARKETING_MONTHLY_CENTS)}/month, first month ${MAX_FIRST_MONTH_PERCENT_OFF}% off. You turn it on next, from your dashboard.`
                    : introOpen
                      ? `, ${formatCents(introCents(TOTE_BUSINESS_PLANS[plan].priceCents))}/month when you go live, then ${formatCents(TOTE_BUSINESS_PLANS[plan].priceCents)} after ${INTRO_OFFER.months} months`
                      : `, ${formatCents(TOTE_BUSINESS_PLANS[plan].priceCents)}/month when you go live`}
                </span>
                <button type="button" onClick={() => go(2)} className="py-1 font-semibold text-yellow-400 underline">
                  Change plan
                </button>
              </p>
            )}
            <p className="text-lg font-extrabold">Name your site</p>
            <input
              className={field}
              placeholder={isCity ? "Business name (for invoices only, optional)" : "Business name"}
              aria-label="Business name"
              name="business"
              required={!isCity}
              value={f.business}
              onChange={set("business")}
              autoComplete="organization"
            />
            {isCity && f.city && (
              <p className="rounded-xl bg-slate-900 px-4 py-3 text-sm text-slate-300">
                Customers will see <strong className="text-yellow-400">Storage Network {titleCase(f.city)}</strong>.
              </p>
            )}
            <div>
              <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
                <input
                  className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base text-white outline-none placeholder:text-slate-500"
                  placeholder={isCity ? "yourcity" : "your-business"}
                  aria-label="Your subdomain"
                  name="slug"
                  required
                  value={f.slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setF((x) => ({ ...x, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }));
                  }}
                />
                <span className="flex items-center pr-4 text-sm text-slate-400">.{TOTE_BUSINESS_ROOT_DOMAIN}</span>
              </div>
              {slugCheck && (
                <p className={`mt-1.5 flex items-center gap-1 text-sm ${slugCheck.ok ? "text-emerald-400" : "text-red-400"}`}>
                  {slugCheck.ok ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                  {slugCheck.ok ? "Available" : slugCheck.error}
                </p>
              )}
            </div>
            {!signedIn && (
              <>
                <input className={field} placeholder="Your name" aria-label="Your name" name="name" required value={f.name} onChange={set("name")} autoComplete="name" />
                {/* For password managers: the account this password is for */}
                <input type="email" name="username" value={f.email} readOnly hidden autoComplete="username" />
                <input
                  className={field}
                  type="password"
                  placeholder="Password (8+ characters)"
                  aria-label="Password"
                  name="password"
                  required
                  minLength={8}
                  value={f.password}
                  onChange={set("password")}
                  autoComplete="new-password"
                />
              </>
            )}
            {errorLine}
            <button type="submit" disabled={!ready || busy || slugCheck?.ok === false} className={primary}>
              {busy && <Loader2 className="h-5 w-5 animate-spin" />}
              {max ? "Create my site, then turn on MAX" : "Create my site, free until you go live"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
