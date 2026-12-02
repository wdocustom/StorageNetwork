"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import type { MoveTote } from "@/app/actions/tote-moves";
import { formatToteCode } from "@/lib/tote-codes";

/** Search every tote in the move: which tote has it, and which room it went to. */
export default function MoveSearch({ totes }: { totes: MoveTote[] }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const hits = useMemo(
    () =>
      term
        ? totes.flatMap((t) => t.items.filter((i) => i.name.toLowerCase().includes(term)).map((i) => ({ tote: t, item: i })))
        : [],
    [totes, term],
  );
  const count = totes.reduce((s, t) => s + t.items.length, 0);

  return (
    <>
      <h1 className="text-3xl font-black">My move</h1>
      <p className="mt-1 text-stone-600">
        {totes.length} {totes.length === 1 ? "tote" : "totes"}, {count} items listed. Scan another tote to add it.
      </p>
      <label className="mt-5 flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 focus-within:border-slate-900">
        <Search className="h-5 w-5 shrink-0 text-stone-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item, e.g. coffee maker" aria-label="Find an item" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none" />
      </label>

      {term ? (
        hits.length === 0 ? (
          <p className="mt-4 text-stone-500">Nothing called &ldquo;{q.trim()}&rdquo; in your totes.</p>
        ) : (
          <ul className="mt-4 divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200">
            {hits.map(({ tote, item }) => (
              <li key={item.id}>
                <Link href={`/q/${tote.code}`} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                  <span className="flex-1">
                    <span className="font-semibold">{item.name}</span>
                    <span className="block text-sm text-stone-500">
                      {tote.nickname ?? `Tote ${formatToteCode(tote.code)}`}
                      {tote.room ? `, ${tote.room}` : ""}
                    </span>
                  </span>
                  <span className="font-mono text-sm font-bold">{formatToteCode(tote.code)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="mt-4 space-y-2">
          {totes.map((t) => (
            <li key={t.moveToteId}>
              <Link href={`/q/${t.code}`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-stone-200 hover:ring-stone-400">
                <span className="flex-1">
                  <span className="font-semibold">{t.nickname ?? "Unnamed tote"}</span>
                  <span className="block text-sm text-stone-500">
                    {t.items.length} items{t.room ? ` · ${t.room}` : ""}
                  </span>
                </span>
                <span className="font-mono text-sm font-bold">{formatToteCode(t.code)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
