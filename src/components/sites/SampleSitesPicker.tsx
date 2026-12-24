"use client";

import { useState, type ReactNode } from "react";

// Three made-up businesses, each in its own look: tap a name to see it.

export default function SampleSitesPicker({ names, children }: { names: string[]; children: ReactNode[] }) {
  const [on, setOn] = useState(0);
  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col items-center">
      <div className="relative">
        {children.map((c, i) => (
          <div key={i} className={i === on ? "" : "hidden"}>
            {c}
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-2" role="group" aria-label="Sample sites">
        {names.map((n, i) => (
          <button
            key={n}
            type="button"
            aria-pressed={i === on}
            onClick={() => setOn(i)}
            className={`min-h-11 rounded-full px-4 text-base font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] ${i === on ? "bg-white text-[#0E1A2B]" : "text-white ring-2 ring-white/30 hover:ring-white"}`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
