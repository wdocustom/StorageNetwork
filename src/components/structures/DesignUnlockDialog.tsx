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
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-stone-900/50 sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="unlock-title" className="text-xl font-extrabold text-stone-900">
            {HEADING[reason]}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-stone-700">
          Designing is free. To share it or take it with you, unlock this design for <b className="text-stone-900">{DESIGN_UNLOCK_PRICE}</b>, once.
        </p>
        <ul className="mt-4 space-y-2 text-[15px] text-stone-800">
          {DESIGN_UNLOCK_INCLUDES.map((line) => (
            <li key={line} className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
        <form onSubmit={(e) => void pay(e)} className="mt-5">
          <label htmlFor="unlock-email" className="block text-sm font-semibold text-stone-800">
            Email for the link <span className="font-normal text-stone-500">(optional)</span>
          </label>
          <input
            id="unlock-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 block h-11 w-full rounded-xl border border-stone-300 px-3 text-stone-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
          {error && (
            <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            ref={first}
            type="submit"
            disabled={busy}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 text-base font-bold text-white hover:bg-blue-800 disabled:opacity-70"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden />}
            {busy ? "Opening checkout" : `Unlock for ${DESIGN_UNLOCK_PRICE}`}
          </button>
          <p className="mt-2 text-center text-xs text-stone-500">Paid securely with Stripe. You come straight back to your design.</p>
        </form>
      </div>
    </div>
  );
}
