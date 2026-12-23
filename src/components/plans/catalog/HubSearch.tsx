"use client";

// The hub's search box: matches as you type (lib/catalog/search). The tiles
// under it stay the main choice; this is for people who know what they want.

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ChevronRight, Search, X } from "lucide-react";
import { ui } from "@/components/plans/catalog/chrome";
import TrackLink from "@/components/plans/catalog/TrackLink";
import { searchPlans, type SearchEntry } from "@/lib/catalog/search";
import { trackPlanEvent } from "@/lib/plan-events";

const MAX_SHOWN = 8;

export default function HubSearch({ entries }: { entries: SearchEntry[] }) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const found = useMemo(() => searchPlans(entries, typed), [entries, typed]);
  const searching = typed.length > 1;

  // Once they pause: how many plans matched, never what was typed
  useEffect(() => {
    if (!searching) return;
    const t = setTimeout(() => trackPlanEvent("hub_search", String(found.length)), 900);
    return () => clearTimeout(t);
  }, [searching, found.length, typed]);

  return (
    <div role="search" className="mb-3 sm:mb-6 sm:max-w-xl">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8FA0B8]" aria-hidden />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          placeholder="Search plans: tote rack, shed, chair…"
          aria-label="Search plans"
          aria-controls="hub-results"
          className="min-h-12 w-full rounded-xl border-2 border-[#2A3D5E] bg-[#13233A] pl-11 pr-2 text-[17px] [&:not(:placeholder-shown)]:pr-12 text-white outline-none placeholder:text-[#8FA0B8] focus:border-[#FFC42E] sm:text-lg"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-[#C3CEDD] hover:text-white">
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>
      <div id="hub-results" aria-live="polite">
        {searching &&
          (found.length ? (
            <>
              <p className={`mt-3 text-base ${ui.muted}`}>{found.length === 1 ? "1 plan" : `${found.length} plans`}</p>
              <ul className={`mt-2 divide-y divide-[#2A3D5E] overflow-hidden ${ui.panel}`}>
                {found.slice(0, MAX_SHOWN).map((e) => (
                  <li key={e.slug}>
                    <TrackLink event="hub_card" detail={`search:${e.slug}`} href={e.href} className="flex min-h-16 items-center gap-3 px-3 py-2 hover:bg-[#1B2E4A]">
                      <span className="relative h-12 w-16 flex-none overflow-hidden rounded-lg bg-[#EEF1F5]">
                        {e.thumb && <Image src={e.thumb} alt="" fill sizes="64px" className="object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">
                        <b className="block font-bold text-white">{e.title}</b>
                        <span className={`block text-base ${ui.muted}`}>{e.note}</span>
                      </span>
                      <ChevronRight className="h-5 w-5 flex-none text-[#8FA0B8]" aria-hidden />
                    </TrackLink>
                  </li>
                ))}
              </ul>
              {found.length > MAX_SHOWN && <p className={`mt-2 text-base ${ui.muted}`}>Add a word to narrow it down.</p>}
            </>
          ) : (
            <p className={`mt-3 text-base ${ui.muted}`}>We don&apos;t have a plan for that yet. Here&apos;s what you can build today:</p>
          ))}
      </div>
    </div>
  );
}
