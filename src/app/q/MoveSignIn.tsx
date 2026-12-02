"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { requestMoveSignIn, signOutOfMoves } from "@/app/actions/tote-moves";

/** Email me a sign-in link: opens every move paid with that email. */
export default function MoveSignIn() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (sent) {
    return (
      <p className="flex items-start gap-2 rounded-xl bg-white p-4 text-stone-700 ring-1 ring-stone-200" role="status">
        <Mail className="mt-0.5 h-5 w-5 shrink-0" /> If {email} has moves with us, a sign-in link is on its way. It works once, for an hour.
      </p>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const r = await requestMoveSignIn(email).catch(() => ({ ok: false as const, error: "Something went wrong." }));
        setBusy(false);
        if (!r.ok) setError(r.error);
        else setSent(true);
      }}
    >
      <p className="font-bold">Moved with us before?</p>
      <p className="text-sm text-stone-600">Get a sign-in link to see every move and what was in each tote.</p>
      <div className="mt-3 flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          aria-label="Your email"
          autoComplete="email"
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base outline-none focus:border-slate-900"
        />
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 font-bold text-white disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Email me
        </button>
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{error}</p>}
    </form>
  );
}

export function SignOut() {
  const router = useRouter();
  return (
    <button type="button" onClick={() => signOutOfMoves().then(() => router.refresh())} className="font-semibold underline">
      Sign out on this device
    </button>
  );
}
