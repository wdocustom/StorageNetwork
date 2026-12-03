"use client";

// Buy the Business Blueprint on its own. Signed in: straight to checkout.
// Signed out: name, email and password make the account first, then
// checkout. Already owned: open it.

import { useState } from "react";
import Link from "next/link";
import { Loader2, Lock } from "lucide-react";
import { createBlueprintAccount, startBlueprintCheckout } from "@/app/actions/tote-blueprint";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import EmbeddedCheckoutPanel from "@/components/payments/EmbeddedCheckoutPanel";

const field =
  "w-full rounded-xl border-2 border-[#2A3D5E] bg-[#15243A] px-4 py-3 text-lg text-white outline-none placeholder:text-[#7F90AA] focus:border-[#FFC42E]";
const btn =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-6 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40 disabled:opacity-60";

export default function BuyBlueprint({ signedIn, owned, price }: { signedIn: boolean; owned: boolean; price: string }) {
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  if (owned) {
    return (
      <Link href="/blueprint/play" className={btn}>
        Open my Blueprint
      </Link>
    );
  }

  const checkout = async () => {
    const r = await startBlueprintCheckout().catch(() => ({ ok: false as const, error: "Couldn't start checkout. Please try again." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if ("owned" in r) return void (window.location.href = "/blueprint/play");
    setSecret(r.clientSecret);
  };

  const buy = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError("");
    if (!signedIn && !form) return setForm(true);
    setBusy(true);
    if (!signedIn) {
      const r = await createBlueprintAccount(f).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
      if (!r.ok) {
        setBusy(false);
        return setError(r.error);
      }
      const { error: signInError } = await getSupabaseBrowserClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
      if (signInError) {
        setBusy(false);
        return setError("Your account is ready. Sign in to finish buying.");
      }
    }
    await checkout();
  };

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  return (
    <form onSubmit={buy} className="space-y-3">
      {form && !signedIn && (
        <>
          <input className={field} placeholder="Your name" aria-label="Your name" autoComplete="name" required maxLength={80} value={f.name} onChange={set("name")} autoFocus />
          <input className={field} type="email" placeholder="Email" aria-label="Email" autoComplete="email" required value={f.email} onChange={set("email")} />
          <input className={field} type="password" placeholder="Password (8+ characters)" aria-label="Password" autoComplete="new-password" required minLength={8} value={f.password} onChange={set("password")} />
        </>
      )}
      <button type="submit" disabled={busy} className={btn}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-5 w-5" aria-hidden />}
        {form && !signedIn ? `Create account and pay ${price}` : `Get the Blueprint for ${price}`}
      </button>
      {error && (
        <p className="rounded-xl bg-red-500/10 p-3 font-semibold text-red-300" role="alert">
          {error}
        </p>
      )}
      {!signedIn && (
        <p className="text-center text-[#C3CEDD]">
          Have an account?{" "}
          <Link href="/login?redirect=/blueprint" className="font-bold text-white underline">
            Sign in
          </Link>
        </p>
      )}
      {secret && <EmbeddedCheckoutPanel clientSecret={secret} onClose={() => setSecret(null)} />}
    </form>
  );
}
