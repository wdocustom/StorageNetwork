"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowLeft, Check, ChevronRight, Loader2, type LucideIcon } from "lucide-react";

// Shared by the dashboard's screens: the bar that keeps the way back (and
// the one main action) on screen, list rows, and remembering your place.

/** Stays at the top while you scroll. */
export function AreaBar({ back, onBack, children }: { back: string; onBack: () => void; children?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-20 -mx-4 -mt-5 mb-4 flex items-center justify-between gap-3 bg-slate-950/95 px-4 py-2 backdrop-blur">
      <button type="button" onClick={onBack} className="-ml-2 flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-2 text-base font-semibold text-slate-300 hover:bg-slate-900 hover:text-white">
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{back}</span>
      </button>
      {children}
    </div>
  );
}

export const barAction = "flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-yellow-400 px-3.5 text-sm font-bold text-slate-950 hover:bg-yellow-300";
export const list = "divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900";
export const row =
  "flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-800/60 active:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
export const groupTitle = "mb-1.5 text-sm font-semibold text-slate-400";
export const moreBtn = "min-h-11 w-full px-3.5 text-left text-sm font-semibold text-yellow-400 hover:bg-slate-800/60";
/** Call, text, email: equal halves or thirds of a line */
export const reachBtn = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-800 px-2 text-sm font-bold text-white hover:bg-slate-700";
export const search = "w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

export function MenuRow({ icon: Icon, title, now, bright = false, onOpen }: { icon: LucideIcon; title: string; now: React.ReactNode; bright?: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className={`${row} min-h-14`}>
        <Icon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
        <span className="shrink-0 font-semibold">{title}</span>
        <span className={`min-w-0 flex-1 truncate text-right text-sm ${bright ? "font-semibold text-yellow-400" : "text-slate-400"}`}>{now}</span>
        <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
      </button>
    </li>
  );
}

/** What just happened, at the bottom of the screen */
export function Toast({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div
      className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-slate-950 shadow-xl"
      role="status"
    >
      <Check className="h-4 w-4 shrink-0" aria-hidden /> {children}
    </div>
  );
}

export const Spinner = () => (
  <div className="flex justify-center py-10 text-slate-500" role="status" aria-label="Loading">
    <Loader2 className="h-5 w-5 animate-spin" />
  </div>
);

export const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
export const smsHref = (p: string) => `sms:${p.replace(/[^\d+]/g, "")}`;

/**
 * One screen swapped for another: a page opens at its top with its heading
 * read out, and going back returns to where they were in the list. Call
 * `leaving()` right before opening something.
 */
export function usePlace(id: string | null) {
  const heading = useRef<HTMLHeadingElement>(null);
  const places = useRef(new Map<string, number>());
  const last = useRef<string | null>(id);
  useLayoutEffect(() => {
    if (last.current === id) return;
    last.current = id;
    const key = id ?? "";
    const y = places.current.get(key);
    places.current.delete(key);
    const settle = () => {
      window.scrollTo({ top: y ?? 0 });
      if (y === undefined) heading.current?.focus({ preventScroll: true });
    };
    settle();
    // Again once the browser has done its own scrolling for the Back button
    const f = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(f);
  }, [id]);
  return { heading, leaving: () => void places.current.set(id ?? "", window.scrollY) };
}

/** Today where they are, not in London */
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
export const shortDay = (d: string) => fmt(d, { month: "short", day: "numeric" });
export const weekDay = (d: string) => fmt(d, { weekday: "short", month: "short", day: "numeric" });
