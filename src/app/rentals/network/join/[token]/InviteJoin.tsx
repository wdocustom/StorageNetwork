"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Loader2 } from "lucide-react";
import { acceptNetworkInvite, joinNetworkWithNewBusiness, type InviteView } from "@/app/actions/tote-network";
import { checkToteBusinessSlug } from "@/app/actions/tote-business";
import { TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";

const field =
  "w-full rounded-xl border border-[#2A3D5E] bg-[#13233A] px-4 py-3 text-base text-[#F4F6F9] outline-none placeholder:text-[#8FA0B8] focus:border-[#FFC42E]";
const primary =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#FFC42E] text-lg font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] disabled:opacity-60";
const fail = { ok: false as const, error: "Something went wrong. Please try again." };

export default function InviteJoin({ token, invite }: { token: string; invite: InviteView }) {
  const { network, viewer } = invite;
  const [f, setF] = useState({ slug: invite.slugIdea, city: invite.location, state: "", ownerName: "", email: "", password: "" });
  const [slugCheck, setSlugCheck] = useState<{ ok: boolean; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const here = `/rentals/network/join/${token}`;

  useEffect(() => {
    if (!f.slug) return setSlugCheck(null);
    const t = setTimeout(() => checkToteBusinessSlug(f.slug).then(setSlugCheck).catch(() => setSlugCheck(null)), 350);
    return () => clearTimeout(t);
  }, [f.slug]);

  const createNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await joinNetworkWithNewBusiness(token, f).catch(() => fail);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    if (!viewer.signedIn) {
      const { getSupabaseBrowserClient } = await import("@/lib/supabase-browser");
      await getSupabaseBrowserClient().auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.password });
    }
    window.location.href = res.redirectUrl;
  };
  const joinExisting = async () => {
    setBusy(true);
    setError("");
    const res = await acceptNetworkInvite(token).catch(() => fail);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    window.location.href = res.redirectUrl;
  };

  const terms = [
    `Your booking site: ${invite.siteName}, with ${network.name}'s logo and colors`,
    `${network.name} receives ${invite.cutLabel}, taken from card payments automatically`,
    invite.coversPlan ? `${network.name} pays your Storage Network plan` : "You pick your Storage Network plan, and bookings can pay it down",
    "Your own dashboard: packages, prices, bookings, payments into your own Stripe, schedule and reviews",
  ];

  return (
    <div className="min-h-screen bg-[#0E1A2B] text-[#F4F6F9]">
      <header className="border-b border-[#2A3D5E]">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link href="/rentals" aria-label="Storage Network">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={512} height={196} className="h-9 w-auto sm:h-10" priority />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-10">
        <div className="flex items-center gap-3">
          {network.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={network.logoUrl} alt="" className="h-14 w-14 rounded-xl bg-white object-contain" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-xl text-2xl font-black text-[#0E1A2B]" style={{ background: network.brandColor }}>
              {network.name.charAt(0).toUpperCase()}
            </span>
          )}
          <p className="text-sm font-bold uppercase tracking-widest text-[#FFC42E]">Invitation from {network.name}</p>
        </div>
        <h1 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">Set up {invite.siteName}</h1>

        {invite.state !== "open" ? (
          <p className="mt-6 rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-5 text-[#C3CEDD]">
            {invite.state === "used" ? "This invite has already been used." : "This invite was cancelled."} Ask {network.name} for a new link
            {viewer.hasBusiness && (
              <>
                , or{" "}
                <Link href="/rentals/dashboard" className="font-semibold text-[#FFC42E] underline">
                  open your dashboard
                </Link>
              </>
            )}
            .
          </p>
        ) : viewer.inThisNetwork ? (
          <p className="mt-6 rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-5 text-[#C3CEDD]">
            You&rsquo;re already part of {network.name}.{" "}
            <Link href="/rentals/dashboard" className="font-semibold text-[#FFC42E] underline">
              Open your dashboard
            </Link>
          </p>
        ) : (
          <>
            <ul className="mt-6 space-y-2.5">
              {terms.map((t) => (
                <li key={t} className="flex gap-2.5 text-[#DCE4EE]">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC42E]" aria-hidden /> {t}
                </li>
              ))}
            </ul>

            {viewer.inOtherNetwork ? (
              <p className="mt-6 rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-5 text-[#C3CEDD]">
                Your booking site is part of another network. Leave it from your dashboard&rsquo;s Settings first, then open this link again.
              </p>
            ) : viewer.hasBusiness ? (
              <div className="mt-8 space-y-3">
                <p className="text-[#C3CEDD]">
                  You already have a booking site. Join with it: it keeps its packages, bookings and Stripe, and takes on {network.name}&rsquo;s name and look.
                </p>
                {error && <p className="text-sm font-semibold text-red-400" role="alert">{error}</p>}
                <button type="button" onClick={joinExisting} disabled={busy} className={primary}>
                  {busy && <Loader2 className="h-5 w-5 animate-spin" />} Join {network.name}
                </button>
              </div>
            ) : (
              <form onSubmit={createNew} className="mt-8 space-y-4">
                <div>
                  <span className="mb-1 block text-sm font-bold text-[#C3CEDD]">Your booking site address</span>
                  <div className="flex items-center rounded-xl border border-[#2A3D5E] bg-[#13233A] focus-within:border-[#FFC42E]">
                    <input
                      className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base text-[#F4F6F9] outline-none"
                      value={f.slug}
                      onChange={(e) => setF((x) => ({ ...x, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))}
                      aria-label="Subdomain"
                      required
                    />
                    <span className="pr-4 text-sm text-[#8FA0B8]">.{TOTE_BUSINESS_ROOT_DOMAIN}</span>
                  </div>
                  {slugCheck && !slugCheck.ok && <p className="mt-1 text-sm text-red-400">{slugCheck.error}</p>}
                </div>
                <div className="grid grid-cols-[1fr_5.5rem] gap-3">
                  <input className={field} placeholder="City" aria-label="City" value={f.city} onChange={set("city")} required autoComplete="address-level2" />
                  <input className={field} placeholder="State" aria-label="State" value={f.state} onChange={set("state")} required maxLength={30} autoComplete="address-level1" />
                </div>
                {!viewer.signedIn && (
                  <>
                    <input className={field} placeholder="Your name" aria-label="Your name" value={f.ownerName} onChange={set("ownerName")} required autoComplete="name" />
                    <input className={field} type="email" inputMode="email" placeholder="Email" aria-label="Email" value={f.email} onChange={set("email")} required autoComplete="email" />
                    <input className={field} type="password" placeholder="Password (8+ characters)" aria-label="Password" value={f.password} onChange={set("password")} required minLength={8} autoComplete="new-password" />
                  </>
                )}
                {error && <p className="text-sm font-semibold text-red-400" role="alert">{error}</p>}
                <button type="submit" disabled={busy || (slugCheck !== null && !slugCheck.ok)} className={primary}>
                  {busy && <Loader2 className="h-5 w-5 animate-spin" />} Create my booking site
                </button>
                {!viewer.signedIn && (
                  <p className="text-center text-sm text-[#8FA0B8]">
                    Already run a booking site on Storage Network?{" "}
                    <Link href={`/login?redirect=${encodeURIComponent(here)}`} className="font-semibold text-[#FFC42E] underline">
                      Sign in to join with it
                    </Link>
                  </p>
                )}
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
