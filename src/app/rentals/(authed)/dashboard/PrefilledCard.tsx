"use client";

import { useState } from "react";
import { Check, ChevronRight, ClipboardCheck } from "lucide-react";
import { markPrefilledSeen, type ToteBusiness } from "@/app/actions/tote-business";
import { detailGaps, FILLED_FIELDS, type Prefilled } from "@/lib/pack-prefilled";
import type { SettingsId } from "@/lib/rental-settings";

/** What Storage Network filled in from their website and profile, and what's still theirs to add */
export default function PrefilledCard({ prefilled, biz, onOpen }: { prefilled: Prefilled; biz: ToteBusiness; onOpen: (tab: "settings" | "pricing", anchor?: SettingsId) => void }) {
  const [closed, setClosed] = useState(false);
  const gaps = detailGaps(biz as unknown as Record<string, unknown>, prefilled.samplePrices);
  if (closed || (!prefilled.fields.length && !gaps.length)) return null;
  const row = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left text-base font-semibold hover:bg-slate-800";
  const item = (key: string, done: boolean) => (
    <li key={`${done}-${key}`}>
      <button type="button" onClick={() => onOpen(FILLED_FIELDS[key].tab, FILLED_FIELDS[key].anchor)} className={row}>
        {done ? <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden /> : <span className="h-4 w-4 shrink-0 rounded-full border-2 border-yellow-400" aria-hidden />}
        <span className="min-w-0 flex-1">{key === "packages" && !done ? "Your prices (these are examples)" : FILLED_FIELDS[key].label}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      </button>
    </li>
  );
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5" aria-labelledby="filled-h">
      <div className="flex items-start gap-3">
        <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
        <div className="min-w-0">
          <h2 id="filled-h" className="font-bold">{prefilled.fields.length ? "We filled in what we could find" : "A few things to add"}</h2>
          {prefilled.fields.length > 0 && <p className="text-sm text-slate-400">From your website and public pages. Check each one before you go live.</p>}
        </div>
      </div>
      {prefilled.fields.length > 0 && <ul className="mt-3 grid gap-x-4 sm:grid-cols-2">{prefilled.fields.map((k) => item(k, true))}</ul>}
      {gaps.length > 0 && (
        <>
          <p className="mt-3 px-2 text-sm font-bold text-yellow-400">Still needed from you</p>
          <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">{gaps.map((k) => item(k, false))}</ul>
        </>
      )}
      <button
        type="button"
        onClick={() => {
          setClosed(true);
          markPrefilledSeen().catch(() => {});
        }}
        className="mt-3 min-h-11 rounded-lg bg-slate-800 px-4 text-sm font-bold hover:bg-slate-700"
      >
        {gaps.length ? "Hide this" : "Looks right"}
      </button>
    </section>
  );
}
