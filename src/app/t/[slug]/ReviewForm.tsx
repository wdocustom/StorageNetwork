"use client";

// A tote rental review in as few taps as possible: stars first, then the
// quick tags and an optional comment open up underneath.

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { submitToteReview } from "@/app/actions/tote-reviews";
import { StarPicker, StarRow } from "@/components/totes/Stars";
import { cleanTags, tagLabel, tagsFor } from "@/lib/tote-reviews";

/** "Pat Doe" → "Pat D." — what shows with the review unless they change it. */
export function publicName(full: string): string {
  const [first, ...rest] = full.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

export function TagPills({ tags, className = "" }: { tags: string[]; className?: string }) {
  const labels = tags.map(tagLabel).filter(Boolean) as string[];
  if (labels.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label="Tags">
      {labels.map((l) => (
        <li key={l} className="rounded-full bg-[var(--page)] px-2.5 py-1 text-sm font-semibold text-[#2A3A52]">
          {l}
        </li>
      ))}
    </ul>
  );
}

export default function ReviewForm({
  slug,
  token,
  businessName,
  googleUrl,
  customerName,
  existing,
  startRating,
  bare = false,
}: {
  slug: string;
  token: string;
  businessName: string;
  /** The business's Google profile: offered to everyone after they review (never only to happy customers, which Google forbids) */
  googleUrl?: string | null;
  customerName: string;
  /** Their review, if they've left one: the form edits it */
  existing?: { rating: number; body: string | null; customer_name: string; tags?: string[] } | null;
  /** A star tapped in the email */
  startRating?: number;
  /** Sits inside another card: no frame of its own */
  bare?: boolean;
}) {
  const [rating, setRating] = useState(existing?.rating ?? startRating ?? 0);
  const [tags, setTags] = useState<string[]>(existing?.tags ?? []);
  const [name, setName] = useState(existing?.customer_name ?? publicName(customerName));
  const [body, setBody] = useState(existing?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const rate = (n: number) => {
    setRating(n);
    setTags((t) => cleanTags(t, n)); // switching between happy and unhappy drops tags that no longer fit
    setError("");
  };
  const toggle = (key: string) => setTags((t) => (t.includes(key) ? t.filter((x) => x !== key) : [...t, key]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setError("Pick a star rating.");
    setBusy(true);
    setError("");
    const res = await submitToteReview(slug, token, { rating, name, body, tags }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setSaved(true);
  };

  const frame = bare ? "" : "rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6";

  if (saved) {
    return (
      <div className={`${frame} text-center`} role="status">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
          <Check className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-3 text-xl font-extrabold">Thanks, {name.split(" ")[0]}!</p>
        <div className="mt-2 flex justify-center">
          <StarRow rating={rating} size={22} />
        </div>
        <TagPills tags={tags} className="mt-3 justify-center" />
        <p className="mt-3 text-[#3F5068]">Your review helps {businessName} and people moving nearby.</p>
        {googleUrl && /^https:\/\//i.test(googleUrl) && (
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex min-h-12 items-center rounded-[var(--r-btn)] px-5 font-extrabold ring-2 ring-[#0E1A2B]/15 hover:ring-[#0E1A2B]"
          >
            Post it on Google too
          </a>
        )}
        <button type="button" onClick={() => setSaved(false)} className="mt-3 text-sm font-semibold underline underline-offset-4">
          Edit your review
        </button>
      </div>
    );
  }

  const offered = Object.entries(tagsFor(rating));
  const field =
    "w-full rounded-[var(--r-in)] border border-[#C9D2DE] bg-white px-4 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8693A6] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";
  return (
    <form onSubmit={submit} className={frame}>
      <StarPicker value={rating} onChange={rate} />

      {rating > 0 && (
        <div className="mt-4 space-y-5 motion-safe:animate-fadeInUp">
          <fieldset>
            <legend className="mb-2 font-bold">{rating >= 4 ? "What went well?" : "What could be better?"}</legend>
            <div className="flex flex-wrap gap-2">
              {offered.map(([key, label]) => {
                const on = tags.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(key)}
                    className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E1A2B] ${
                      on ? "border-[var(--deep)] bg-[var(--deep)] text-white" : "border-[#C9D2DE] bg-white text-[#0E1A2B] hover:border-[var(--deep)]"
                    }`}
                  >
                    {on && <Check className="h-4 w-4" aria-hidden />}
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-1.5 block font-bold">
              Anything else? <span className="font-normal text-[#56657B]">Optional</span>
            </span>
            <textarea
              className={`${field} min-h-24`}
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
        </div>
      )}

      {error && (
        <p className="mt-3 text-sm font-semibold text-[#B42318]" role="alert">
          {error}
        </p>
      )}
      {rating > 0 && (
        <>
          <button
            type="submit"
            disabled={busy}
            className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] text-lg font-extrabold disabled:opacity-60"
            style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin" />} {existing ? "Update review" : "Post review"}
          </button>
          <p className="mt-3 text-center text-xs text-[#56657B]">{businessName} may show your review on their booking site.</p>
        </>
      )}
    </form>
  );
}
