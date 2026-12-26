"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Plus, Search } from "lucide-react";
import { addToteToMove, startToteMove, type ToteScan } from "@/app/actions/tote-moves";
import ToteContents from "@/components/totes/ToteContents";
import { formatToteCode } from "@/lib/tote-codes";
import ToteBrandBar from "../ToteBrandBar";

const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-slate-900 outline-none placeholder:text-stone-400 focus:border-slate-900";
const btn = "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-base font-bold text-white hover:bg-slate-800 disabled:opacity-60";

function Shell({ scan, children }: { scan: ToteScan; children: React.ReactNode }) {
  const brand = scan.kind === "invalid" ? null : scan.brand;
  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <ToteBrandBar brand={brand} />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {scan.kind !== "invalid" && <p className="font-mono text-sm font-bold tracking-wider text-stone-500">Tote {formatToteCode(scan.code)}</p>}
        {children}
        {brand && (
          <p className="mt-12 border-t border-stone-200 pt-5 text-sm text-stone-500">
            Totes from {brand.name}.{" "}
            <a href={brand.bookingUrl} className="font-semibold text-slate-800 underline">
              Rent totes for your move
            </a>
            {brand.phone && <> or call {brand.phone}</>}.
          </p>
        )}
      </main>
    </div>
  );
}

export default function ToteScanView({ scan }: { scan: ToteScan }) {
  return (
    <Shell scan={scan}>
      {scan.kind === "invalid" && (
        <>
          <h1 className="mt-6 text-3xl font-black">We don&apos;t recognize this code</h1>
          <p className="mt-2 text-lg text-stone-600">Check the label and try scanning again.</p>
        </>
      )}
      {scan.kind === "retired" && (
        <>
          <h1 className="mt-2 text-3xl font-black">This tote label was retired</h1>
          <p className="mt-2 text-lg text-stone-600">The tote has a new label now. If you rented it, look for its new QR code.</p>
        </>
      )}
      {scan.kind === "private" && (
        <>
          <span className="mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white">
            <Lock className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-3xl font-black">This tote is private</h1>
          <p className="mt-2 text-lg text-stone-600">
            It&apos;s part of someone&apos;s move, and only they can see what&apos;s inside. If it&apos;s yours, open the link from your packing list email on
            this phone.
          </p>
        </>
      )}
      {scan.kind === "open" && <Open code={scan.code} hasMove={scan.hasMove} slots={scan.slots} brandName={scan.brand.name} />}
      {scan.kind === "mine" && (
        <div className="mt-3">
          <ToteContents tote={scan} />
          <Link href="/q" className={`${btn} mt-6 !bg-white !text-slate-900 ring-1 ring-stone-300`}>
            <Search className="h-5 w-5" aria-hidden /> Search all my totes
          </Link>
        </div>
      )}
    </Shell>
  );
}

// ── Not in a move yet: what this does, and start ─────────────────────────

function Open({ code, hasMove, slots, brandName }: { code: string; hasMove: boolean; slots: { id: string; name: string }[]; brandName: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [slot, setSlot] = useState(slots[0]?.id ?? "");
  const [emailed, setEmailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await startToteMove(code, email).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else if (res.emailed) setEmailed(true);
    else router.refresh();
  };
  const add = async () => {
    setBusy(true);
    setError("");
    const res = await addToteToMove(code, slot || undefined).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else router.refresh();
  };

  return (
    <>
      <h1 className="mt-2 text-[34px] font-black leading-tight">Know what&apos;s in every tote.</h1>
      <p className="mt-3 text-lg leading-relaxed text-stone-600">
        Moving with these totes? Give each one a list of what&apos;s inside, then find anything in seconds when you unpack.
      </p>
      <ol className="mt-6 space-y-4">
        {[
          ["Scan a tote", "Its QR code opens its own page, like this one."],
          ["Snap a photo of what's inside", "We list the items for you. Fix anything we get wrong, or type them in yourself."],
          ["Search your whole move", "Looking for the coffee maker? Search, and see which tote it's in and which room it went to."],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">{i + 1}</span>
            <div>
              <p className="text-lg font-bold">{t}</p>
              <p className="text-stone-600">{d}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 flex items-start gap-2 rounded-xl bg-white p-4 text-stone-700 ring-1 ring-stone-200">
        <Lock className="mt-0.5 h-5 w-5 shrink-0" />
        Private to you. Once a tote is in your list, scanning it from anyone else&apos;s phone shows nothing inside.
      </p>

      {hasMove ? (
        <div className="mt-6">
          {slots.length > 0 && (
            <label className="mb-3 block font-bold">
              Which of your totes is this?
              <select className={`${field} mt-1.5 font-normal`} value={slot} onChange={(e) => setSlot(e.target.value)}>
                {slots.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
                <option value="">Another tote</option>
              </select>
            </label>
          )}
          <button type="button" onClick={add} disabled={busy} className={`${btn} w-full`}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />} Add this tote to my list
          </button>
          <Link href="/q" className="mt-3 block text-center font-semibold underline">
            Open my packing list
          </Link>
        </div>
      ) : emailed ? (
        <p className="mt-6 rounded-xl bg-white p-4 text-lg ring-1 ring-stone-200" role="status">
          Check your email. If {email} is the one you booked these totes with, the link to your packing list is on its way. Open it on this phone, then scan again.
        </p>
      ) : (
        <form onSubmit={start} className="mt-6 space-y-3">
          <input className={field} type="email" required placeholder="Your email" aria-label="Your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button type="submit" disabled={busy} className={`${btn} w-full`}>
            {busy && <Loader2 className="h-5 w-5 animate-spin" />} Start my packing list
          </button>
          <p className="text-sm text-stone-500">
            Free with your {brandName} rental. We email you a private link to open it on any device.
          </p>
        </form>
      )}
      {error && (
        <p className="mt-3 text-sm font-semibold text-red-600" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
