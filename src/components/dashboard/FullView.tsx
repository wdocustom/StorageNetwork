"use client";

// ═══════════════════════════════════════════════════════════════════════════
// A full-screen page over a dashboard page (the ticket shopping list, the post
// writer). Gets the whole screen and stays put, in the store or at the saw: the
// phone's back button closes it, and a reload opens the same page again.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

/** The open view, kept in the address (?view=…) */
export function useView<T extends string>(views: readonly T[]) {
  const [view, setView] = useState<T | null>(null);
  const pushed = useRef(false);

  useEffect(() => {
    const read = () => {
      const v = new URLSearchParams(window.location.search).get("view") as T | null;
      setView(v && views.includes(v) ? v : null);
      if (!v) pushed.current = false;
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [views]);

  const open = useCallback((v: T) => {
    window.history.pushState(null, "", `?view=${v}`);
    pushed.current = true;
    setView(v);
  }, []);
  const close = useCallback(() => {
    if (pushed.current) window.history.back();
    else {
      window.history.replaceState(null, "", window.location.pathname);
      setView(null);
    }
  }, []);
  return { view, open, close };
}

export default function FullView({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    const from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    back.current?.focus({ preventScroll: true });
    // A drawer or QR code open on top closes first
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && document.querySelectorAll('[role="dialog"]').length === 1 && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      from?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <button
            ref={back}
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold leading-tight text-white">{title}</h2>
            {subtitle && <p className="truncate text-sm text-slate-400">{subtitle}</p>}
          </div>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-2xl space-y-3 p-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
