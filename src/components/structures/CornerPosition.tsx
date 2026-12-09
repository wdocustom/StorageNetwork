"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — where an opening sits along its wall, the way a builder
// measures it: from a corner to the opening's edge (its rough opening).
// The nearer corner is the default; the other one is a tap away. Left and
// right are as seen from outside the wall.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useId, useState } from "react";
import { formatFeetInches, parseLength } from "@/lib/builder/units";
import { fromCorner, nearestCorner, offsetFromCorner, snapHalf, type Corner } from "@/lib/structures/render/plan";

export default function CornerPosition({
  length,
  at,
  range,
  onOffset,
}: {
  /** The wall's length */
  length: number;
  /** Where it is now: its center offset and its edges along the wall */
  at: { offset: number; s0: number; s1: number };
  /** The center offsets it may take */
  range: [number, number];
  onOffset: (offset: number) => void;
}) {
  const id = useId();
  const [pinned, setPinned] = useState<Corner | null>(null);
  const corner = pinned ?? nearestCorner(length, at);
  const distance = fromCorner(length, at, corner);
  // The distances the range allows, from this corner
  const ends = range.map((r) => fromCorner(length, { s0: at.s0 + (r - at.offset), s1: at.s1 + (r - at.offset) }, corner));
  const [lo, hi] = [Math.max(0, Math.min(...ends)), Math.max(...ends)];

  const [text, setText] = useState(formatFeetInches(distance));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(formatFeetInches(distance));
    setBad(false);
  }, [distance]);
  const commit = () => {
    const v = parseLength(text);
    if (v === null || v < 0) return setBad(true);
    setBad(false);
    const next = Math.min(range[1], Math.max(range[0], snapHalf(offsetFromCorner(length, at, corner, v))));
    if (next !== at.offset) onOffset(next);
    else setText(formatFeetInches(distance));
  };

  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span id={`${id}-corner`} className="text-slate-300">
          From the
        </span>
        <div role="group" aria-labelledby={`${id}-corner`} className="inline-flex gap-0.5 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          {(["left", "right"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={corner === c}
              onClick={() => setPinned(c)}
              className="min-h-9 rounded-md px-2.5 text-[13px] font-medium text-slate-200 hover:bg-slate-800 aria-pressed:bg-yellow-400 aria-pressed:text-slate-950"
            >
              {c === "left" ? "Left" : "Right"}
            </button>
          ))}
        </div>
        <label htmlFor={id} className="text-slate-300">
          corner to its edge
        </label>
        <input
          id={id}
          value={text}
          inputMode="text"
          autoComplete="off"
          aria-invalid={bad}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          className="h-10 w-24 rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 text-[15px] tabular-nums text-white aria-[invalid=true]:border-red-500"
        />
      </div>
      <p id={`${id}-hint`} className={`mt-1 text-[12px] ${bad ? "text-red-300" : "text-slate-400"}`}>
        {bad ? `Type a length, like 4' 6" or 54` : lo === hi ? "It fills the wall" : `${formatFeetInches(lo)} to ${formatFeetInches(hi)}, as seen from outside the wall`}
      </p>
    </div>
  );
}
