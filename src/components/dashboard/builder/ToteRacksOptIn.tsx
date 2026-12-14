"use client";

import { useState } from "react";
import { Boxes, Loader2 } from "lucide-react";
import { joinToteRackNetwork } from "@/app/actions/structure-builder";
import { PRO_FREE_PROMO } from "@/config/pro-pricing";

// "Build tote racks too?" — one tap to ask, one to confirm. Then the full
// installer dashboard, with the shed and coop designer on its Today screen.
export default function ToteRacksOptIn() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setBusy(true);
    setError(null);
    const res = await joinToteRackNetwork();
    if (res.ok) {
      window.location.href = res.redirectUrl;
      return;
    }
    setError(res.error);
    setBusy(false);
  };

  return (
    <section aria-labelledby="racks-title" className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-slate-800 text-yellow-300">
          <Boxes className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="racks-title" className="font-extrabold text-white">
            Build tote racks too?
          </h2>
          <p className="mt-0.5 text-sm text-stone-300">
            Homeowners book garage tote racks through Storage Network every week. Add tote racks and we send you the ones near you, with cut plans, quotes and booking for racks.
            {PRO_FREE_PROMO && <b className="font-semibold text-emerald-300"> Free to add right now.</b>}
          </p>
        </div>
      </div>
      {!asking ? (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-yellow-400/70 px-4 text-sm font-bold text-yellow-300 transition hover:bg-yellow-400 hover:text-slate-950 sm:w-auto"
        >
          Add tote racks
        </button>
      ) : (
        <div className="mt-4 rounded-xl bg-slate-950/70 p-3.5">
          <p className="text-sm text-stone-200">
            Your dashboard becomes the full installer one, with tote rack jobs in your area. Your shed and coop designer stays on its Today screen, and nothing about your subscription changes.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void join()}
              disabled={busy}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Yes, add tote racks
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-stone-300 hover:bg-slate-800">
              Not now
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-300">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
