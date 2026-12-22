"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { openClientBilling, startClientMaxMarketing } from "@/app/actions/max-client-billing";
import { MAX_CLIENT_INTRO, MAX_CLIENT_MONTHLY_CENTS, MAX_CLIENT_PRICE_LABEL } from "@/lib/max-clients";

// Start ($179/month through Stripe) or manage billing, from the client's
// private page.

export function StartButton({ token, intro = false }: { token: string; intro?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const r = await startClientMaxMarketing(token).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
          if (r.ok) window.location.href = r.url;
          else {
            setBusy(false);
            setError(r.error);
          }
        }}
        className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-yellow-400 px-6 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} Start for{" "}
        {intro ? `$${((MAX_CLIENT_MONTHLY_CENTS * (100 - MAX_CLIENT_INTRO.percentOff)) / 10000).toFixed(2)}/month` : MAX_CLIENT_PRICE_LABEL}
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}

export function ManageBillingButton({ token, label = "Manage billing" }: { token: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const r = await openClientBilling(token).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
          if (r.ok) window.location.href = r.url;
          else {
            setBusy(false);
            setError(r.error);
          }
        }}
        className="font-bold text-yellow-400 underline-offset-4 hover:underline disabled:opacity-60"
      >
        {busy ? "Opening…" : label}
      </button>
      {error && <span className="ml-2 text-red-400">{error}</span>}
    </span>
  );
}
