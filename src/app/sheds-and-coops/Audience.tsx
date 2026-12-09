"use client";

// The page's switch: homeowner or installer. Both sides are in the page
// (server-rendered, passed in); the switch shows one, keeps it in the address
// (?for=installer) so a link opens the right side, and turns the 3D model:
// a shed for homeowners, the sample coop an installer would send.

import { useEffect, useState, type ReactNode } from "react";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { PRESETS } from "@/lib/structures/presets";
import { SAMPLE_SPEC } from "@/lib/structures/sample-project";

export type Side = "homeowner" | "installer";

const SHED = PRESETS["shed-10x12"];

const TABS: { side: Side; label: string }[] = [
  { side: "homeowner", label: "I'm a homeowner" },
  { side: "installer", label: "I'm an installer" },
];

export default function Audience({ hero, body }: { hero: Record<Side, ReactNode>; body: Record<Side, ReactNode> }) {
  const [side, setSide] = useState<Side>("homeowner");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("for") === "installer") setSide("installer");
  }, []);

  const choose = (next: Side) => {
    setSide(next);
    const url = new URL(window.location.href);
    if (next === "installer") url.searchParams.set("for", "installer");
    else url.searchParams.delete("for");
    window.history.replaceState(window.history.state, "", url);
  };

  // Arrow keys move between the two, as a tab list should
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = side === "homeowner" ? "installer" : "homeowner";
    choose(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <>
      <section className="bg-[#e6cfa6] px-4 pb-10 pt-6 sm:px-[5vw] lg:pb-14">
        <div className="mx-auto grid max-w-[1200px] items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div>
            <div role="tablist" aria-label="Who are you?" onKeyDown={onKey} className="inline-flex rounded-xl bg-[#d4b887] p-1">
              {TABS.map((t) => (
                <button
                  key={t.side}
                  id={`tab-${t.side}`}
                  type="button"
                  role="tab"
                  aria-selected={side === t.side}
                  aria-controls={`panel-${t.side}`}
                  tabIndex={side === t.side ? 0 : -1}
                  onClick={() => choose(t.side)}
                  className="h-11 rounded-lg px-4 text-[15px] font-bold text-stone-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 aria-selected:bg-[#fbfaf7] aria-selected:text-stone-900 aria-selected:shadow"
                >
                  {t.label}
                </button>
              ))}
            </div>
            {(["homeowner", "installer"] as const).map((s) => (
              <div key={s} hidden={side !== s}>
                {hero[s]}
              </div>
            ))}
          </div>
          <figure>
            <StructurePreview3D spec={side === "installer" ? SAMPLE_SPEC : SHED} className="h-[clamp(280px,48vh,500px)] shadow-[0_20px_50px_-24px_rgba(68,48,20,0.55)]" />
            <figcaption className="mt-2 text-center text-sm text-stone-700">
              {side === "installer" ? "The sample coop an installer sends. Drag to turn it." : "A 10 × 12 storage shed, as the designer draws it. Drag to turn it."}
            </figcaption>
          </figure>
        </div>
      </section>
      {(["homeowner", "installer"] as const).map((s) => (
        <div key={s} id={`panel-${s}`} role="tabpanel" aria-labelledby={`tab-${s}`} hidden={side !== s}>
          {body[s]}
        </div>
      ))}
    </>
  );
}
