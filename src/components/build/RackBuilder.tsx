"use client";

// The tote rack: what nearly every quote is made of, so it's on the page, not
// behind a button. Pick a size, see it and its price, add it.

import { useState } from "react";
import { ChevronDown, Loader2, Minus, Plus } from "lucide-react";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
import type { IndoorDeliveryConfig } from "@/app/actions/delivery-fee";
import type { InstallerPricing } from "@/types/viewModels";
import { rails2x4Bay } from "@/lib/rails2x4";
import { toFraction } from "@/lib/utils";
import { SlopedCeilingPreview, SlopedWallFields } from "@/components/design/SlopedCeiling";
import { CEILING_CLEARANCE_IN, EMPTY_SLOPED_WALL, sectionsLabel } from "@/lib/sloped-ceiling";
import RackDrawing from "./RackDrawing";
import type { BuildResultData, Rack, SlopeFit } from "./types";

/** The sizes quoted most, wide by high */
const COMMON: [number, number][] = [
  [4, 2],
  [2, 4],
  [4, 4],
  [3, 4],
  [5, 4],
];

const field = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400 [color-scheme:dark]";
const picked = "bg-yellow-400 text-slate-950";
const unpicked = "bg-slate-800 text-slate-200 hover:bg-slate-700";

export default function RackBuilder({
  rack,
  onChange,
  result,
  slope,
  pending,
  error,
  pricing,
  indoor,
  editing,
  onAdd,
}: {
  rack: Rack;
  onChange: (r: Partial<Rack>) => void;
  result: BuildResultData | null;
  /** The racks under a sloped ceiling, in place of `result` */
  slope: SlopeFit | null;
  /** The price on screen isn't for this rack yet */
  pending: boolean;
  error: string;
  pricing?: InstallerPricing;
  indoor: IndoorDeliveryConfig | null;
  editing: boolean;
  onAdd: () => void;
}) {
  const [more, setMore] = useState(false);
  const rails = pricing?.use_2x4_rails === true;
  const mini = rack.unitType === "mini";
  const maxHigh = rails ? 6 : mini ? 4 : 20;
  const bySize = rack.mode === "size";
  const picksBrand = !mini && (!rails || rack.orientation === "sideways");
  const ready = !!(result || slope);
  const price = slope ? slope.units.reduce((n, u) => n + (u.price || 0), 0) : (result?.price ?? 0);
  const depth = result ? `, ${toFraction(result.depth)}″ deep` : "";
  const moreNow = mini ? "Mini, 6.5 quart totes" : `${rack.toteType === "GM" ? "Wide totes" : rails ? "Any 27 gallon tote" : "Standard totes"}${rack.orientation === "sideways" ? ", sideways" : ""}${depth}`;

  return (
    <section aria-labelledby="rack-title" className="rounded-2xl bg-slate-900 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="rack-title" className="text-lg font-extrabold text-white">
          Tote rack
        </h2>
        <button type="button" onClick={() => onChange({ mode: bySize ? "wall" : "size", ...(!bySize && result ? { cols: result.cols, rows: result.rows } : {}) })} className="min-h-10 text-sm font-semibold text-yellow-400 hover:text-yellow-300">
          {bySize ? "Fit it to a wall" : "Pick the size myself"}
        </button>
      </div>

      <div className={`mt-2 transition-opacity ${pending && ready ? "opacity-60" : ""}`}>
        {slope ? (
          <>
            <SlopedCeilingPreview wall={slope.wall} sections={slope.sections} />
            <p className="mt-2 text-center text-sm text-slate-300">
              <span className="block font-bold text-white">{sectionsLabel(slope.sections)}</span>
              {slope.sections.length === 1 ? "One rack" : `${slope.sections.length} racks, left to right`}, holds {slope.units.reduce((n, u) => n + (u.slots || 0), 0)}
            </p>
          </>
        ) : result ? (
          <>
            <RackDrawing cols={result.cols} rows={result.rows} width={result.totalW} height={result.totalH} totes={rack.hasTotes} wheels={rack.hasWheels} top={rack.hasTop || mini} toteType={rack.toteType} />
            <p className="mt-2 text-center text-sm text-slate-300">
              {bySize ? "" : `Fits ${result.cols} wide, ${result.rows} high. `}
              {toFraction(result.totalW)}″ wide, {toFraction(result.totalH)}″ high, holds {result.slots}
            </p>
          </>
        ) : (
          <div className="flex h-44 items-center justify-center px-6 text-center text-sm text-slate-400 sm:h-56">{bySize ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Pricing" /> : rack.slope ? "Enter the wall's measurements to see the racks that fit under the slope." : "Enter the wall's size to see the biggest rack that fits."}</div>
        )}
      </div>

      {bySize ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stepper label="Wide" value={rack.cols} max={20} onChange={(cols) => onChange({ cols })} />
            <Stepper label="High" value={rack.rows} max={maxHigh} onChange={(rows) => onChange({ rows })} />
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5" role="group" aria-label="Common sizes, wide by high">
            {COMMON.map(([c, r]) => {
              const on = rack.cols === c && rack.rows === r;
              return (
                <button key={`${c}x${r}`} type="button" aria-pressed={on} aria-label={`${c} wide, ${r} high`} onClick={() => onChange({ cols: c, rows: r })} className={`min-h-10 rounded-lg text-sm font-bold ${on ? picked : unpicked}`}>
                  {c} × {r}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Ceiling">
            {[false, true].map((sloped) => (
              <button key={String(sloped)} type="button" aria-pressed={!!rack.slope === sloped} onClick={() => onChange({ slope: sloped ? (rack.slope ?? { ...EMPTY_SLOPED_WALL, width: rack.wallW }) : null })} className={`min-h-11 rounded-lg text-sm font-bold ${!!rack.slope === sloped ? picked : unpicked}`}>
                {sloped ? "Sloped ceiling" : "Flat ceiling"}
              </button>
            ))}
          </div>
          {rack.slope ? (
            <SlopedWallFields form={rack.slope} onChange={(slope) => onChange({ slope })} large />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {(["wallW", "wallH"] as const).map((k) => (
                <label key={k} className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-300">Wall {k === "wallW" ? "width" : "height"} (inches)</span>
                  <input type="number" inputMode="decimal" min={1} placeholder={k === "wallW" ? "120" : "96"} value={rack[k]} onChange={(e) => onChange({ [k]: e.target.value })} className={field} />
                </label>
              ))}
              <p className="col-span-2 text-sm text-slate-400">Racks stop at least {CEILING_CLEARANCE_IN}″ below the height you enter.</p>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label="What's included">
        <Include label="Totes" on={rack.hasTotes} onClick={() => onChange({ hasTotes: !rack.hasTotes })} />
        <Include label="Wheels" on={rack.hasWheels} onClick={() => onChange({ hasWheels: !rack.hasWheels })} />
        <Include label="Top" on={rack.hasTop || mini} disabled={mini} onClick={() => onChange({ hasTop: !rack.hasTop })} />
      </div>

      <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="mt-2 flex min-h-11 w-full items-center gap-2 text-left text-sm">
        <span className="font-semibold text-slate-200">Tote size and depth</span>
        <span className="min-w-0 flex-1 truncate text-right text-slate-400">{moreNow}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${more ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {more && (
        <div className="space-y-4 border-t border-slate-800 pb-1 pt-4">
          {pricing?.mini_enabled === true && !rails && (
            <Choice
              label="Rack size"
              value={rack.unitType}
              onPick={(unitType) => onChange(unitType === "mini" ? { unitType, orientation: "standard", rows: Math.min(rack.rows, 4) } : { unitType })}
              options={[
                ["standard", "Standard", "27 gallon totes"],
                ["mini", "Mini", "6.5 quart totes"],
              ]}
            />
          )}
          {!mini && (
            <Choice
              label="Which way the totes face"
              value={rack.orientation}
              onPick={(orientation) => onChange({ orientation })}
              options={[
                ["standard", "Straight in", "30″ deep"],
                ["sideways", "Sideways", "20″ deep"],
              ]}
            />
          )}
          {picksBrand && (
            <div>
              <Choice
                label="Tote brand"
                value={rack.toteType}
                onPick={(toteType) => onChange({ toteType })}
                options={[
                  ["HDX", "HDX, Performax", `${rails ? toFraction(rails2x4Bay(true, "HDX")) : "19-3/4"}″ openings. Home Depot, Menards`],
                  ["GM", "GreenMade, Project Source", `${rails ? toFraction(rails2x4Bay(true, "GM")) : "20-3/4"}″ openings. Costco, Lowe's, Walmart`],
                ]}
              />
              {rails && <p className="mt-1.5 text-sm text-amber-300">Sideways bays fit one brand only. The other jams or falls through.</p>}
            </div>
          )}
          {rails && <p className="text-sm text-slate-400">You build with 2x4 rails: {rack.orientation === "sideways" ? "" : "21″ openings that fit any 27 gallon tote, "}up to 6 high.</p>}
        </div>
      )}
      {indoor?.enabled && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-slate-200">
          <input type="checkbox" checked={rack.indoor} onChange={(e) => onChange({ indoor: e.target.checked })} className="h-5 w-5 accent-yellow-400 [color-scheme:dark]" />
          <span className="flex-1">Bring it indoors</span>
          <span className="font-normal text-slate-400">
            +<CurrencySymbol />
            {indoor.fee}
          </span>
        </label>
      )}

      {error && (
        <p className="mt-2 text-sm font-semibold text-red-400" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onAdd}
        disabled={!ready || pending}
        className="mt-3 flex min-h-14 w-full items-center justify-between gap-3 rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 transition hover:bg-yellow-300 active:scale-[0.99] disabled:bg-slate-800 disabled:text-slate-400"
      >
        <span className="flex items-center gap-2">
          <Plus className="h-5 w-5" aria-hidden /> {editing ? "Add to this quote" : "Add to quote"}
        </span>
        <span className="text-xl font-black tabular-nums" aria-live="polite">
          {ready && !pending ? (
            <>
              <CurrencySymbol />
              {(price + (rack.indoor && indoor?.enabled ? indoor.fee : 0)).toLocaleString()}
            </>
          ) : ready || (bySize && !error) ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-label="Pricing" />
          ) : null}
        </span>
      </button>
    </section>
  );
}

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const btn = "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-white hover:bg-slate-800 active:bg-slate-700 disabled:text-slate-600 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between rounded-xl bg-slate-950 p-1">
      <button type="button" aria-label={`Less ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => onChange(value - 1)} className={btn}>
        <Minus className="h-5 w-5" aria-hidden />
      </button>
      <span className="text-center leading-none" aria-live="polite">
        <span className="block text-2xl font-black tabular-nums text-white">{value}</span>
        <span className="mt-1 block text-xs font-semibold text-slate-400">{label.toLowerCase()}</span>
      </span>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={btn}>
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

function Include({ label, on, disabled, onClick }: { label: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold ring-1 ring-inset ${on ? "bg-yellow-400/10 text-white ring-yellow-400" : "text-slate-400 ring-slate-700 hover:text-white"} disabled:opacity-60`}
    >
      <span className={`flex h-4 w-4 items-center justify-center rounded ${on ? "bg-yellow-400" : "ring-1 ring-inset ring-slate-500"}`} aria-hidden>
        {on && (
          <svg viewBox="0 0 12 12" className="h-3 w-3">
            <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      {label}
    </button>
  );
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string, string][]; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-semibold text-slate-300">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([id, name, note]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)} className={`rounded-xl px-3 py-2.5 text-left ring-1 ring-inset ${value === id ? "bg-yellow-400/10 ring-yellow-400" : "ring-slate-700 hover:ring-slate-500"}`}>
            <span className="block text-sm font-bold text-white">{name}</span>
            <span className="mt-0.5 block text-xs text-slate-400">{note}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
