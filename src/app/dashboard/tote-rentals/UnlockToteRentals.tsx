"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import { unlockInstallerToteRentals } from "@/app/actions/tote-business";

/** Sets up the installer's tote rental business and opens its dashboard. */
export function UnlockToteRentals({ ready }: { ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    const res = await unlockInstallerToteRentals().catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (res.ok) {
      window.location.assign(res.url);
      return;
    }
    setError(res.error);
    setBusy(false);
  };

  return (
    <div>
      <button
        type="button"
        onClick={unlock}
        disabled={busy || !ready}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-6 py-4 text-base font-bold text-[#0E1A2B] transition hover:bg-[#ffd25c] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />}
        Open my tote rental dashboard
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    </div>
  );
}
