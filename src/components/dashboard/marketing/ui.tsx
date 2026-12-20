"use client";

// Shared pieces for the installer Marketing tab, in the tote rentals
// dashboard's style (GoogleProfileCard, MaxMarketing): one card style, a
// yellow icon tile with an extrabold title, numbered steps, copy fields with
// a "Copied" state and a bottom sheet on phones.

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";

export const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
export const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
export const primaryBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-black text-slate-950 transition hover:bg-yellow-300 disabled:opacity-60";
export const secondaryBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-bold text-white transition hover:bg-slate-700";
export const label = "text-[10px] font-bold uppercase tracking-wider text-slate-500";

export function Pill({ tone, children }: { tone: "emerald" | "slate" | "yellow"; children: React.ReactNode }) {
  const c = {
    emerald: "bg-emerald-400/10 text-emerald-400",
    slate: "bg-slate-800 text-slate-400",
    yellow: "bg-yellow-400/10 text-yellow-400",
  }[tone];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${c}`}>{children}</span>;
}

export function IconTile({ children }: { children: React.ReactNode }) {
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">{children}</span>;
}

/** Icon tile, title and a one-line description, with an optional pill on the right */
export function CardHead({ icon, title, desc, pill, as: H = "h2" }: { icon: React.ReactNode; title: string; desc?: React.ReactNode; pill?: React.ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="flex items-start gap-3">
      <IconTile>{icon}</IconTile>
      <div className="min-w-0 flex-1">
        <H className="text-lg font-extrabold leading-tight text-white">{title}</H>
        {desc && <p className="mt-0.5 text-sm text-slate-400">{desc}</p>}
      </div>
      {pill}
    </div>
  );
}

function useCopy(): [boolean, (text: string) => void] {
  const [done, setDone] = useState(false);
  const copy = (text: string) =>
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      })
      .catch(() => {});
  return [done, copy];
}

/** One line to copy: a value Google, a form or a sign asks for */
export function CopyField({ value, label: name }: { value: string; label: string }) {
  const [done, copy] = useCopy();
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-lg bg-slate-950/60 px-3 py-2">
      <span className="min-w-0 flex-1 break-words font-mono text-xs text-slate-200">{value}</span>
      <button
        type="button"
        onClick={() => copy(value)}
        className="flex min-h-9 shrink-0 items-center gap-1 rounded-md bg-slate-800 px-2.5 text-xs font-bold text-white hover:bg-slate-700"
        aria-label={`Copy ${name}`}
      >
        {done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        {done ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

/** A message or post to copy: its label, the text as it'll be pasted, and a copy button */
export function CopyText({ title, text }: { title: string; text: string }) {
  const [done, copy] = useCopy();
  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5">
        <span className={label}>{title}</span>
        <button
          type="button"
          onClick={() => copy(text)}
          className="flex min-h-9 items-center gap-1 rounded-md bg-slate-800 px-2.5 text-xs font-bold text-white hover:bg-slate-700"
          aria-label={`Copy ${title}`}
        >
          {done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {done ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="whitespace-pre-line px-3 py-2.5 text-sm leading-relaxed text-slate-200">{text}</p>
    </div>
  );
}

/** Numbered steps; `done` turns every circle emerald with a check */
export function Steps({ steps, done = false }: { steps: { title: string; body?: React.ReactNode }[]; done?: boolean }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${done ? "bg-emerald-400 text-slate-950" : "bg-slate-800 text-yellow-400"}`}>
            {done ? <Check className="h-4 w-4" /> : i + 1}
          </span>
          <div className="min-w-0 flex-1 text-sm text-slate-300">
            <p className="font-bold text-white">{s.title}</p>
            {s.body && <div className="mt-0.5">{s.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A detail view: a bottom sheet on phones, centered on bigger screens */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div className="relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border border-slate-800 bg-[#0B1220] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3">
          <p className="truncate text-base font-extrabold text-white">{title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-slate-800 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
