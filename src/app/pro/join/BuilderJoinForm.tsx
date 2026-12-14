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
  "mt-1 block min-h-12 w-full rounded-xl border border-[#2A3D5E] bg-[#0E1A2B] px-3.5 text-base text-white placeholder:text-[#6B7D96] focus:border-[#FFC42E] focus:outline-none focus:ring-2 focus:ring-[#FFC42E]/30";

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
      <p className="text-sm font-bold text-[#FFC42E] md:hidden">Shed and coop builders</p>
      <h2 className="text-xl font-extrabold">Create your builder account</h2>
      <div className="mt-4 space-y-3">
        <label className="block text-sm font-semibold text-[#DCE4EE]">
          Your name
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} />
        </label>
        <label className="block text-sm font-semibold text-[#DCE4EE]">
          Business name <span className="font-normal text-[#8FA0B8]">(what customers see)</span>
          <input className={field} value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" maxLength={120} placeholder="e.g. Prairie Sheds & Coops" />
        </label>
        <label className="block text-sm font-semibold text-[#DCE4EE]">
          Email
          <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={200} />
        </label>
        <label className="block text-sm font-semibold text-[#DCE4EE]">
          Password
          <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} />
        </label>
        <label className="block text-sm font-semibold text-[#DCE4EE]">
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
        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-5 text-base font-extrabold text-[#0E1A2B] shadow-[0_8px_24px_-8px_rgba(255,196,46,0.7)] transition hover:bg-[#FFD35C] active:scale-[0.98] disabled:opacity-70"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {busy === "account" ? "Creating your account…" : busy === "checkout" ? "Opening checkout…" : `Continue to payment · ${intro}/mo`}
      </button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-[#8FA0B8]">
        <Lock className="h-3.5 w-3.5" aria-hidden /> Paid securely with Stripe. Cancel anytime.
      </p>
      <p className="mt-3 text-center text-xs text-[#8FA0B8]">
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
