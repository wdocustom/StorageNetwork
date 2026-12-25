"use client";

// Shared pieces of the installer dashboard: buttons, cards, rows, copy and share.

import { useState } from "react";
import { ChevronRight, Loader2, type LucideIcon } from "lucide-react";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";
const base = `flex w-full items-center justify-center gap-2 rounded-xl px-4 font-extrabold disabled:opacity-50 ${focus}`;
export const primaryBtn = `${base} min-h-14 bg-yellow-400 text-lg text-slate-950 hover:bg-yellow-300`;
export const secondaryBtn = `${base} min-h-12 bg-slate-800 text-base text-white hover:bg-slate-700`;
export const quietBtn = `min-h-11 text-sm font-semibold text-yellow-400 hover:text-yellow-300 disabled:opacity-50 ${focus}`;
export const inputCls =
  "min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none";

export function Card({ title, action, children, id }: { title?: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="rounded-2xl bg-slate-900 p-4">
      {title && (
        <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-white">{title}</h2>
          {action && <div className="-my-2 flex shrink-0 items-center">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Busy({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Working" /> : <>{children}</>;
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-500/15 px-3.5 py-3 text-sm font-medium text-red-300">
      {children}
    </p>
  );
}

/** A row that opens something: icon, what it is, where it stands. */
export function OpenRow({ icon: Icon, title, detail, onClick, tone }: { icon: LucideIcon; title: string; detail?: string; onClick: () => void; tone?: "done" }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/60 active:bg-slate-800 ${focus}`}>
      <Icon className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{title}</span>
        {detail && <span className={`block text-sm ${tone === "done" ? "text-emerald-400" : "text-slate-400"}`}>{detail}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </button>
  );
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    window.prompt("Copy this link:", text);
  }
}

/** The phone's share sheet when there is one, else the clipboard. */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "cancelled"> {
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return "cancelled";
    }
  }
  await copyText(url);
  return "copied";
}

/** A copy button that says so. */
export function CopyButton({ text, label, className, onCopied }: { text: string; label: string; className: string; onCopied?: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await copyText(text);
        setDone(true);
        onCopied?.();
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}
