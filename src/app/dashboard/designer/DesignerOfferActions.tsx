"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { designerBillingPortal, startDesignerAddon } from "@/app/actions/designer-addon";

/** "Add the designer": off to Stripe checkout */
export function SubscribeButton({ label, className = "" }: { label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await startDesignerAddon();
    if (res.ok) window.location.assign(res.url);
    else {
      setError(res.error);
      setBusy(false);
    }
  };
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => void go()}
        disabled={busy}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 text-base font-extrabold text-slate-950 transition hover:bg-yellow-300 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} {label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

export function ManageBillingButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    const res = await designerBillingPortal();
    if (res.ok) window.location.assign(res.url);
    else {
      setError(res.error);
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void go()} disabled={busy} className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60">
        {busy ? "Opening…" : "Manage billing"}
      </button>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </>
  );
}
