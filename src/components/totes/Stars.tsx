// Star ratings for tote rental reviews: a read-only row, and a 1–5 picker.

"use client";

import { useState } from "react";

const STAR = "M12 2.6l2.85 5.94 6.5.82-4.77 4.5 1.2 6.44L12 17.18 6.22 20.3l1.2-6.44L2.65 9.36l6.5-.82z";
const GOLD = "#F5B301";

/** Read-only stars, with partial fill for averages (4.6 → four and a bit). */
export function StarRow({ rating, size = 16, label }: { rating: number; size?: number; label?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label ?? `${rating.toFixed(1).replace(/\.0$/, "")} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, rating - i));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
            <defs>
              <clipPath id={`s${i}-${size}-${Math.round(fill * 100)}`}>
                <rect x="0" y="0" width={24 * fill} height="24" />
              </clipPath>
            </defs>
            <path d={STAR} fill="#D5DBE3" />
            <path d={STAR} fill={GOLD} clipPath={`url(#s${i}-${size}-${Math.round(fill * 100)})`} />
          </svg>
        );
      })}
    </span>
  );
}

const WORDS = ["", "Poor", "Fair", "Good", "Great", "Excellent"];

/** Pick 1–5 stars. Arrow keys move, like any radio group. */
export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div>
      <div className="flex gap-1" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            tabIndex={value === n || (!value && n === 1) ? 0 : -1}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(5, (value || 0) + 1));
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(1, (value || 2) - 1));
            }}
            className="rounded-lg p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0E1A2B]"
          >
            <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden className="motion-safe:transition-transform motion-safe:hover:scale-110">
              <path d={STAR} fill={n <= shown ? GOLD : "#D5DBE3"} />
            </svg>
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-sm font-semibold text-[#56657B]" aria-live="polite">
        {WORDS[shown]}
      </p>
    </div>
  );
}
