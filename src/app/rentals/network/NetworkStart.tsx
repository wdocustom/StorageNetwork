"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BadgeDollarSign, Building2, Loader2, Palette, Store } from "lucide-react";
import { createToteNetwork } from "@/app/actions/tote-network";
import { formatCents } from "@/lib/tote-business";
import { NETWORK_SEAT_PRICE_CENTS } from "@/lib/tote-network";

const field =
  "w-full rounded-xl border border-[#2A3D5E] bg-[#13233A] px-4 py-3 text-base text-[#F4F6F9] outline-none placeholder:text-[#8FA0B8] focus:border-[#FFC42E]";

const POINTS = [
  {
    icon: Palette,
    title: "Your brand on every location",
    body: "Each location gets its own booking site, like yourbrand-dallas.storage-network.app, with your name, logo and colors.",
  },
  {
    icon: BadgeDollarSign,
    title: "Your cut, paid automatically",
    body: "Set a percent or a flat fee per booking for each location. It comes out of every card booking and lands in your Stripe account.",
  },
  {
    icon: Building2,
    title: "You choose who pays the plan",
    body: `Cover a location's booking site for ${formatCents(NETWORK_SEAT_PRICE_CENTS)}/month, or let it pay its own. Decide per location.`,
  },
  {
    icon: Store,
    title: "Each location runs itself",
    body: "Packages, bookings, payments, schedule and reviews live in each location's own dashboard. You see how every one is doing.",
  },
];

export default function NetworkStart({ signedIn }: { signedIn: boolean }) {
  const [f, setF] = useState({ name: "", ownerName: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await createToteNetwork(f).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    if (!signedIn) {
      const { getSupabaseBrowserClient } = await import("@/lib/supabase-browser");
      await getSupabaseBrowserClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
    }
    window.location.href = res.redirectUrl;
  };

  return (
    <div className="min-h-screen bg-[#0E1A2B] text-[#F4F6F9]">
      <header className="border-b border-[#2A3D5E]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/rentals" aria-label="Storage Network">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={512} height={196} className="h-9 w-auto sm:h-10" priority />
          </Link>
          {!signedIn && (
            <Link href="/login?redirect=/rentals/network" className="text-sm font-semibold text-[#C3CEDD] hover:text-white">
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-10 px-4 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-14">
        <section>
          <p className="text-sm font-bold uppercase tracking-widest text-[#FFC42E]">For tote rental companies with several locations</p>
          <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">Bring your whole network onto Storage Network.</h1>
          <p className="mt-4 text-lg text-[#C3CEDD]">
            Invite each location, affiliate or partner. They run their own booking site under your brand, and your cut of every booking is paid to you.
          </p>
          <ul className="mt-8 space-y-5">
            {POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFC42E] text-[#0E1A2B]">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-extrabold">{title}</span>
                  <span className="mt-0.5 block text-[#C3CEDD]">{body}</span>
                </span>
              </li>
            ))}
          </ul>
          <ol className="mt-10 grid gap-3 sm:grid-cols-3">
            {["Create your network", "Send each location its invite link", "Watch bookings and your cut in one place"].map((s, i) => (
              <li key={s} className="rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-4">
                <span className="text-sm font-black text-[#FFC42E]">Step {i + 1}</span>
                <span className="mt-1 block font-bold">{s}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="lg:pt-2">
          <form onSubmit={submit} className="space-y-4 rounded-3xl border border-[#2A3D5E] bg-[#13233A] p-5 sm:p-7">
            <h2 className="text-xl font-black">Start your network</h2>
            <p className="text-sm text-[#8FA0B8]">
              Free to set up. You only pay for locations whose plan you cover ({formatCents(NETWORK_SEAT_PRICE_CENTS)}/month each).
            </p>
            <input className={field} placeholder="Company name" aria-label="Company name" required value={f.name} onChange={set("name")} autoComplete="organization" />
            {!signedIn && (
              <>
                <input className={field} placeholder="Your name" aria-label="Your name" required value={f.ownerName} onChange={set("ownerName")} autoComplete="name" />
                <input className={field} type="email" inputMode="email" placeholder="Email" aria-label="Email" required value={f.email} onChange={set("email")} autoComplete="email" />
                <input className={field} type="password" placeholder="Password (8+ characters)" aria-label="Password" required minLength={8} value={f.password} onChange={set("password")} autoComplete="new-password" />
              </>
            )}
            {error && (
              <p className="text-sm font-semibold text-red-400" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#FFC42E] text-lg font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-5 w-5 animate-spin" />} Create my network
            </button>
            {!signedIn && (
              <p className="text-center text-sm text-[#8FA0B8]">
                Already on Storage Network?{" "}
                <Link href="/login?redirect=/rentals/network" className="font-semibold text-[#FFC42E] underline">
                  Sign in first
                </Link>
              </p>
            )}
          </form>
        </section>
      </main>
    </div>
  );
}
