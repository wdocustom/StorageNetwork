"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import type { MoveTote } from "@/app/actions/tote-moves";
import { RoomHeading } from "@/components/totes/RoomForm";
import { useFresh } from "@/components/totes/useFresh";
import ScanTote from "./ScanTote";
import { formatToteCode } from "@/lib/tote-codes";

const NO_ROOM = "No room yet";

/** Totes still out open their page; returned ones (now someone else's) don't. */
function ToteLink({ tote, className, children }: { tote: MoveTote; className: string; children: React.ReactNode }) {
  return tote.returned ? (
    <div className={className}>{children}</div>
  ) : (
    <Link href={`/q/${tote.code}`} className={className}>
      {children}
    </Link>
  );
}

/**
 * The whole move: search items, tote names, rooms and categories; filter
 * by room or category; totes grouped by the room they're going to.
 */
export default function MoveSearch({ totes }: { totes: MoveTote[] }) {
  const router = useRouter();
  // Someone else may be packing too
  useFresh(() => router.refresh(), !totes.length || totes.some((t) => !t.returned));
  const [q, setQ] = useState("");
  const [room, setRoom] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const term = q.trim().toLowerCase();

  const rooms = useMemo(() => Array.from(new Set(totes.map((t) => t.room || NO_ROOM))).sort(), [totes]);
  const categories = useMemo(
    () => Array.from(new Set(totes.flatMap((t) => t.items.map((i) => i.category).filter((c): c is string => !!c)))).sort(),
    [totes],
  );

  const inRoom = (t: MoveTote) => !room || (t.room || NO_ROOM) === room;
  const hits = useMemo(() => {
    if (!term && !category) return [];
    return totes
      .filter(inRoom)
      .flatMap((t) =>
        t.items
          .filter((i) => !category || i.category === category)
          .filter(
            (i) =>
              !term ||
              i.name.toLowerCase().includes(term) ||
              (i.category ?? "").toLowerCase().includes(term) ||
              (t.room ?? "").toLowerCase().includes(term) ||
              (t.nickname ?? "").toLowerCase().includes(term),
          )
          .map((i) => ({ tote: t, item: i })),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totes, term, category, room]);

  const count = totes.reduce((s, t) => s + t.items.length, 0);
  const byRoom = rooms
    .filter((r) => !room || r === room)
    .map((r) => [r, totes.filter((t) => (t.room || NO_ROOM) === r)] as const);
  const chip = (on: boolean) => `shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-stone-300"}`;

  return (
    <>
      <h1 className="text-3xl font-black">My packing list</h1>
      <p className="mt-1 text-stone-600">
        {totes.length ? `${totes.length} ${totes.length === 1 ? "tote" : "totes"}, ${count} ${count === 1 ? "item" : "items"} listed.` : "Nothing listed yet."}
        {!totes.length || totes.some((t) => !t.returned) ? "" : " These totes went back to the rental company; your lists are kept here."}
      </p>
      {(!totes.length || totes.some((t) => !t.returned)) && <ScanTote className="mt-4 bg-slate-900 text-white hover:bg-slate-800">Scan a tote</ScanTote>}
      <label className="mt-5 flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 focus-within:border-slate-900">
        <Search className="h-5 w-5 shrink-0 text-stone-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find anything, e.g. coffee maker" aria-label="Find an item" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none" />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="text-stone-400">
            <X className="h-5 w-5" />
          </button>
        )}
      </label>

      {rooms.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Room">
          <button type="button" className={chip(!room)} onClick={() => setRoom(null)}>
            All rooms
          </button>
          {rooms.map((r) => (
            <button key={r} type="button" className={chip(room === r)} onClick={() => setRoom(room === r ? null : r)}>
              {r}
            </button>
          ))}
        </div>
      )}
      {categories.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Category">
          {categories.map((c) => (
            <button key={c} type="button" className={chip(category === c)} onClick={() => setCategory(category === c ? null : c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {term || category ? (
        hits.length === 0 ? (
          <p className="mt-4 text-stone-500">Nothing matches{term ? ` “${q.trim()}”` : ""}{category ? ` in ${category}` : ""}.</p>
        ) : (
          <ul className="mt-4 divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200">
            {hits.map(({ tote, item }) => (
              <li key={item.id}>
                <ToteLink tote={tote} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">
                      {item.name}
                      {item.quantity > 1 ? ` ×${item.quantity}` : ""}
                    </span>
                    <span className="block truncate text-sm text-stone-500">
                      {[tote.nickname, tote.room, item.category].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-sm font-bold">{tote.returned ? "returned" : formatToteCode(tote.code)}</span>
                </ToteLink>
              </li>
            ))}
          </ul>
        )
      ) : (
        byRoom.map(([r, list]) => (
          <section key={r} className="mt-5">
            <RoomHeading
              room={r}
              count={list.length}
              tote={r === NO_ROOM ? undefined : list.find((t) => !t.returned)?.moveToteId}
              onRenamed={(to) => {
                if (room === r) setRoom(to);
                router.refresh();
              }}
            />
            <ul className="mt-2 space-y-2">
              {list.map((t) => (
                <li key={t.moveToteId}>
                  <ToteLink tote={t} className={`flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 ${t.returned ? "bg-stone-100 ring-stone-200" : "bg-white ring-stone-200 hover:ring-stone-400"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{t.nickname ?? "Unnamed tote"}</span>
                      <span className="block truncate text-sm text-stone-500">
                        {t.items.length ? t.items.slice(0, 4).map((i) => i.name).join(", ") + (t.items.length > 4 ? ` +${t.items.length - 4}` : "") : "Nothing listed yet"}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-sm font-bold">{t.returned ? "returned" : formatToteCode(t.code)}</span>
                  </ToteLink>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
