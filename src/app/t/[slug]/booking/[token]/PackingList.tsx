"use client";

// The packing list on a customer's rental page: what's in each tote. It shows
// up a few days before the drop-off, free with the rental, and stays readable
// after the totes go back.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Lock, QrCode, Search } from "lucide-react";
import { startRentalList, type MoveTote, type RentalList } from "@/app/actions/tote-moves";
import ToteContents from "@/components/totes/ToteContents";
import { ToteIcon } from "@/components/totes/ToteArt";
import { formatToteCode } from "@/lib/tote-codes";
import { plural } from "@/lib/tote-changes";

const card = "scroll-mt-4 rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6";
const nameOf = (t: MoveTote) => (t.number ? `Tote ${t.number}` : `Tote ${formatToteCode(t.code!)}`);
const countOf = (t: MoveTote) => t.items.reduce((n, i) => n + i.quantity, 0);

export default function PackingList({ slug, token, lid, list, arrived }: { slug: string; token: string; lid: string; list: RentalList | null; /** The totes are with them */ arrived: boolean }) {
  const [totes, setTotes] = useState<MoveTote[] | null>(list?.totes ?? null);
  const [extra, setExtra] = useState(list);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    top.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [open]);
  const go = (id: string | null) => {
    moved.current = true;
    setOpen(id);
  };

  const q = find.trim().toLowerCase();
  const hits = useMemo(
    () =>
      q
        ? (totes ?? []).flatMap((t) => {
            const whole = [t.nickname, t.room].some((x) => x?.toLowerCase().includes(q));
            return t.items.filter((i) => whole || i.name.toLowerCase().includes(q) || i.category?.toLowerCase().includes(q)).map((item) => ({ t, item }));
          })
        : [],
    [totes, q],
  );

  if (!totes) {
    const start = async () => {
      setBusy(true);
      setError("");
      const r = await startRentalList(slug, token).catch(() => ({ ok: false as const, error: "That didn't work. Try again." }));
      setBusy(false);
      if (!r.ok) return setError(r.error);
      moved.current = true;
      setExtra(r.list);
      setTotes(r.list.totes);
    };
    return (
      <section className={card} aria-labelledby="packing-title">
        <h2 id="packing-title" className="text-2xl font-extrabold">
          Know what&apos;s in every tote
        </h2>
        <p className="mt-1 text-lg text-[#3F5068]">Your rental comes with a packing list, free. Use it so you&apos;re not opening ten totes to find the coffee maker.</p>
        {/* An example of what a search answers */}
        <div className="mt-4 rounded-[var(--r-in)] bg-[var(--page)] p-4" aria-hidden>
          <p className="flex items-center gap-2 text-[#56657B]">
            <Search className="h-4 w-4" /> coffee maker
          </p>
          <p className="mt-2 flex items-center gap-3 font-extrabold">
            <ToteIcon lid={lid} className="h-9 w-auto" /> Tote 7, Kitchen
          </p>
        </div>
        <ol className="mt-5 space-y-3">
          {["Write a number on each tote as you fill it. Tape and a marker work.", "Take a photo of what's inside, and we'll write the list. Or type it in.", "At the new place, search for anything to see which tote it's in."].map((t, i) => (
            <li key={t} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold" style={{ background: "var(--brand)", color: "var(--brand-ink)" }} aria-hidden>
                {i + 1}
              </span>
              <span className="pt-0.5">{t}</span>
            </li>
          ))}
        </ol>
        <button type="button" onClick={start} disabled={busy} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white hover:brightness-125 disabled:opacity-60">
          {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Start my packing list
        </button>
        {error && (
          <p className="mt-2 font-semibold text-red-700" role="alert">
            {error}
          </p>
        )}
        <p className="mt-3 flex items-start gap-2 text-sm text-[#56657B]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Only people with this page&apos;s link can see it.{arrived ? "" : " You can start now, before your totes arrive."}
        </p>
      </section>
    );
  }

  const tote = totes.find((t) => t.moveToteId === open);
  const back = totes.every((t) => t.returned);
  if (tote) {
    const i = totes.indexOf(tote);
    const next = totes[i + 1];
    const nav = "flex min-h-11 items-center gap-1 font-bold underline-offset-4 hover:underline";
    return (
      <section ref={top} className={card} aria-labelledby="packing-title">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => go(null)} className={nav}>
            <ChevronLeft className="h-5 w-5" aria-hidden /> All totes
          </button>
          {next && (
            <button type="button" onClick={() => go(next.moveToteId)} className={nav}>
              {nameOf(next)} <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          )}
        </div>
        <h2 id="packing-title" ref={heading} tabIndex={-1} className="mb-4 mt-1 text-2xl font-extrabold outline-none">
          {nameOf(tote)}
          {(tote.nickname || tote.room) && <span className="block text-lg font-normal text-[#3F5068]">{[tote.nickname, tote.room].filter(Boolean).join(", ")}</span>}
        </h2>
        <ToteContents
          key={tote.moveToteId}
          tote={tote}
          rental={token}
          readOnly={tote.returned}
          onChange={(p) => setTotes((l) => l!.map((t) => (t.moveToteId === tote.moveToteId ? { ...t, ...p } : t)))}
        />
      </section>
    );
  }

  const packed = totes.filter((t) => t.items.length).length;
  const items = totes.reduce((n, t) => n + countOf(t), 0);
  // Three rows, or as far as they've packed and a row more
  const last = totes.reduce((n, t, i) => (t.items.length || t.nickname || t.room ? i + 1 : n), 0);
  const upTo = Math.max(9, Math.ceil(last / 3) * 3 + 3);
  const shown = all || totes.length <= upTo + 3 ? totes : totes.slice(0, upTo);
  return (
    <section ref={top} className={card} aria-labelledby="packing-title">
      <h2 id="packing-title" ref={heading} tabIndex={-1} className="text-2xl font-extrabold outline-none">
        Your packing list
      </h2>
      <p className="mt-1 text-[#3F5068]">
        {items ? `${plural(items, "item")} in ${plural(packed, "tote")}.` : "Nothing listed yet."}
        {back ? " Your totes went back, and your list stays here." : items ? "" : " Pick a tote to start. The number is the one you write on it."}
      </p>
      {items > 0 && (
        <label className="mt-4 flex items-center gap-2 rounded-[var(--r-in)] border border-[#C9D3E0] px-3.5 focus-within:border-[var(--deep)] focus-within:ring-2 focus-within:ring-[#0E1A2B]/15">
          <Search className="h-5 w-5 shrink-0 text-[#66758A]" aria-hidden />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find anything" aria-label="Find an item" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-[#66758A]" />
        </label>
      )}
      {q ? (
        hits.length ? (
          <ul className="mt-3 divide-y divide-[#E6EAF0]">
            {hits.slice(0, 60).map(({ t, item }) => (
              <li key={item.id}>
                <button type="button" onClick={() => go(t.moveToteId)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                  <span className="min-w-0 flex-1 text-lg font-bold">{item.name}</span>
                  <span className="shrink-0 text-right">
                    <span className="block font-extrabold">{nameOf(t)}</span>
                    {t.room && <span className="block text-sm text-[#56657B]">{t.room}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[#56657B]">Nothing listed matches &ldquo;{find.trim()}&rdquo;.</p>
        )
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {shown.map((t) => {
            const n = countOf(t);
            return (
              <li key={t.moveToteId}>
                <button
                  type="button"
                  onClick={() => go(t.moveToteId)}
                  aria-label={`${nameOf(t)}${t.nickname || t.room ? `, ${t.nickname ?? t.room}` : ""}, ${n ? plural(n, "item") : "empty"}`}
                  className={`flex min-h-[76px] w-full flex-col justify-between overflow-hidden rounded-[var(--r-in)] border-t-[6px] px-2.5 pb-2 pt-1.5 text-left ring-1 ring-[var(--line)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] ${n ? "bg-white" : "bg-[var(--page)] text-[#56657B]"}`}
                  style={{ borderTopColor: n ? "var(--brand)" : "#C9D3E0" }}
                >
                  <span className="text-lg font-extrabold leading-tight tabular-nums">{t.number ?? formatToteCode(t.code!)}</span>
                  <span className="w-full truncate text-sm">{t.nickname ?? t.room ?? (n ? plural(n, "item") : "Empty")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!q && shown.length < totes.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 min-h-11 font-bold underline underline-offset-4">
          Show all {totes.length} totes
        </button>
      )}
      {extra?.labeled && !back && (
        <a href={extra.labelUrl} className="mt-3 flex min-h-11 items-center gap-2 font-bold underline underline-offset-4">
          <QrCode className="h-5 w-5 shrink-0" aria-hidden /> Open totes by scanning their labels with this phone
        </a>
      )}
    </section>
  );
}
