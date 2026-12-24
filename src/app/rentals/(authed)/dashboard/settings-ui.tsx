"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";

// Shared by the settings pages.

export const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5";
/** 16px text: smaller makes iPhones zoom in on tap */
export const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400 disabled:opacity-60";
export const label = "mb-1.5 block text-sm font-semibold text-slate-300";

export type SaveNote = { ok: boolean; text: string } | null;
/** Tells the settings menu this page has changes that aren't saved */
export type OnUnsaved = (unsaved: boolean) => void;

export function useUnsaved(dirty: boolean, onUnsaved: OnUnsaved) {
  useEffect(() => {
    onUnsaved(dirty);
    // The parent's setter changes every render; only a change here matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);
}

/** A form's Save button. It stays on screen, above the bottom edge, once there's something to save. */
export function SaveBar({ busy, dirty, note, text = "Save" }: { busy: boolean; dirty: boolean; note: SaveNote; text?: string }) {
  return (
    <div className={dirty ? "sticky bottom-0 z-10 -mx-4 border-t border-slate-700 bg-slate-900 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-5 sm:px-5" : ""}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !dirty} className="flex min-h-11 items-center gap-2 rounded-lg bg-yellow-400 px-6 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {text}
        </button>
        {note ? (
          <p className={`text-sm font-semibold ${note.ok ? "text-emerald-400" : "text-red-400"}`} role={note.ok ? "status" : "alert"}>
            {note.text}
          </p>
        ) : (
          dirty && <p className="text-sm text-slate-300">Not saved yet</p>
        )}
      </div>
    </div>
  );
}
