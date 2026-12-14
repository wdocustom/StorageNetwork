"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Lock } from "lucide-react";
import { onboardStructureBuilder } from "@/app/actions/structure-builder";
import { startDesignerAddon } from "@/app/actions/designer-addon";
import { stampLastLogin } from "@/app/actions/profile";
import { isDisposableEmail } from "@/lib/disposable-emails";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

// The builder account, then straight on to Stripe checkout for the
// subscription. If checkout can't open, the dashboard has the button.

const field =
  "mt-1 block min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30";

export default function BuilderJoinForm({ buildInvite, intro }: { buildInvite: string | null; intro: string }) {
  const [name, setName] = useState("");
  const [business, setBusiness] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [zip, setZip] = useState("");
  const [busy, setBusy] = useState<null | "account" | "checkout">(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError("Use a password of at least 6 characters.");
    if (isDisposableEmail(email)) return setError("Please use a real business or personal email.");
    setBusy("account");
    const made = await onboardStructureBuilder({ name, businessName: business, email, password, zipCode: zip, buildInvite });
    if (!made.ok) {
      setError(made.error);
      setBusy(null);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (data?.user) await stampLastLogin(data.user.id).catch(() => undefined);
    setBusy("checkout");
    const checkout = await startDesignerAddon().catch(() => null);
    window.location.href = checkout?.ok ? checkout.url : "/dashboard";
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate={false}>
      <p className="text-sm font-bold text-yellow-300 md:hidden">Shed and coop builders</p>
      <h2 className="text-xl font-extrabold">Create your builder account</h2>
      <div className="mt-4 space-y-3">
        <label className="block text-sm font-semibold text-slate-200">
          Your name
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} />
        </label>
        <label className="block text-sm font-semibold text-slate-200">
          Business name <span className="font-normal text-slate-400">(what customers see)</span>
          <input className={field} value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" maxLength={120} placeholder="e.g. Prairie Sheds & Coops" />
        </label>
        <label className="block text-sm font-semibold text-slate-200">
          Email
          <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={200} />
        </label>
        <label className="block text-sm font-semibold text-slate-200">
          Password
          <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} />
        </label>
        <label className="block text-sm font-semibold text-slate-200">
          ZIP code where you build
          <input className={field} value={zip} onChange={(e) => setZip(e.target.value)} autoComplete="postal-code" inputMode="text" required maxLength={10} placeholder="e.g. 68102" />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy !== null}
        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 text-base font-extrabold text-slate-950 shadow-[0_8px_24px_-8px_rgba(250,204,21,0.7)] transition hover:bg-yellow-300 active:scale-[0.98] disabled:opacity-70"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {busy === "account" ? "Creating your account…" : busy === "checkout" ? "Opening checkout…" : `Continue to payment · ${intro}/mo`}
      </button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
        <Lock className="h-3.5 w-3.5" aria-hidden /> Paid securely with Stripe. Cancel anytime.
      </p>
      <p className="mt-3 text-center text-xs text-slate-400">
        By signing up you agree to the{" "}
        <Link href="/legal/terms" className="underline underline-offset-2">
          terms
        </Link>{" "}
        and{" "}
        <Link href="/legal/privacy" className="underline underline-offset-2">
          privacy policy
        </Link>
        .
      </p>
    </form>
  );
}
