"use client";

import { useMemo, useState, useTransition } from "react";
import { submitGuideLead } from "@/app/actions/moving-guides";
import { HOME_SIZES, pickPackage, toteEstimate, type HomeSize } from "@/lib/moving-guides";
import type { LeadResult } from "@/lib/server/moving-guide-leads";

// Tote calculator + "send me my plan" form. Works with no business too
// (retired guides, waitlist): then it only collects the ZIP and email.

export interface FormPackage {
  name: string;
  toteCount: number;
  fromLabel: string | null;
}

export default function GuideLeadForm({
  city,
  guideId,
  path,
  packages,
  businessName,
  waitlist = false,
}: {
  city: string;
  guideId: string;
  path: string;
  packages: FormPackage[];
  businessName: string | null;
  waitlist?: boolean;
}) {
  const [size, setSize] = useState<HomeSize>("2br");
  const [garage, setGarage] = useState(false);
  const [heavy, setHeavy] = useState(false);
  const [zip, setZip] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [moveDate, setMoveDate] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LeadResult | null>(null);
  const [pending, start] = useTransition();

  const totes = toteEstimate(size, { garage, heavy });
  const pkg = useMemo(() => pickPackage(packages, totes), [packages, totes]);

  if (result) {
    return (
      <div className="rounded-2xl bg-[#0E1A2B] p-6 text-white sm:p-8" role="status">
        {result.covered ? (
          <>
            <p className="text-2xl font-extrabold">Sent. Check your email.</p>
            <p className="mt-2 text-lg text-[#C3CEDD]">
              {result.business.name} delivers to you{result.recommended ? `: ${result.recommended.name}, ${result.recommended.totes} totes, fits your move.` : "."} They have your details too.
            </p>
            <a href={result.business.bookUrl} className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-[#FFC42E] px-6 text-lg font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
              See dates and book
            </a>
          </>
        ) : (
          <>
            <p className="text-2xl font-extrabold">You&apos;re on the list.</p>
            <p className="mt-2 text-lg text-[#C3CEDD]">
              No one delivers to {zip}
              {result.city ? ` (${result.city})` : ""} yet. We&apos;ll email you the day someone does.
              {result.nearest && (
                <>
                  {" "}
                  The nearest delivery is in{" "}
                  <a href={`/tote-rentals/${result.nearest.slug}`} className="font-bold text-white underline">
                    {result.nearest.city}
                  </a>
                  , about {result.nearest.miles} miles away.
                </>
              )}
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <form
      className="rounded-2xl bg-white p-5 ring-2 ring-[#FFC42E] sm:p-7"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await submitGuideLead({ email, zip, name, moveDate, homeSize: waitlist ? undefined : size, garage, heavy, guideId, path, website });
          if (r.ok) setResult(r.result);
          else setError(r.error);
        });
      }}
    >
      {waitlist ? (
        <>
          <h2 className="text-2xl font-extrabold">Get told when totes deliver here</h2>
          <p className="mt-1 text-[#3F5068]">Leave your ZIP and email. One email, the day a business starts delivering to you.</p>
        </>
      ) : (
        <>
          <h2 className="text-2xl font-extrabold">How many totes do you need?</h2>
          <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Home size">
            {HOME_SIZES.map((h) => (
              <button
                type="button"
                key={h.id}
                role="radio"
                aria-checked={size === h.id}
                onClick={() => setSize(h.id)}
                className={`min-h-11 rounded-xl px-4 font-bold ${size === h.id ? "bg-[#0E1A2B] text-white" : "bg-[#F0F3F7] text-[#0E1A2B] hover:bg-[#E3E8EF]"}`}
              >
                {h.label}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={garage} onChange={(e) => setGarage(e.target.checked)} className="h-5 w-5" /> Full garage or basement
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={heavy} onChange={(e) => setHeavy(e.target.checked)} className="h-5 w-5" /> Big kitchen or lots of books
            </label>
          </div>
          <p className="mt-4 rounded-xl bg-[#FFF6D9] px-4 py-3 text-lg">
            About <strong className="text-2xl">{totes}</strong> totes.
            {pkg && (
              <>
                {" "}
                In {city}, that&apos;s {businessName ? `${businessName}'s ` : "the "}
                <strong>{pkg.name}</strong> package ({pkg.toteCount} totes{pkg.fromLabel ? `, from ${pkg.fromLabel}` : ""}).
              </>
            )}
          </p>
          <p className="mt-5 font-bold">Email me this plan and the booking link</p>
        </>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <input required inputMode="numeric" pattern="\d{5}" maxLength={5} placeholder="Your ZIP (moving to)" aria-label="ZIP code" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} className="min-h-12 rounded-xl border border-[#CBD5E1] px-4 text-lg" />
        <input required type="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-12 rounded-xl border border-[#CBD5E1] px-4 text-lg" />
        {!waitlist && (
          <>
            <input placeholder="Name (optional)" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} className="min-h-12 rounded-xl border border-[#CBD5E1] px-4 text-lg" />
            <label className="flex min-h-12 items-center gap-2 rounded-xl border border-[#CBD5E1] px-4 text-[#56657B]">
              <span className="shrink-0">Move date</span>
              <input type="date" aria-label="Move date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className="min-w-0 flex-1 text-lg text-[#0E1A2B]" />
            </label>
          </>
        )}
      </div>
      <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
      {error && (
        <p className="mt-3 font-bold text-[#B42318]" role="alert">
          {error}
        </p>
      )}
      <button disabled={pending} className="mt-4 min-h-12 w-full rounded-xl bg-[#FFC42E] px-6 text-lg font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] disabled:opacity-60 sm:w-auto">
        {pending ? "Sending…" : waitlist ? "Tell me" : "Send my tote plan"}
      </button>
      <p className="mt-2 text-sm text-[#56657B]">
        {waitlist ? "Only that one email." : "Goes to you and the local rental business, so they can hold your dates. No spam."}
      </p>
    </form>
  );
}
