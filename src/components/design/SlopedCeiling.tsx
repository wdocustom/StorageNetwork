"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Sloped ceiling measurements and the to-scale picture of the racks that fit.
// Shared by the design studio (/design), the installer build page and the
// DIY plans designer.
// ═══════════════════════════════════════════════════════════════════════════

import {
  CEILING_CLEARANCE_IN,
  ceilingProfile,
  type CeilingSection,
  type CeilingShape,
  type SlopedWall,
  type SlopedWallForm,
} from "@/lib/sloped-ceiling";

const SHAPES: { value: CeilingShape; label: string; path: string }[] = [
  { value: "one-side", label: "One side lower", path: "M3 21V4L29 13V21Z" },
  { value: "peak", label: "Peak in the middle", path: "M3 21V13L16 4L29 13V21Z" },
  { value: "front-back", label: "Front to back", path: "M3 21V10L10 4H29V15L22 21ZM3 10H22L29 4M22 10V21" },
];

const inputClass =
  "w-full min-w-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-yellow-400 focus:outline-none";

/** The plans designer's inputs: bigger type and touch targets on navy */
const inputClassLarge =
  "min-h-14 w-full min-w-0 rounded-xl border-2 border-[#2A3D5E] bg-[#0E1A2B] px-4 text-lg text-white outline-none placeholder:text-[#8A9AB3] focus:border-[#FFC42E]";

export function SlopedWallFields({
  form,
  onChange,
  large = false,
}: {
  form: SlopedWallForm;
  onChange: (form: SlopedWallForm) => void;
  /** Sized and colored for the plans designer */
  large?: boolean;
}) {
  const field = (key: Exclude<keyof SlopedWallForm, "shape">, label: string, placeholder = "inches") => (
    <label className="block min-w-0">
      <span className={large ? "mb-1 block text-base font-semibold text-[#C3CEDD]" : "mb-1 block text-[11px] font-semibold text-zinc-400"}>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        value={form[key]}
        onChange={(e) => onChange({ ...form, [key]: e.target.value })}
        placeholder={placeholder}
        className={large ? inputClassLarge : inputClass}
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="How the ceiling slopes">
        {SHAPES.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={form.shape === s.value}
            onClick={() => onChange({ ...form, shape: s.value })}
            className={`flex flex-col items-center gap-1 px-1 py-2 text-center font-semibold leading-tight transition ${
              large ? "rounded-xl border-2 text-base" : "rounded-lg border text-[11px]"
            } ${
              form.shape === s.value
                ? "border-yellow-400 bg-yellow-400/10 text-yellow-300"
                : large
                  ? "border-[#2A3D5E] text-[#C3CEDD] hover:border-[#8A9AB3]"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
            }`}
          >
            <svg viewBox="0 0 32 24" className="h-6 w-8" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" aria-hidden>
              <path d={s.path} />
            </svg>
            {s.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 items-end gap-2">
        {form.shape === "front-back" ? (
          <>
            {field("width", "Wall width")}
            {field("left", "Lowest ceiling height")}
          </>
        ) : (
          <>
            {field("left", "Height at left end")}
            {field("right", "Height at right end")}
            {field("width", "Wall width")}
            {form.shape === "peak" ? field("peak", "Height at the peak") : field("flat", "Flat part (optional)")}
            {form.shape === "peak" && field("peakFromLeft", "Left end to peak", "middle")}
          </>
        )}
      </div>
      <p className={large ? "text-base leading-snug text-[#C3CEDD]" : "text-[11px] leading-snug text-zinc-500"}>
        {form.shape === "front-back"
          ? "Measure the height at the lowest point the racks will stand under."
          : form.shape === "peak"
            ? "Measure facing the wall, in inches."
            : "Measure facing the wall, in inches. The flat part is how far the ceiling stays level at the taller end."}{" "}
        Racks stop at least {CEILING_CLEARANCE_IN}&quot; below the ceiling.
      </p>
    </div>
  );
}

/** A rack and the levels stacked on it, each with the height it starts at. */
function levelRects(s: CeilingSection) {
  let bottom = 0;
  return [s, ...(s.stack ?? [])].map((l) => {
    const rect = { cols: l.cols, rows: l.rows, x: l.x, widthIn: l.widthIn, heightIn: l.heightIn, bottom };
    bottom += l.heightIn;
    return rect;
  });
}

/** Front view of the wall: the ceiling line with the racks under it, to scale. */
export function SlopedCeilingPreview({ wall, sections }: { wall: SlopedWall; sections: CeilingSection[] }) {
  const profile = ceilingProfile(wall);
  if ("error" in profile) return null;
  const W = wall.widthIn;
  const H = Math.max(...profile.points.map((p) => p.y));
  const y = (h: number) => H - h;
  const line = profile.points.map((p) => `${p.x},${y(p.y)}`).join(" ");
  const pad = Math.max(W, H) * 0.02;
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`}
      className="mx-auto block max-h-44 w-full"
      role="img"
      aria-label={`Racks from left to right: ${sections.map((s) => `${s.cols} wide by ${s.rows} tall${(s.stack ?? []).map((l) => `, then ${l.cols} by ${l.rows} on top`).join("")}`).join(", ")}`}
    >
      <polygon points={`0,${H} ${line} ${W},${H}`} className="fill-zinc-800/60 stroke-zinc-400" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      {sections.flatMap(levelRects).map((s, i) => (
        <g key={i} className="stroke-yellow-400" strokeWidth={1.25}>
          <rect x={s.x} y={y(s.bottom + s.heightIn)} width={s.widthIn} height={s.heightIn} className="fill-yellow-400/15" vectorEffect="non-scaling-stroke" />
          {Array.from({ length: s.cols - 1 }, (_, c) => {
            const x = s.x + ((c + 1) * s.widthIn) / s.cols;
            return <line key={`c${c}`} x1={x} x2={x} y1={y(s.bottom + s.heightIn)} y2={y(s.bottom)} strokeOpacity={0.4} vectorEffect="non-scaling-stroke" />;
          })}
          {Array.from({ length: s.rows - 1 }, (_, r) => {
            const ry = y(s.bottom + ((r + 1) * s.heightIn) / s.rows);
            return <line key={`r${r}`} x1={s.x} x2={s.x + s.widthIn} y1={ry} y2={ry} strokeOpacity={0.4} vectorEffect="non-scaling-stroke" />;
          })}
        </g>
      ))}
    </svg>
  );
}
