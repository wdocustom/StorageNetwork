"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, X } from "lucide-react";
import { checkToteBusinessSlug, onboardToteBusiness } from "@/app/actions/tote-business";
import { suggestSlug, TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

const field =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

export default function RentalsJoinClient({ signedIn }: { signedIn: boolean }) {
  const [f, setF] = useState({ business: "", slug: "", name: "", email: "", password: "", city: "", state: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ ok: boolean; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setF((x) => ({ ...x, [k]: v, ...(k === "business" && !slugEdited ? { slug: suggestSlug(v) } : {}) }));
  };

  // Live subdomain check, debounced
  useEffect(() => {
    if (!f.slug) {
      setSlugCheck(null);
      return;
    }
    const t = setTimeout(() => checkToteBusinessSlug(f.slug).then(setSlugCheck).catch(() => setSlugCheck(null)), 350);
    return () => clearTimeout(t);
  }, [f.slug]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await onboardToteBusiness({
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
      <div className="mx-auto max-w-lg">
        <p className="text-sm font-bold uppercase tracking-widest text-yellow-400">For tote rental businesses</p>
        <h1 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">Your own booking site, under your name.</h1>
        <p className="mt-3 text-lg text-slate-300">
          Set your packages and prices, share your link, and manage every delivery and pickup in one dashboard.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-4">
          <input className={field} placeholder="Business name" aria-label="Business name" required value={f.business} onChange={set("business")} />
          <div>
            <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
              <input
                className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base text-white outline-none placeholder:text-slate-500"
                placeholder="your-business"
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
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <input className={field} placeholder="City" aria-label="City" value={f.city} onChange={set("city")} />
            <input className={field} placeholder="State" aria-label="State" value={f.state} onChange={set("state")} />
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
            Create my storefront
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
      </div>
    </div>
  );
}
