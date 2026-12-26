"use client";

// Shared pieces of Settings: rows, switches, money boxes and the save bar.

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";
import { useCurrency } from "@/components/currency/CurrencyContext";

const rowFocus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";

// ── Rows ───────────────────────────────────────────────────────────────────

/** A titled list of settings */
export function Group({ title, children, id }: { title?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-2xl bg-slate-900">
      {title && <h2 className="px-4 pb-1 pt-3.5 text-lg font-extrabold text-white">{title}</h2>}
      <div className="divide-y divide-slate-800">{children}</div>
    </section>
  );
}

/** One setting: its name, how it's set now, and a way in */
export function ValueRow({ title, value, onClick, href, external, warn, tour }: { title: string; value?: string; onClick?: () => void; href?: string; external?: boolean; warn?: boolean; tour?: string }) {
  const cls = `flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-800/60 active:bg-slate-800 ${rowFocus}`;
  const inside = (
    <>
      <span className="shrink-0 font-bold text-white">{title}</span>
      <span className={`min-w-0 flex-1 truncate text-right ${warn ? "font-semibold text-yellow-400" : "text-slate-400"}`}>{value}</span>
      <ChevronRight className="-mr-1 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </>
  );
  return href ? (
    <Link href={href} target={external ? "_blank" : undefined} className={cls}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} data-tour={tour} className={cls}>
      {inside}
    </button>
  );
}

function Track({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none ${on ? "bg-yellow-400" : "bg-slate-700"}`}>
      <span className={`h-6 w-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${on ? "translate-x-5" : ""}`} />
    </span>
  );
}

/** A setting that is only on or off */
export function SwitchRow({ title, detail, on, onChange, busy, tour }: { title: string; detail?: string; on: boolean; onChange: (on: boolean) => void; busy?: boolean; tour?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={busy} data-tour={tour} onClick={() => onChange(!on)} className={`flex min-h-[3.25rem] w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-slate-800/60 disabled:opacity-60 ${rowFocus}`}>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{title}</span>
        {detail && <span className="block text-sm text-slate-400">{detail}</span>}
      </span>
      <Track on={on} />
    </button>
  );
}

/** Just the switch, for rows that hold a price too */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`flex min-h-11 min-w-12 items-center rounded-lg ${rowFocus}`}>
      <Track on={on} />
    </button>
  );
}

// ── Boxes to type in ───────────────────────────────────────────────────────

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold text-slate-200">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-slate-400">{hint}</span>}
    </label>
  );
}

export const isMoney = (v: string) => /^\d*\.?\d{0,2}$/.test(v);
/** What was typed, as a number (null when it's empty or not one) */
export const asNumber = (v: string): number | null => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
/** 25 → "25", 12.5 → "12.50" */
export const plain = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function MoneyInput({ label, value, onChange, placeholder, disabled, suffix, className = "w-32" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; suffix?: string; className?: string }) {
  const { symbol } = useCurrency();
  return (
    <span className={`flex min-h-12 shrink-0 items-center rounded-xl border border-slate-700 bg-slate-950 px-3 focus-within:border-yellow-400 ${disabled ? "opacity-50" : ""} ${className}`}>
      {!suffix && <span className="mr-1 text-slate-400" aria-hidden>{symbol}</span>}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => isMoney(e.target.value) && onChange(e.target.value)}
        className="min-h-11 w-full min-w-0 bg-transparent text-base font-semibold text-white placeholder:font-normal placeholder:text-slate-500 focus:outline-none"
      />
      {suffix && <span className="ml-1 text-slate-400" aria-hidden>{suffix}</span>}
    </span>
  );
}

export function NumberInput({ label, value, onChange, placeholder, className = "w-20" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <input type="text" inputMode="numeric" aria-label={label} value={value} placeholder={placeholder} onChange={(e) => /^\d*$/.test(e.target.value) && onChange(e.target.value)} className={`${inputCls} ${className} text-center font-semibold`} />
  );
}

// ── Saving ─────────────────────────────────────────────────────────────────

/** Settings asks before a screen with unsaved changes closes */
export const UnsavedContext = createContext<(unsaved: boolean) => void>(() => {});

/**
 * Sticks to the bottom of a screen once something has changed. `onSave`
 * returns what went wrong, or nothing when it saved.
 */
/** `offer` shows Save when there's something to apply but nothing was edited, so leaving doesn't ask. */
export function SaveBar({ changed, offer = false, onSave, label = "Save" }: { changed: boolean; offer?: boolean; onSave: () => Promise<string | null | void>; label?: string }) {
  const setUnsaved = useContext(UnsavedContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    setUnsaved(changed);
    return () => setUnsaved(false);
  }, [changed, setUnsaved]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  if (!changed && !offer) return null;
  return (
    <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-slate-800 bg-slate-950 px-4 py-3">
      <ErrorNote>{error}</ErrorNote>
      <button
        type="button"
        disabled={busy}
        className={primaryBtn}
        onClick={async () => {
          setBusy(true);
          setError(null);
          let problem: string | null | void;
          try {
            problem = await onSave();
          } catch {
            problem = "That didn't save. Check your connection and try again.";
          }
          if (!live.current) return;
          setBusy(false);
          setError(problem ?? null);
        }}
      >
        <Busy on={busy}>{label}</Busy>
      </button>
    </div>
  );
}
