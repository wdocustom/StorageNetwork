"use client";

// Reviews tab: what customers said, and what the booking site shows.
// Reviews arrive by themselves: customers are asked when they say they're
// ready for pickup, or when the business marks their totes picked up.

import { useEffect, useState } from "react";
import { ExternalLink, Eye, EyeOff, Loader2, Star } from "lucide-react";
import { listMyReviews, setReviewShown, setShowReviewsOnSite, type ToteReview } from "@/app/actions/tote-reviews";
import { StarRow } from "@/components/totes/Stars";
import { storefrontUrl } from "@/lib/tote-business";
import { tagLabel } from "@/lib/tote-reviews";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function Switch({ on, onClick, busy, label }: { on: boolean; onClick: () => void; busy?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      disabled={busy}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
        on ? "bg-yellow-400" : "bg-slate-700"
      }`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  );
}

export default function ReviewsPanel({ slug }: { slug: string }) {
  const [data, setData] = useState<{ showOnSite: boolean; reviews: ToteReview[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    listMyReviews()
      .then(setData)
      .catch(() => setData({ showOnSite: false, reviews: [] }));
  }, []);

  if (!data) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />;
  const { reviews, showOnSite } = data;
  const shown = reviews.filter((r) => r.shown);
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  const toggleSite = async () => {
    setBusy("site");
    setError("");
    const res = await setShowReviewsOnSite(!showOnSite).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setData({ ...data, showOnSite: !showOnSite });
  };
  const toggleOne = async (r: ToteReview) => {
    setBusy(r.id);
    setError("");
    const res = await setReviewShown(r.id, !r.shown).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setData({ ...data, reviews: reviews.map((x) => (x.id === r.id ? { ...x, shown: !x.shown } : x)) });
  };

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold">Show reviews on your booking site</h2>
            <p className="mt-1 text-sm text-slate-400">
              {showOnSite
                ? shown.length
                  ? `Your site shows ${shown.length} review${shown.length === 1 ? "" : "s"} under your packages. Hide any one below.`
                  : "On. Reviews you show will appear under your packages."
                : "Off. Turn it on to show the reviews you pick under your packages."}
            </p>
          </div>
          <Switch on={showOnSite} onClick={toggleSite} busy={busy === "site"} label="Show reviews on your booking site" />
        </div>
        {showOnSite && shown.length > 0 && (
          <a href={`${storefrontUrl(slug)}#reviews`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-yellow-400 hover:underline">
            <ExternalLink className="h-4 w-4" /> See them on your site
          </a>
        )}
        {error && (
          <p className="mt-2 text-sm text-red-400" role="alert">
            {error}
          </p>
        )}
      </section>

      {reviews.length === 0 ? (
        <section className={`${card} text-center`}>
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-yellow-400/10 text-yellow-400">
            <Star className="h-5 w-5" />
          </span>
          <p className="mt-3 font-extrabold">No reviews yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            We ask every customer for one automatically: when they tell you their totes are ready for pickup, or when you mark the totes picked up.
          </p>
        </section>
      ) : (
        <>
          <p className="flex items-center gap-2 px-1 text-sm text-slate-400">
            <span className="text-lg font-extrabold text-white tabular-nums">{avg.toFixed(1)}</span>
            <StarRow rating={avg} size={16} />
            from {reviews.length} review{reviews.length === 1 ? "" : "s"}
          </p>
          <ul className="space-y-2">
            {reviews.map((r) => (
              <li key={r.id} className={`${card} ${r.shown ? "" : "opacity-60"}`}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-bold">{r.customer_name}</span>
                      <StarRow rating={r.rating} size={14} />
                      <span className="text-xs text-slate-500">{when(r.created_at)}</span>
                    </p>
                    {r.tags?.length > 0 && (
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {r.tags.map((t) => (
                          <span key={t} className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                            {tagLabel(t) ?? t}
                          </span>
                        ))}
                      </p>
                    )}
                    {r.body ? (
                      <p className="mt-1.5 whitespace-pre-line text-sm text-slate-300">{r.body}</p>
                    ) : (
                      !r.tags?.length && <p className="mt-1.5 text-sm italic text-slate-500">No comment</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleOne(r)}
                    disabled={busy === r.id}
                    aria-pressed={r.shown}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-700 disabled:opacity-60"
                  >
                    {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : r.shown ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {r.shown ? "Shown" : "Hidden"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
