"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { startMaxSignup } from "@/app/actions/max-signup";
import { getPackSignup } from "@/app/actions/tote-business";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS } from "@/lib/tote-business";

// /max sign-up: business details, then Stripe Checkout ($179/month).

const field =
  "w-full rounded-xl border-2 border-[#2A3D5E] bg-[#13233A] px-4 py-3 text-base text-white outline-none placeholder:text-[#8FA0B8] focus:border-[#FFC42E]";
const RADII = [10, 15, 25, 40, 60];

export default function MaxSignup() {
  const [f, setF] = useState({ name: "", website: "", email: "", phone: "", homeZip: "", radiusMiles: "25", fromPrice: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Back from Stripe without paying
  const [canceled, setCanceled] = useState(false);
  const [pack, setPack] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setCanceled(q.get("canceled") === "1");
    // From a lead pack: fill in what we know. Anything typed while it loads stays.
    const token = q.get("pack");
    if (!token) return;
    getPackSignup(token)
      .then((k) => {
        if (!k) return;
        setPack(token);
        const radius = k.radiusMiles ? RADII.reduce((a, b) => (Math.abs(b - k.radiusMiles!) < Math.abs(a - k.radiusMiles!) ? b : a)) : null;
        setF((x) => ({
          name: x.name || k.name,
          website: x.website || (k.website ?? "").replace(/^https?:\/\//, "").replace(/\/$/, ""),
          email: x.email || (k.email ?? ""),
          phone: x.phone || (k.phone ?? ""),
          homeZip: x.homeZip || (k.zip ?? ""),
          radiusMiles: x.radiusMiles === "25" && radius ? String(radius) : x.radiusMiles,
          fromPrice: x.fromPrice || (k.fromCents ? `$${(k.fromCents / 100).toFixed(k.fromCents % 100 ? 2 : 0)}` : ""),
        }));
      })
      .catch(() => {});
  }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  return (
    <form
      className="grid gap-4 rounded-2xl border-2 border-[#2A3D5E] p-5 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const q = new URLSearchParams(window.location.search);
        const r = await startMaxSignup(f, {
          source: q.get("utm_source") ?? undefined,
          medium: q.get("utm_medium") ?? undefined,
          campaign: q.get("utm_campaign") ?? undefined,
        }, pack).catch(() => ({ ok: false as const, error: "That didn't go through. Please try again." }));
        if (r.ok) window.location.href = r.url;
        else {
          setBusy(false);
          setError(r.error);
        }
      }}
    >
      <div className="rounded-xl bg-white p-5 text-[#0E1A2B]">
        <p className="text-lg font-extrabold">Leads Only has no booking site or dashboard.</p>
        <p className="mt-1 text-base leading-snug text-[#3F5068]">
          Want us to build those too? That&apos;s MAX with Marketing: everything here, plus your own booking site. ${MAX_MARKETING_MONTHLY_CENTS / 100}/month, first month {MAX_FIRST_MONTH_PERCENT_OFF}% off.
        </p>
        <a
          href={pack ? `/rentals/for/${encodeURIComponent(pack)}/go?to=join&plan=max` : "/rentals/join?plan=max"}
          className="mt-3 inline-flex min-h-12 items-center justify-center rounded-xl bg-[#0E1A2B] px-5 text-lg font-extrabold text-white hover:bg-[#1B2D48]"
        >
          Get MAX with Marketing
        </a>
      </div>
      {pack && (
        <p className="rounded-lg bg-[#13233A] px-4 py-3 text-base text-[#E4E9F0]" role="status">
          We filled in what we know from your lead pack. Check it and add anything missing.
        </p>
      )}
      {canceled && (
        <p className="rounded-lg bg-[#13233A] px-4 py-3 text-base text-[#E4E9F0]" role="status">
          Checkout was canceled, so nothing was charged. Fill this in again whenever you&apos;re ready.
        </p>
      )}
      <label className="grid gap-1.5 font-bold">
        Business name
        <input required autoComplete="organization" value={f.name} onChange={set("name")} className={field} />
      </label>
      <label className="grid gap-1.5 font-bold">
        Your website
        <input required inputMode="url" autoComplete="url" value={f.website} onChange={set("website")} className={field} placeholder="yourtotes.com" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 font-bold">
          Email for leads
          <input required type="email" autoComplete="email" value={f.email} onChange={set("email")} className={field} />
        </label>
        <label className="grid gap-1.5 font-bold">
          Phone
          <input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} className={field} placeholder="Optional" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 font-bold">
          Your ZIP code
          <input required inputMode="numeric" pattern="\d{5}" maxLength={5} autoComplete="postal-code" value={f.homeZip} onChange={set("homeZip")} className={field} />
        </label>
        <label className="grid gap-1.5 font-bold">
          How far you deliver
          <select value={f.radiusMiles} onChange={set("radiusMiles")} className={field}>
            {RADII.map((r) => (
              <option key={r} value={r}>
                {r} miles
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1.5 font-bold">
        Your rentals start at
        <span className="text-sm font-semibold text-[#9FB0C6]">So we can quote it when people ask. Optional.</span>
        <input inputMode="decimal" value={f.fromPrice} onChange={set("fromPrice")} className={field} placeholder="$99" />
      </label>
      {error && (
        <p className="text-base font-bold text-red-300" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-1 inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} Pay for Leads Only
      </button>
      <p className="text-sm text-[#9FB0C6]">Card payment through Stripe. Right after, you get your private leads page by email.</p>
    </form>
  );
}
