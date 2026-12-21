"use client";

import { useEffect } from "react";
import { Loader2, Move, X } from "lucide-react";
import type { MoveTargetRack } from "@/app/actions/tote-inventory";

// ── Move tote picker ─────────────────────────────────────────────────────
// The chosen rack drawn as a grid of spots (top row first, like the rack).
// Tap a spot, then confirm. A spot with a tote in it trades places.

export default function MoveTotePanel({
  racks,
  rackId,
  onRack,
  from,
  pick,
  onPick,
  busy,
  error,
  toteName,
  onConfirm,
  onClose,
}: {
  racks: MoveTargetRack[] | null;
  rackId: string | null;
  onRack: (id: string) => void;
  from: { rackId: string; col: number; row: number };
  pick: { col: number; row: number } | null;
  onPick: (p: { col: number; row: number }) => void;
  busy: boolean;
  error: string | null;
  toteName: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const rack = racks?.find((r) => r.id === rackId) ?? null;
  const slotAt = (col: number, row: number) => rack?.slots.find((s) => s.col === col && s.row === row);
  const picked = pick && rack ? slotAt(pick.col, pick.row) : undefined;
  const pickedFull = !!picked && (picked.item_count > 0 || !!picked.label);
  const pickedCode = pick && rack ? `${pick.col + 1}-${rack.rows - pick.row}` : "";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Move this tote"
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-2xl border border-slate-700 bg-slate-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white">Move {toteName}</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Pick a spot. Everything in the tote goes with it. If a tote is already there, they trade places.
            </p>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {!racks ? (
            error ? (
              <p className="py-8 text-center text-sm text-red-400">{error}</p>
            ) : (
              <div className="flex justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
              </div>
            )
          ) : (
            <>
              {racks.length > 1 && (
                <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
                  {racks.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => onRack(r.id)}
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        r.id === rackId ? "border-yellow-400 bg-yellow-400/10 text-yellow-400" : "border-slate-700 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {r.label}
                      {r.current ? " (this rack)" : ""}
                    </button>
                  ))}
                </div>
              )}
              {rack && (
                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${rack.cols}, minmax(0, 1fr))` }}>
                  {Array.from({ length: rack.rows }, (_, rowIdx) => {
                    const row = rack.rows - 1 - rowIdx;
                    return Array.from({ length: rack.cols }, (_, col) => {
                      const slot = slotAt(col, row);
                      const isFrom = rack.id === from.rackId && col === from.col && row === from.row;
                      const isPick = !!pick && pick.col === col && pick.row === row;
                      const full = !!slot && (slot.item_count > 0 || !!slot.label);
                      const code = `${col + 1}-${rack.rows - row}`;
                      return (
                        <button
                          key={`${col}-${row}`}
                          disabled={isFrom || busy}
                          onClick={() => onPick({ col, row })}
                          aria-pressed={isPick}
                          className={`flex min-h-[56px] flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-colors ${
                            isFrom
                              ? "cursor-not-allowed border-dashed border-slate-600 bg-slate-800/40"
                              : isPick
                                ? "border-yellow-400 bg-yellow-400/15"
                                : full
                                  ? "border-slate-700 bg-slate-800 hover:border-slate-500"
                                  : "border-slate-800 bg-slate-950 hover:border-slate-600"
                          }`}
                        >
                          <span className={`text-[10px] font-semibold ${isPick ? "text-yellow-400" : "text-slate-500"}`}>{code}</span>
                          <span className={`w-full truncate text-[11px] leading-tight ${full ? "text-white" : "text-slate-600"}`}>
                            {isFrom ? "This tote" : full ? slot!.label || `${slot!.item_count} item${slot!.item_count !== 1 ? "s" : ""}` : "Empty"}
                          </span>
                        </button>
                      );
                    });
                  })}
                </div>
              )}
              {rack && <p className="mt-2 text-center text-[11px] text-slate-500">Top shelf is row 1. Spots read column-row.</p>}
            </>
          )}
        </div>

        <div className="border-t border-slate-800 px-4 py-3">
          {error && racks && <p className="mb-2 text-xs text-red-400">{error}</p>}
          <button
            onClick={onConfirm}
            disabled={!pick || busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-2.5 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Move className="h-4 w-4" />}
            {!pick ? "Pick a spot" : pickedFull ? `Swap with ${picked!.label || `spot ${pickedCode}`}` : `Move to spot ${pickedCode}`}
          </button>
        </div>
      </div>
    </div>
  );
}
