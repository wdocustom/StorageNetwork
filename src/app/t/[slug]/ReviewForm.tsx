"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { submitToteReview } from "@/app/actions/tote-reviews";
import { StarPicker, StarRow } from "@/components/totes/Stars";

/** "Pat Doe" → "Pat D." — what shows with the review unless they change it. */
export function publicName(full: string): string {
  const [first, ...rest] = full.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

export default function ReviewForm({
  slug,
  token,
  businessName,
  customerName,
  existing,
  startRating,
}: {
  slug: string;
  token: string;
  businessName: string;
  customerName: string;
  /** Their review, if they've left one: the form edits it */
  existing?: { rating: number; body: string | null; customer_name: string } | null;
  /** A star tapped in the email */
  startRating?: number;
}) {
  const [rating, setRating] = useState(existing?.rating ?? startRating ?? 0);
  const [name, setName] = useState(existing?.customer_name ?? publicName(customerName));
  const [body, setBody] = useState(existing?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setError("Pick a star rating.");
    setBusy(true);
    setError("");
    const res = await submitToteReview(slug, token, { rating, name, body }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setSaved(true);
  };

  if (saved) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center ring-1 ring-[#DCE2EA]" role="status">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
          <Check className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-3 text-xl font-extrabold">Thanks, {name.split(" ")[0]}!</p>
        <div className="mt-2 flex justify-center">
          <StarRow rating={rating} size={22} />
        </div>
        <p className="mt-2 text-[#3F5068]">Your review helps {businessName} and people moving nearby.</p>
        <button type="button" onClick={() => setSaved(false)} className="mt-3 text-sm font-semibold underline underline-offset-4">
          Edit your review
        </button>
      </div>
    );
  }

  const field =
    "w-full rounded-xl border border-[#C9D2DE] bg-white px-4 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8693A6] focus:border-[#0E1A2B] focus:ring-2 focus:ring-[#0E1A2B]/15";
  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA] sm:p-6">
      <StarPicker value={rating} onChange={setRating} />
      <label className="block">
        <span className="mb-1.5 block font-bold">What was it like?</span>
        <textarea
          className={`${field} min-h-28`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={1000}
          placeholder="Delivery, the totes, pickup: anything that stood out."
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block font-bold">Name shown with your review</span>
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoComplete="name" />
      </label>
      {error && (
        <p className="text-sm font-semibold text-[#B42318]" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-lg font-extrabold disabled:opacity-60"
        style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />} {existing ? "Update review" : "Post review"}
      </button>
      <p className="text-center text-xs text-[#56657B]">{businessName} may show your review on their booking site.</p>
    </form>
  );
}
