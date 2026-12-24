"use client";

// Reviews: what customers said, anyone unhappy worth a call, and who to ask
// next. Customers are asked by email on their own; the ask list is for a
// nudge from the owner's own phone.

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Eye, EyeOff, Loader2, Mail, MapPin, MessageSquare, Phone } from "lucide-react";
import { listMyReviews, setReviewShown, setShowReviewsOnSite, type ToteReview } from "@/app/actions/tote-reviews";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { StarRow } from "@/components/totes/Stars";
import { tagLabel, toAsk } from "@/lib/tote-reviews";
import { AreaBar, MenuRow, Spinner, Toast, groupTitle, list, localToday, moreBtn, shortDay, smsHref, telHref } from "./area-ui";

const FIRST = 8;
const ASK_FIRST = 3;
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

export default function ReviewsPanel({
  name,
  siteUrl,
  bookings,
  googleLinked,
  onGoogle,
  onBooking,
  onHome,
}: {
  name: string;
  siteUrl: string;
  bookings: ToteBusinessBooking[];
  googleLinked: boolean;
  onGoogle: () => void;
  onBooking: (id: string) => void;
  onHome: () => void;
}) {
  const [data, setData] = useState<{ showOnSite: boolean; reviews: ToteReview[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [many, setMany] = useState(FIRST);
  const [allAsk, setAllAsk] = useState(false);
  const [today, setToday] = useState(localToday);

  const load = useCallback(() => {
    setFailed(false);
    listMyReviews()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    setToday(localToday());
    load();
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const top = (
    <>
      <AreaBar back="Home" onBack={onHome} />
      <h1 className="mb-4 text-2xl font-black">Reviews</h1>
    </>
  );
  if (!data)
    return (
      <div className="mx-auto max-w-2xl">
        {top}
        {failed ? (
          <div className="rounded-2xl bg-slate-900 p-4 text-sm">
            <p>We couldn&apos;t load your reviews.</p>
            <button type="button" onClick={load} className="mt-1 min-h-11 font-semibold text-yellow-400">
              Try again
            </button>
          </div>
        ) : (
          <Spinner />
        )}
      </div>
    );

  const { reviews, showOnSite } = data;
  const shown = reviews.filter((r) => r.shown);
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const byId = new Map(bookings.map((b) => [b.id, b]));
  const monthAgo = Date.now() - 30 * 86_400_000;
  const unhappy = reviews.filter((r) => r.rating <= 3 && new Date(r.created_at).getTime() > monthAgo && byId.has(r.booking_id));
  const ask = toAsk(bookings, new Set(reviews.map((r) => r.booking_id)), today);

  const toggleSite = async () => {
    setBusy("site");
    setError("");
    const res = await setShowReviewsOnSite(!showOnSite).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setData({ ...data, showOnSite: !showOnSite });
  };
  const toggleOne = async (r: ToteReview) => {
    setBusy(r.id);
    setError("");
    const res = await setReviewShown(r.id, !r.shown).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setData({ ...data, reviews: reviews.map((x) => (x.id === r.id ? { ...x, shown: !x.shown } : x)) });
    setToast(r.shown ? "Hidden from your site." : showOnSite ? "Showing on your site." : "It shows once reviews are on for your site.");
  };

  return (
    <div className="mx-auto max-w-2xl">
      {top}
      <div className="space-y-6">
        {reviews.length > 0 ? (
          <div className="flex items-center gap-4">
            <span className="text-5xl font-black tabular-nums">{avg.toFixed(1)}</span>
            <span>
              <StarRow rating={avg} size={22} />
              <span className="mt-0.5 block text-slate-300">
                {reviews.length.toLocaleString("en-US")} {reviews.length === 1 ? "review" : "reviews"}
              </span>
            </span>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">
            <p className="text-base font-bold text-white">No reviews yet</p>
            <p className="mt-1">We email every customer for one when their totes are ready to go back. New reviews show up here.</p>
          </div>
        )}
        {error && (
          <p className="rounded-xl bg-red-950 px-4 py-3 text-sm font-semibold text-red-200" role="alert">
            {error}
          </p>
        )}

        {unhappy.length > 0 && (
          <section aria-labelledby="unhappy">
            <h2 id="unhappy" className="mb-1.5 text-sm font-semibold text-amber-300">
              Worth a call
            </h2>
            <ul className={list}>
              {unhappy.map((r) => {
                const b = byId.get(r.booking_id)!;
                return (
                  <li key={r.id} className="flex items-center">
                    <button type="button" onClick={() => onBooking(b.id)} className="min-w-0 flex-1 px-3.5 py-3 text-left hover:bg-slate-800/60">
                      <span className="block truncate font-bold">{b.customer_name}</span>
                      <span className="block truncate text-sm text-slate-400">
                        {r.rating} {r.rating === 1 ? "star" : "stars"}
                        {r.tags?.length ? `: ${r.tags.map((t) => tagLabel(t) ?? t).join(", ").toLowerCase()}` : ""}
                      </span>
                    </button>
                    {b.customer_phone && (
                      <a href={telHref(b.customer_phone)} aria-label={`Call ${b.customer_name}`} className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-yellow-400 hover:bg-slate-800">
                        <Phone className="h-5 w-5" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {ask.length > 0 && (
          <section aria-labelledby="ask">
            <h2 id="ask" className={groupTitle}>
              Ask for a review <span className="tabular-nums">{ask.length}</span>
            </h2>
            <ul className={list}>
              {(allAsk ? ask : ask.slice(0, ASK_FIRST)).map((b) => (
                <AskRow key={b.id} b={b} link={`${siteUrl}/review/${b.access_token}`} name={name} onCopied={() => setToast("Link copied.")} />
              ))}
              {!allAsk && ask.length > ASK_FIRST && (
                <li>
                  <button type="button" onClick={() => setAllAsk(true)} className={moreBtn}>
                    Show all {ask.length}
                  </button>
                </li>
              )}
            </ul>
            <p className="mt-1.5 text-sm text-slate-400">Each customer gets one email from us. A quick note from you is a good reminder.</p>
          </section>
        )}

        <ul className={list} aria-label="Where reviews show">
          <li className="flex min-h-14 items-center gap-3 px-3.5 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Show on my booking site</span>
              <span className="block text-sm text-slate-400">
                {!showOnSite ? "Off" : shown.length ? `${shown.length} ${shown.length === 1 ? "shows" : "show"} under your packages` : "They'll appear under your packages"}
              </span>
            </span>
            {showOnSite && shown.length > 0 && (
              <a href={`${siteUrl}#reviews`} target="_blank" rel="noopener noreferrer" aria-label="See them on your site" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800">
                <ExternalLink className="h-5 w-5" />
              </a>
            )}
            <Switch on={showOnSite} onClick={toggleSite} busy={busy === "site"} label="Show reviews on my booking site" />
          </li>
          <MenuRow icon={MapPin} title="Google reviews" now={googleLinked ? "Linked" : "Add your link"} bright={!googleLinked} onOpen={onGoogle} />
        </ul>

        {reviews.length > 0 && (
          <section aria-labelledby="all">
            <h2 id="all" className={groupTitle}>
              Latest
            </h2>
            <ul className={list}>
              {reviews.slice(0, many).map((r) => (
                <ReviewRow key={r.id} r={r} busy={busy === r.id} onToggle={() => toggleOne(r)} />
              ))}
              {reviews.length > many && (
                <li>
                  <button type="button" onClick={() => setMany((n) => n + 20)} className={moreBtn}>
                    Show more ({(reviews.length - many).toLocaleString("en-US")} left)
                  </button>
                </li>
              )}
            </ul>
          </section>
        )}
      </div>
      <Toast>{toast}</Toast>
    </div>
  );
}

const askBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-yellow-400 hover:bg-slate-800";

function AskRow({ b, link, name, onCopied }: { b: ToteBusinessBooking; link: string; name: string; onCopied: () => void }) {
  const text = `Hi ${b.customer_name.split(" ")[0]}, thanks for renting from ${name}! Would you leave us a quick review? ${link}`;
  const copy = () =>
    navigator.clipboard
      .writeText(link)
      .then(onCopied)
      .catch(() => window.prompt("Copy the link", link));
  return (
    <li className="flex items-center pr-2">
      <span className="min-w-0 flex-1 px-3.5 py-3">
        <span className="block truncate font-bold">{b.customer_name}</span>
        <span className="block text-sm text-slate-400">Picked up {shortDay(b.pickup_date!)}</span>
      </span>
      <button type="button" onClick={copy} aria-label={`Copy ${b.customer_name}'s review link`} title="Copy link" className={`${askBtn} !text-slate-300`}>
        <Copy className="h-5 w-5" />
      </button>
      {b.customer_phone ? (
        <a href={`${smsHref(b.customer_phone)}?&body=${encodeURIComponent(text)}`} aria-label={`Text ${b.customer_name}`} title="Text" className={askBtn}>
          <MessageSquare className="h-5 w-5" />
        </a>
      ) : (
        <a href={`mailto:${b.customer_email}?subject=${encodeURIComponent("How did your move go?")}&body=${encodeURIComponent(text)}`} aria-label={`Email ${b.customer_name}`} title="Email" className={askBtn}>
          <Mail className="h-5 w-5" />
        </a>
      )}
    </li>
  );
}

function ReviewRow({ r, busy, onToggle }: { r: ToteReview; busy: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const long = (r.body?.length ?? 0) > 180;
  const tags = (r.tags ?? []).map((t) => tagLabel(t) ?? t).join(", ");
  return (
    <li className="px-3.5 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-bold">{r.customer_name}</p>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-400">
            <StarRow rating={r.rating} size={14} /> {when(r.created_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          disabled={busy}
          aria-label={r.shown ? `Hide ${r.customer_name}'s review` : `Show ${r.customer_name}'s review`}
          className={`-mr-1 flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 ${r.shown ? "text-slate-300" : "text-amber-300"}`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : r.shown ? <Eye className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
          {r.shown ? "Shown" : "Hidden"}
        </button>
      </div>
      {r.body && <p className={`mt-1.5 whitespace-pre-line text-[15px] text-slate-200 ${long && !open ? "line-clamp-3" : ""}`}>{r.body}</p>}
      {long && (
        <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="min-h-11 text-sm font-semibold text-yellow-400">
          {open ? "Show less" : "Read all of it"}
        </button>
      )}
      {tags && <p className="mt-1 text-sm text-slate-400">{tags}</p>}
    </li>
  );
}
