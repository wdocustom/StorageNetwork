"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Search } from "lucide-react";
import { addToteToMove, startToteMove, type ToteScan } from "@/app/actions/tote-moves";
import ToteContents from "@/components/totes/ToteContents";
import { formatToteCode } from "@/lib/tote-codes";
import { PackingSteps } from "@/components/totes/PackingArt";
import ScanTote from "../ScanTote";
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
            It&apos;s part of someone&apos;s move, and only they can see what&apos;s inside. If it&apos;s yours, open your rental page from your booking email and
            tap Scan a tote. Helping them pack? Ask them to send you the packing list.
          </p>
        </>
      )}
      {scan.kind === "open" && (scan.hasMove ? <Adding code={scan.code} /> : <Open code={scan.code} lid={scan.brand.color} brandName={scan.brand.name} />)}
      {scan.kind === "mine" && (
        <div className="mt-3">
          <ToteContents
            key={scan.moveToteId}
            tote={scan}
            rooms={scan.rooms}
            lid={scan.brand.color}
            next={
              <ScanTote from={scan.code} className="bg-slate-900 text-white hover:bg-slate-800">
                Scan the next tote
              </ScanTote>
            }
          />
          <Link href="/q" className={`${btn} mt-3 !bg-white !text-slate-900 ring-1 ring-stone-300`}>
            <Search className="h-5 w-5" aria-hidden /> Search all my totes
          </Link>
        </div>
      )}
    </Shell>
  );
}

// ── Not in a list yet ────────────────────────────────────────────────────

/** Theirs to add: it goes in their list and opens, nothing to tap */
function Adding({ code }: { code: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    addToteToMove(code)
      .catch(() => ({ ok: false as const, error: "That didn't work. Scan it again." }))
      .then((r) => (r.ok ? router.refresh() : setError(r.error)));
  }, [code, router]);
  return error ? (
    <p className="mt-6 text-lg font-bold text-red-700" role="alert">
      {error}
    </p>
  ) : (
    <p className="mt-10 flex items-center justify-center gap-2 text-lg font-bold" role="status">
      <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> Opening your tote
    </p>
  );
}

/** First scan on this phone: whose rental is it? */
function Open({ code, lid, brandName }: { code: string; lid: string; brandName: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [emailed, setEmailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await startToteMove(code, email).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else if (res.emailed) setEmailed(true);
    else router.refresh();
  };

  return (
    <>
      <h1 className="mt-2 text-[34px] font-black leading-tight">Know what&apos;s in every tote</h1>
      <p className="mt-2 text-lg leading-relaxed text-stone-600">Free with your {brandName} rental. You&apos;ve scanned your first tote. Tell us it&apos;s yours to start.</p>
      {emailed ? (
        <p className="mt-5 rounded-xl bg-white p-4 text-lg ring-1 ring-stone-200" role="status">
          <b>Check your email.</b> If {email} is the one you booked with, tap the link we just sent and this tote opens, ready to fill. You only do this once on this phone.
        </p>
      ) : (
        <form onSubmit={start} className="mt-5 space-y-3">
          <label className="block font-bold">
            The email you booked with
            <input className={`${field} mt-1.5 font-normal`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <button type="submit" disabled={busy} className={`${btn} w-full text-lg`}>
            {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Start my packing list
          </button>
        </form>
      )}
      {error && (
        <p className="mt-3 font-semibold text-red-700" role="alert">
          {error}
        </p>
      )}
      <p className="mt-4 text-stone-600">Helping someone else pack? Ask them to send you their packing list instead.</p>
      <h2 className="mb-3 mt-8 text-xl font-extrabold">How it works</h2>
      <PackingSteps lid={lid} />
      <p className="mt-4 flex items-start gap-2 text-stone-600">
        <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        Private to you. Anyone else who scans your tote sees nothing inside.
      </p>
    </>
  );
}
