"use client";

// Shared pieces for the Marketing tab: text to copy, numbered steps, choices.

import { CopyButton } from "@/components/dashboard/ui";

const copyBtn = "flex min-h-11 shrink-0 items-center rounded-lg bg-slate-800 px-3.5 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400";

/** One line to copy: a value Google, a form or a sign asks for */
export function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <span className="mt-2 flex items-center gap-2 rounded-xl bg-slate-950 py-1.5 pl-3.5 pr-1.5">
      <span className="min-w-0 flex-1 break-words text-white" aria-label={label}>
        {value}
      </span>
      <CopyButton text={value} label="Copy" className={copyBtn} />
    </span>
  );
}

/** A message or post, as it'll be pasted, with its copy button */
export function CopyText({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-2 rounded-xl bg-slate-950 p-1.5 pl-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-400">{title}</span>
        <CopyButton text={text} label="Copy" className={copyBtn} />
      </div>
      <p className="whitespace-pre-line break-words pb-2 pr-2 pt-1 leading-relaxed text-white">{text}</p>
    </div>
  );
}

/** Steps in order */
export function Steps({ steps }: { steps: { title: string; body?: React.ReactNode }[] }) {
  return (
    <ol className="space-y-5">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-extrabold text-yellow-400" aria-hidden>
            {i + 1}
          </span>
          <div className="min-w-0 flex-1 text-slate-300">
            <p className="font-bold text-white">{s.title}</p>
            {s.body && <div className="mt-0.5">{s.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Pick one from a few short words */
export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={`min-h-11 rounded-xl px-3.5 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${value === id ? "bg-white text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Pick one from a few longer lines */
export function PickRow({ on, title, detail, onClick }: { on: boolean; title: string; detail?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
    >
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-yellow-400" : "border-slate-600"}`} aria-hidden>
        {on && <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block font-bold ${on ? "text-yellow-400" : "text-white"}`}>{title}</span>
        {detail && <span className="block text-sm text-slate-400">{detail}</span>}
      </span>
    </button>
  );
}
