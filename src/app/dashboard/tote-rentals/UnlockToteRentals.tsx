"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { trackFunnel } from "@/lib/rentals-funnel-client";
import { unlockInstallerToteRentals } from "@/app/actions/tote-business";

/** Sets up the installer's tote rental business and opens its dashboard. */
export function UnlockToteRentals({ ready, max = false }: { ready: boolean; max?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => trackFunnel("installer_offer_view"), []);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    const res = await unlockInstallerToteRentals().catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (res.ok) {
      window.location.assign(max ? `${res.url}?max=monthly` : res.url);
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
        Set up my booking site free
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    </div>
  );
}
