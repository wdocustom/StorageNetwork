"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The public designer's paywall. Designing is free; sharing a design or
// downloading its PDF unlocks it for $29, paid once per design at Stripe.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { startDesignUnlock } from "@/app/actions/design-unlock";
import { DESIGN_UNLOCK_INCLUDES, DESIGN_UNLOCK_PRICE } from "@/lib/structures/design-unlock";
import type { StructureSpec } from "@/lib/structures/spec";

export type UnlockReason = "share" | "pdf";

const HEADING: Record<UnlockReason, string> = {
  share: "Share this design",
  pdf: "Download the PDF",
};

export default function DesignUnlockDialog({ spec, reason, onClose }: { spec: StructureSpec; reason: UnlockReason; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const got = await startDesignUnlock({ spec, email: email || null }).catch(() => ({ ok: false as const, error: "Couldn't reach checkout. Try again." }));
    if (got.ok) {
      window.location.href = got.url;
      return;
    }
    setError(got.error);
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-slate-900 p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="unlock-title" className="text-xl font-extrabold text-white">
            {HEADING[reason]}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-slate-200">
          Designing is free. To share it or take it with you, unlock this design for <b className="text-white">{DESIGN_UNLOCK_PRICE}</b>, once.
        </p>
        <ul className="mt-4 space-y-2 text-[15px] text-slate-100">
          {DESIGN_UNLOCK_INCLUDES.map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-400" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
        <form onSubmit={(e) => void pay(e)} className="mt-5">
          <label htmlFor="unlock-email" className="block text-sm font-semibold text-slate-100">
            Email for the link <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="unlock-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 block h-11 w-full rounded-xl border border-slate-700 px-3 text-white focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30"
          />
          {error && (
            <p role="alert" className="mt-3 text-sm font-semibold text-red-300">
              {error}
            </p>
          )}
          <button
            ref={first}
            type="submit"
            disabled={busy}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-base font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-70"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden />}
            {busy ? "Opening checkout" : `Unlock for ${DESIGN_UNLOCK_PRICE}`}
          </button>
          <p className="mt-2 text-center text-xs text-slate-400">Paid securely with Stripe. You come straight back to your design.</p>
        </form>
      </div>
    </div>
  );
}
