"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — "what are you building?"
//
// The designer's starting point: a shed (one of the shed presets) or a
// chicken coop sized for a flock. Opens on a first visit, from the Shed /
// Coop toggle when there's no design of that kind on the device yet, and
// from "New". The coop is sized by startCoop (designer/edits.ts): the
// style's preset, then sizeForFlock to COOP_SPACE and HENS_PER_NEST.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { applyPreset, coopRoomy, FLOCK_BANDS, startCoop, type CoopStartStyle } from "@/lib/structures/designer/edits";
import { PRESETS, SHED_PRESETS, type PresetId } from "@/lib/structures/presets";
import type { StructureSpec } from "@/lib/structures/spec";

type Kind = StructureSpec["kind"];
type BirdSize = NonNullable<StructureSpec["coop"]>["birdSize"];


const ft = (inches: number) => Math.round((inches / 12) * 10) / 10;
const sizeText = (s: StructureSpec) => `${ft(s.width)} × ${ft(s.depth)} ft`;

export default function StructureStart({ d }: { d: Designer }) {
  const open = d.starter !== null;
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const close = d.openStarter; // a state setter: stable

  const [kind, setKind] = useState<Kind>("shed");
  const [shed, setShed] = useState<PresetId>("shed-10x12");
  const [style, setStyle] = useState<CoopStartStyle>("raised");
  const [band, setBand] = useState(1);
  const [birdSize, setBirdSize] = useState<BirdSize>("standard");

  // Each opening starts on the kind it was opened for
  useEffect(() => {
    if (d.starter) setKind(d.starter);
  }, [d.starter]);

  // Focus in on open, back where it was on close; Esc closes
  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = body;
      returnTo.current?.focus?.();
    };
  }, [open, close]);

  const hens = FLOCK_BANDS[band].hens;
  // What each coop style would come out as for this flock. Only while they're on
  // screen: designing three coops is most of the page's work, on the server and on every change
  const choosingCoop = open && kind === "coop";
  const coops = useMemo(() => {
    if (!choosingCoop) return null;
    const make = (s: CoopStartStyle) => {
      const spec = startCoop(d.spec, { hens, style: s, birdSize });
      return { spec, roomy: coopRoomy(spec) };
    };
    return { raised: make("raised"), "walk-in": make("walk-in"), tractor: make("tractor") };
  }, [choosingCoop, d.spec, hens, birdSize]);
  // A flock too big for a raised coop (or a tractor) goes walk-in
  const coopStyle: CoopStartStyle = style !== "walk-in" && coops && !coops[style].roomy ? "walk-in" : style;
  const coop = coops?.[coopStyle];

  if (!open) return null;

  const start = () => d.begin(coop ? coop.spec : applyPreset(d.spec, shed));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={(e) => e.target === e.currentTarget && d.openStarter(null)}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[100dvh] w-full overflow-auto rounded-t-2xl bg-slate-900 p-4 shadow-2xl outline-none sm:max-w-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-extrabold sm:text-2xl">
            What are you building?
          </h2>
          <button type="button" onClick={() => d.openStarter(null)} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div role="radiogroup" aria-label="Structure" className="mt-3 grid grid-cols-2 gap-3">
          <KindCard checked={kind === "shed"} onSelect={() => setKind("shed")} title="Shed" note="Storage, garden or workshop">
            <ShedPicture />
          </KindCard>
          <KindCard checked={kind === "coop"} onSelect={() => setKind("coop")} title="Chicken coop" note="Sized for your flock">
            <CoopPicture />
          </KindCard>
        </div>

        {!coops || !coop ? (
          <fieldset className="mt-5">
            <legend className="text-sm font-bold text-slate-200">Starting size</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SHED_PRESETS.map((id) => (
                <Chip key={id} checked={shed === id} onClick={() => setShed(id)}>
                  {sizeText(PRESETS[id])}
                  <small className="block text-[12px] font-normal text-slate-400">{PRESETS[id].name.replace(/^\S+\s/, "")}</small>
                </Chip>
              ))}
            </div>
            <p className="mt-2 text-sm text-slate-300">Any size, roof and door can be changed after.</p>
          </fieldset>
        ) : (
          <>
            <fieldset className="mt-5">
              <legend className="text-sm font-bold text-slate-200">How many hens?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {FLOCK_BANDS.map((b, i) => (
                  <Chip key={b.label} checked={band === i} onClick={() => setBand(i)}>
                    {b.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-sm font-bold text-slate-200">Breed size</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    ["bantam", "Bantam"],
                    ["standard", "Standard"],
                    ["large", "Large breed"],
                  ] as const
                ).map(([v, label]) => (
                  <Chip key={v} checked={birdSize === v} onClick={() => setBirdSize(v)}>
                    {label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-sm font-bold text-slate-200">Style</legend>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <StyleCard
                  checked={coopStyle === "raised"}
                  disabled={!coops.raised.roomy}
                  onSelect={() => setStyle("raised")}
                  title="Raised"
                  note={coops.raised.roomy ? `On legs, chores from outside · ${sizeText(coops.raised.spec)}` : "Too small for this flock"}
                >
                  <CoopPicture small />
                </StyleCard>
                <StyleCard checked={coopStyle === "walk-in"} onSelect={() => setStyle("walk-in")} title="Walk-in" note={`Stand inside to clean · ${sizeText(coops["walk-in"].spec)}`}>
                  <WalkInPicture />
                </StyleCard>
                <StyleCard
                  checked={coopStyle === "tractor"}
                  disabled={!coops.tractor.roomy}
                  onSelect={() => setStyle("tractor")}
                  title="Tractor"
                  note={coops.tractor.roomy ? `On wheels, onto fresh grass · ${sizeText(coops.tractor.spec)}` : "Too small for this flock"}
                >
                  <TractorPicture />
                </StyleCard>
              </div>
            </fieldset>
            <p className="mt-3 rounded-lg bg-slate-800/60 px-3 py-2 text-sm text-slate-200" aria-live="polite">
              <b>
                {sizeText(coop.spec)} {coopStyle} coop
              </b>{" "}
              for {hens} {birdSize === "standard" ? "" : `${birdSize === "large" ? "large" : "bantam"} `}hens: {coop.spec.coop!.nests.count} nest{coop.spec.coop!.nests.count === 1 ? "" : "s"}, roosts and
              vents sized for the flock.{coop.roomy ? "" : " That's the largest we frame; it's short of the recommended room, so plan on a bigger run."}
              {" "}Change the exact count on the Flock tab.
            </p>
          </>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => d.openStarter(null)} className="min-h-12 rounded-xl px-4 font-semibold text-slate-200 hover:bg-slate-800">
            Keep my current design
          </button>
          <button type="button" onClick={start} className="min-h-12 rounded-xl bg-yellow-400 px-5 font-bold text-slate-950 hover:bg-yellow-300">
            {kind === "coop" ? "Start this coop" : "Start this shed"}
          </button>
        </div>
      </div>
    </div>
  );
}

function KindCard({ checked, onSelect, title, note, children }: { checked: boolean; onSelect: () => void; title: string; note: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className="flex flex-col items-center rounded-2xl border-2 border-slate-800 bg-slate-800/60 p-3 text-center aria-checked:border-yellow-400 aria-checked:bg-yellow-400/10"
    >
      <span className="block h-20 w-full text-slate-200 sm:h-28">{children}</span>
      <span className="mt-1 block font-bold">{title}</span>
      <span className="block text-[13px] text-slate-300">{note}</span>
    </button>
  );
}

function StyleCard({ checked, disabled, onSelect, title, note, children }: { checked: boolean; disabled?: boolean; onSelect: () => void; title: string; note: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onSelect}
      className="flex items-center gap-3 rounded-xl border-2 border-slate-800 bg-slate-900 p-2 text-left disabled:opacity-50 aria-checked:border-yellow-400 aria-checked:bg-yellow-400/10"
    >
      <span className="block h-12 w-14 flex-none text-slate-200">{children}</span>
      <span className="min-w-0">
        <span className="block font-bold">{title}</span>
        <span className="block text-[12px] leading-snug text-slate-300">{note}</span>
      </span>
    </button>
  );
}

function Chip({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onClick}
      className="min-h-[44px] rounded-full border border-slate-800 bg-slate-800/60 px-4 py-1 text-left text-sm font-semibold leading-tight aria-pressed:border-yellow-400 aria-pressed:bg-yellow-400/10 aria-pressed:shadow-[inset_0_0_0_1px_#1d4ed8]"
    >
      {children}
    </button>
  );
}

// ── Pictures (line drawings, current color) ──────────────────────────────

const line = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

function ShedPicture() {
  return (
    <svg viewBox="0 0 120 80" className="h-full w-full" aria-hidden="true">
      <path d="M14 74 H106" {...line} />
      <path d="M24 74 V38 L60 12 L96 38 V74" {...line} />
      <path d="M18 42 L60 10 L102 42" {...line} />
      <path d="M44 74 V46 H76 V74 M60 46 V74" {...line} />
      <path d="M48 60 h4 M68 60 h4" {...line} />
    </svg>
  );
}

function CoopPicture({ small }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 120 80" className="h-full w-full" aria-hidden="true">
      <path d="M8 76 H112" {...line} />
      <path d="M30 50 V26 L58 10 L86 26 V50 Z" {...line} />
      <path d="M26 28 L58 8 L90 28" {...line} />
      <path d="M34 50 V76 M82 50 V76" {...line} />
      {/* Nest box on the side, ramp to the pop door */}
      <path d="M86 32 H98 V46 H86" {...line} />
      <path d="M50 50 V40 H60 V50" {...line} />
      {!small && <path d="M52 50 L36 76" {...line} />}
    </svg>
  );
}

function TractorPicture() {
  return (
    <svg viewBox="0 0 120 80" className="h-full w-full" aria-hidden="true">
      <path d="M8 76 H112" {...line} />
      {/* Coop on short legs at one end, the run beside it, runners and a handle, a wheel */}
      <path d="M16 46 V28 L32 18 L48 28 V46 Z" {...line} />
      <path d="M20 46 V70 M44 46 V70" {...line} />
      <path d="M48 70 V34 H96 V70" {...line} />
      <path d="M60 34 V70 M72 34 V70 M84 34 V70" {...line} strokeOpacity={0.45} />
      <path d="M12 70 H110 L116 64" {...line} />
      <circle cx="16" cy="70" r="6" {...line} />
    </svg>
  );
}

function WalkInPicture() {
  return (
    <svg viewBox="0 0 120 80" className="h-full w-full" aria-hidden="true">
      <path d="M8 76 H112" {...line} />
      <path d="M24 76 V36 L60 12 L96 36 V76" {...line} />
      <path d="M40 76 V48 H58 V76" {...line} />
      <path d="M74 76 V66 H84 V76" {...line} />
      <path d="M70 44 H88 V54 H70 Z" {...line} />
    </svg>
  );
}
