"use client";

// ═══════════════════════════════════════════════════════════════════════════
// A full-screen page over a dashboard page (the ticket shopping list, the post
// writer). Gets the whole screen and stays put, in the store or at the saw: the
// phone's back button closes it, and a reload opens the same page again.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

/**
 * The open view, kept in the address (?view=…). `hold` is asked before a view
 * closes, by the phone's back button too: return true to stay (there are
 * unsaved changes), and call `leave` to go after all.
 */
export function useView<T extends string>(views: readonly T[], hold?: (leave: () => void) => boolean) {
  const [view, setView] = useState<T | null>(null);
  const pushed = useRef(false);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const now = useRef<T | null>(null);
  now.current = view;

  useEffect(() => {
    const page = window.location.pathname;
    const read = () => {
      if (window.location.pathname !== page) return;
      const v = new URLSearchParams(window.location.search).get("view") as T | null;
      if (now.current && v !== now.current && holdRef.current?.(() => window.history.back())) {
        // Back was pressed on unsaved changes: put the view's address back
        window.history.pushState(null, "", `?view=${now.current}`);
        return;
      }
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
    if (holdRef.current?.(() => close())) return;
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
  // Kept in a ref: a page that passes a new function each render would
  // otherwise lose the box being typed in to the back button
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const prev = document.body.style.overflow;
    const from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    back.current?.focus({ preventScroll: true });
    // A drawer or QR code open on top closes first
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && document.querySelectorAll('[role="dialog"]').length === 1 && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      from?.focus?.({ preventScroll: true });
    };
  }, []);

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
