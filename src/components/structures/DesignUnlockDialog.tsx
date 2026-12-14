"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The public designer's paywall. Designing is free; sharing a design or
// downloading its PDF unlocks it for $29, paid once per design at Stripe.
// Only visitors see it (an installer with designer access shares and
// downloads without it), so the discount code field is customers' only.
// Codes live in Stripe (lib/server/design-unlock); a link can carry one as
// ?code=SPRING10 and it's applied when the dialog opens.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Tag, X } from "lucide-react";
import { checkDesignPromo, startDesignUnlock } from "@/app/actions/design-unlock";
import { DESIGN_UNLOCK_CENTS, DESIGN_UNLOCK_INCLUDES, DESIGN_UNLOCK_LIST_PRICE, DESIGN_UNLOCK_PRICE, DESIGN_UNLOCK_SALE_ON, DESIGN_UNLOCK_SALE_TAG } from "@/lib/structures/design-unlock";
import type { StructureSpec } from "@/lib/structures/spec";

export type UnlockReason = "buy" | "share" | "pdf";

const HEADING: Record<UnlockReason, string> = {
  buy: "Get the plans for this design",
  share: "Share this design",
  pdf: "Download the PDF",
};

type Applied = { code: string; priceCents: number; off: string };

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export default function DesignUnlockDialog({ spec, reason, onClose }: { spec: StructureSpec; reason: UnlockReason; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  // Discount code: closed behind "Have a code?" until wanted
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const priceCents = applied?.priceCents ?? DESIGN_UNLOCK_CENTS;

  const apply = async (raw: string) => {
    const typed = raw.trim();
    if (!typed) {
      setCodeError("Enter a code.");
      return;
    }
    setChecking(true);
    setCodeError(null);
    const got = await checkDesignPromo(typed).catch(() => ({ ok: false as const, error: "We couldn't check that code. Try again." }));
    setChecking(false);
    if (got.ok) {
      setApplied({ code: got.code, priceCents: got.priceCents, off: got.off });
      setCodeOpen(false);
    } else {
      setApplied(null);
      setCodeError(got.error);
    }
  };

  // A link with ?code=… applies it as the dialog opens
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("code");
    if (!fromLink) return;
    setCode(fromLink);
    setCodeOpen(true);
    void apply(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const got = await startDesignUnlock({ spec, email: email || null, promo: applied?.code ?? null }).catch(() => ({ ok: false as const, error: "Couldn't reach checkout. Try again." }));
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
          Designing is free. To build it, unlock this design for{" "}
          {applied ? (
            <>
              <s className="text-slate-400">{DESIGN_UNLOCK_SALE_ON ? DESIGN_UNLOCK_LIST_PRICE : DESIGN_UNLOCK_PRICE}</s> <b className="text-white">{dollars(priceCents)}</b>
            </>
          ) : (
            <>
              {DESIGN_UNLOCK_SALE_ON && <s className="text-slate-400">{DESIGN_UNLOCK_LIST_PRICE}</s>}{" "}
              <b className="text-white">{DESIGN_UNLOCK_PRICE}</b>
            </>
          )}
          , once.
        </p>
        {DESIGN_UNLOCK_SALE_ON && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-yellow-400/15 px-2.5 py-1 text-xs font-bold text-yellow-300">
            <Tag className="h-3.5 w-3.5" aria-hidden /> {DESIGN_UNLOCK_SALE_TAG}
          </p>
        )}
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
            className="mt-1 block h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30"
          />
          {/* ── Discount code ── */}
          <div className="mt-3">
            {applied ? (
              <p className="flex min-h-11 items-center gap-2 text-sm text-emerald-300" aria-live="polite">
                <Tag className="h-4 w-4 flex-none" aria-hidden />
                <span>
                  <b className="font-bold uppercase">{applied.code}</b>: {applied.off}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setApplied(null);
                    setCode("");
                  }}
                  className="ml-auto font-semibold text-slate-300 underline underline-offset-2 hover:text-white"
                >
                  Remove
                </button>
              </p>
            ) : codeOpen ? (
              <div>
                <label htmlFor="unlock-code" className="block text-sm font-semibold text-slate-100">
                  Discount code
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="unlock-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter applies the code instead of paying
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void apply(code);
                      }
                    }}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Code"
                    className="block h-11 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 uppercase text-white placeholder:normal-case focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30"
                  />
                  <button
                    type="button"
                    onClick={() => void apply(code)}
                    disabled={checking}
                    className="flex h-11 flex-none items-center gap-1.5 rounded-xl border border-slate-600 px-4 text-sm font-bold text-white hover:border-yellow-400 disabled:opacity-60"
                  >
                    {checking && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
                    Apply
                  </button>
                </div>
                {codeError && (
                  <p role="alert" className="mt-1.5 text-sm font-semibold text-red-300">
                    {codeError}
                  </p>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => setCodeOpen(true)} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-300 underline underline-offset-2 hover:text-white">
                <Tag className="h-4 w-4" aria-hidden /> Have a discount code?
              </button>
            )}
          </div>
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
            {busy ? "Opening checkout" : priceCents === 0 ? "Unlock for free" : `Unlock for ${dollars(priceCents)}`}
          </button>
          <p className="mt-2 text-center text-xs text-slate-400">Paid securely with Stripe. You come straight back to your design.</p>
        </form>
      </div>
    </div>
  );
}
