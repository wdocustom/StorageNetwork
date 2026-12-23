"use client";

// "Finish on your computer? Email this design to yourself" — under the offer.
// Visitors in Facebook's app often want to buy later on a computer; the
// email reopens their exact design (at their current price) anywhere.

import { useState } from "react";
import { Check, Loader2, Mail } from "lucide-react";

export default function EmailDesignLink({
  onSend,
  quiet = false,
  label = "Not ready? Email this design to yourself",
}: {
  onSend: (email: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** A small plain-text link (the Options step), not the bigger one under the offer */
  quiet?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  if (sent) {
    return (
      <p className="mt-3 flex items-center justify-center gap-1.5 text-base text-emerald-300">
        <Check className="h-3.5 w-3.5" /> Sent — open it on any device to pick up where you left off.
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          quiet
            ? "flex min-h-11 items-center text-base text-[#C3CEDD] underline underline-offset-4 hover:text-white"
            : "mx-auto mt-3 flex min-h-12 items-center gap-2 text-lg font-semibold text-[#C3CEDD] underline underline-offset-4 hover:text-white"
        }
      >
        {!quiet && <Mail className="h-5 w-5" aria-hidden />} {label}
      </button>
    );
  }
  return (
    <form
      className="mt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const r = await onSend(email).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
        setBusy(false);
        if (r.ok) setSent(true);
        else setError(r.error);
      }}
    >
      <div className="flex gap-2">
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          aria-label="Email address"
          className="min-h-14 min-w-0 flex-1 rounded-xl border-2 border-[#2A3D5E] bg-[#0E1A2B] px-4 text-lg text-white outline-none placeholder:text-[#8A9AB3] focus:border-[#FFC42E]"
        />
        <button
          type="submit"
          disabled={busy || !email}
          className="min-h-14 shrink-0 rounded-xl border-2 border-[#4A6087] px-5 text-lg font-bold text-white hover:bg-[#1B2D48] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send"}
        </button>
      </div>
      {error && <p className="mt-2 text-base text-amber-300">{error}</p>}
    </form>
  );
}
