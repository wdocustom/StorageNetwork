"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { claimToteBusiness, type OwnerClaim } from "@/app/actions/tote-owner-claim";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

const field = "mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-white outline-none focus:border-yellow-400";

export default function ClaimClient({ token, claim }: { token: string; claim: OwnerClaim }) {
  const [f, setF] = useState({ ownerName: "", email: claim.email ?? "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const take = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    const r = await claimToteBusiness(token, claim.signedIn ? undefined : f).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    if (r.email) await getSupabaseBrowserClient().auth.signInWithPassword({ email: r.email, password: f.password });
    window.location.href = "/rentals/dashboard";
  };

  return (
    <>
      <h1 className="text-3xl font-black leading-tight">{claim.name} is ready for you.</h1>
      <p className="mt-3 text-slate-300">
        We set up your booking site and dashboard: packages, prices, delivery area and rental terms. {claim.signedIn ? "Take it over on this account." : "Make your account to take it over."}
      </p>

      {claim.signedIn ? (
        claim.hasBusiness ? (
          <p className="mt-6 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-200">
            This account already runs a rental business. Sign out, then open this link again to make a new account for {claim.name}.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => take()}
            disabled={busy}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 py-3.5 font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Take over {claim.name}
          </button>
        )
      ) : (
        <form onSubmit={take} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold text-slate-300">
            Your name
            <input className={field} required value={f.ownerName} onChange={set("ownerName")} autoComplete="name" />
          </label>
          <label className="block text-sm font-semibold text-slate-300">
            Email
            <input className={field} type="email" required value={f.email} onChange={set("email")} autoComplete="email" inputMode="email" />
          </label>
          <label className="block text-sm font-semibold text-slate-300">
            Password
            <input className={field} type="password" required minLength={8} value={f.password} onChange={set("password")} autoComplete="new-password" />
            <span className="mt-1 block text-xs font-normal text-slate-500">At least 8 characters.</span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 py-3.5 font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create account and take over
          </button>
          <p className="text-center text-sm text-slate-400">
            Have an account?{" "}
            <Link href={`/login?redirect=/rentals/claim/${token}`} className="font-semibold text-yellow-400 underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
      {error && (
        <p className="mt-4 text-sm font-semibold text-red-400" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
