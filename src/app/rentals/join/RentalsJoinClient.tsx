"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, X } from "lucide-react";
import { checkToteBusinessSlug, onboardToteBusiness } from "@/app/actions/tote-business";
import {
  INTRO_OFFER,
  PER_BOOKING_FEE_PERCENT,
  feePercent,
  introCents,
  TOTE_BUSINESS_PLANS,
  TOTE_BUSINESS_ROOT_DOMAIN,
  citySlugSuggestions,
  formatCents,
  suggestSlug,
  titleCase,
  type ToteBusinessPlan,
} from "@/lib/tote-business";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

const field =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

export default function RentalsJoinClient({ signedIn, introOpen }: { signedIn: boolean; introOpen: boolean }) {
  const [plan, setPlan] = useState<ToteBusinessPlan>("network");
  const [f, setF] = useState({ business: "", slug: "", name: "", email: "", password: "", city: "", state: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ ok: boolean; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isCity = plan === "network";

  // From the sales page: ?plan=network|own_brand and ?city=…
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("plan");
    if (p === "network" || p === "own_brand") setPlan(p);
    const c = q.get("city")?.slice(0, 60);
    if (c) setF((x) => ({ ...x, city: c }));
  }, []);

  // The subdomain follows the city (city site) or the business name (own brand) until edited by hand.
  useEffect(() => {
    if (slugEdited) return;
    const next = isCity ? (citySlugSuggestions(f.city, f.state)[0] ?? suggestSlug(f.city)) : suggestSlug(f.business);
    setF((x) => (x.slug === next ? x : { ...x, slug: next }));
  }, [isCity, f.city, f.state, f.business, slugEdited]);

  // Live subdomain check, debounced. A taken city name falls to "city-st".
  useEffect(() => {
    if (!f.slug) {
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
  }, [f.slug, isCity, slugEdited, f.city, f.state]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    if (!signedIn) {
      await getSupabaseBrowserClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
    }
    window.location.href = res.redirectUrl;
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <div className="mx-auto max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-widest text-yellow-400">For tote rental businesses</p>
        <h1 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">Your tote rental booking site, ready today.</h1>
        <p className="mt-3 text-lg text-slate-300">
          Set your packages and prices, share your link, and manage every delivery and pickup in one dashboard.
        </p>

        <fieldset className="mt-8">
          <legend className="mb-3 text-lg font-extrabold">Pick your plan</legend>
          {introOpen && (
            <p className="-mt-1 mb-3 inline-flex rounded-full bg-yellow-400 px-3 py-1 text-sm font-extrabold text-slate-950">
              {INTRO_OFFER.percentOff}% off your first {INTRO_OFFER.months} months, applied for you
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(TOTE_BUSINESS_PLANS) as ToteBusinessPlan[]).map((id) => {
              const p = TOTE_BUSINESS_PLANS[id];
              const on = plan === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPlan(id);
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
                    {introOpen ? (
                      <>
                        or <s>{PER_BOOKING_FEE_PERCENT}%</s> {feePercent(true)}% per booking, no monthly fee. First {INTRO_OFFER.months} months.
                      </>
                    ) : (
                      <>or {PER_BOOKING_FEE_PERCENT}% per booking, no monthly fee.</>
                    )}
                  </p>
                  <p className="mt-2 text-sm text-slate-300">{p.pitch}</p>
                  <ul className="mt-3 space-y-1 text-sm text-slate-300">
                    {p.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-1.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" /> {pt}
                      </li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
        </fieldset>

        <form onSubmit={submit} className="mt-8 space-y-4">
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <input className={field} placeholder="City" aria-label="City" required={isCity} value={f.city} onChange={set("city")} />
            <input className={field} placeholder="State" aria-label="State" required={isCity} value={f.state} onChange={set("state")} />
          </div>
          <input
            className={field}
            placeholder={isCity ? "Business name (for invoices only, optional)" : "Business name"}
            aria-label="Business name"
            required={!isCity}
            value={f.business}
            onChange={set("business")}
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
              <input className={field} placeholder="Your name" aria-label="Your name" required value={f.name} onChange={set("name")} autoComplete="name" />
              <input className={field} type="email" placeholder="Email" aria-label="Email" required value={f.email} onChange={set("email")} autoComplete="email" />
              <input
                className={field}
                type="password"
                placeholder="Password (8+ characters)"
                aria-label="Password"
                required
                minLength={8}
                value={f.password}
                onChange={set("password")}
                autoComplete="new-password"
              />
            </>
          )}
          {error && (
            <p className="text-sm font-semibold text-red-400" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || slugCheck?.ok === false}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin" />}
            Create my site
          </button>
          <p className="text-center text-sm text-slate-400">Set it up first. You subscribe when you&apos;re ready to go live.</p>
          {!signedIn && (
            <p className="text-center text-sm text-slate-400">
              Already have a Storage Network account?{" "}
              <Link href="/login?redirect=/rentals/join" className="font-semibold text-yellow-400 underline">
                Sign in first
              </Link>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
