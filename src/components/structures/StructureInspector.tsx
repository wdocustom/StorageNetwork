"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the designer's controls
//
// Size (presets, width, depth, wall height), roof, doors and windows, walls
// and floor, finishes, and the site loads the framing is sized for. Every
// control edits the spec through designer/edits.ts; sliders send one
// gesture per drag, so a drag undoes in one step.
//
// What the engine can't frame yet (trusses) is shown but
// disabled, so the buyer sees it's coming without being able to pick it.
// A coop adds the Flock section (birds, nests, roosts) and pop doors,
// clean-out doors and vents to the openings.
//
// The sections fall into tabs (INSPECTOR_TABS). On a desktop every
// section shows in one scrolling panel; on a phone the designer shows one
// tab at a time in a sheet over the page (StructureDesigner).
// ═══════════════════════════════════════════════════════════════════════════

import { createContext, useContext, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { newGesture, type Designer } from "@/components/structures/useStructureDesigner";
import { formatFeetInches, formatInches } from "@/lib/builder/units";
import CornerPosition from "@/components/structures/CornerPosition";
import { openingName } from "@/lib/structures/opening-name";
import { planOpenings } from "@/lib/structures/render/plan";
import {
  COOP_OPENING_SIZES,
  OPENING_NAMES,
  openingTypesFor,
  setCoop,
  sizeForFlock,
  COOP_SHELL_SIZES,
  sizeLimits,
  addOpening,
  applyPreset,
  edit,
  offsetRange,
  placeNests,
  removeOpening,
  setLoft,
  setRamp,
  setSize,
  SITE_DOOR_SIZES,
  updateOpening,
  addRun,
  removeRun,
  runMaxHeight,
  setRun,
  setWallFinish,
  type DesignerOpeningType,
} from "@/lib/structures/designer/edits";
import { runLengthFor } from "@/lib/structures/framing/run";
import { COOP_PRESETS, PRESETS, SHED_PRESETS, type PresetId } from "@/lib/structures/presets";
import { nestCenter, nestsFor, nestsMovable } from "@/lib/structures/framing/coop";
import { isCoopOpening } from "@/lib/structures/framing/openings";
import { HAUL_VEHICLES, LOAD_GAP, installedEnvelope, loadPlan, palletCheck, travelEnvelope, type HaulVehicle } from "@/lib/structures/haul";
import { COOP_LEGS, COOP_SPACE, HENS_PER_NEST, MESH, NEST_PLACEMENT, ROOST_HEIGHT, RUN_FRAME, RUN_MESH, RUN_SPACE, TRACTOR, TRACTOR_UNDER, meshOf } from "@/lib/structures/rules/coop";
import { DOOR_COLORS, ROOF_COLORS, SIDING_COLORS, SIDING_LABELS, TRIM_COLORS, WINDOW_COLORS, swatchHex, wallColor, wallSiding, type Siding, type Swatch } from "@/lib/structures/render/finishes";
import { GAMBREL_DEFAULT } from "@/lib/structures/framing/roof-gambrel";
import { CRITTER_SKIRT, GRAVEL_PAD } from "@/lib/structures/rules/site";
import { FACINGS, critterSkirt, gravelPad, wallFacings, type Facing } from "@/lib/structures/site";
import { GAMBREL_TRUSS } from "@/lib/structures/rules/framing";
import { MIDCO_DOOR_SIZES, MIDCO_WINDOW_SIZES } from "@/lib/structures/rules/products";
import { PRECUT_WALL_HEIGHT, TALL_PRECUT_WALL_HEIGHT, WALL_IDS, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

const WALL_NAMES: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };

// ── Small controls ───────────────────────────────────────────────────────

/** The open tab's label, when the inspector shows one tab (the phone sheet already says it) */
export const TabLabel = createContext<string | null>(null);

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const said = useContext(TabLabel) === title;
  return (
    <section className="border-b border-slate-800 px-4 py-4 last:border-0">
      <h3 className={`mb-3 flex items-baseline gap-2 text-[15px] font-bold text-white ${said ? "justify-end" : "justify-between"}`}>
        <span className={said ? "sr-only" : undefined}>{title}</span>
        {aside && <small className="text-[13px] font-normal text-slate-400">{aside}</small>}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="my-2 flex items-center gap-3">
      <label htmlFor={htmlFor} className="w-24 flex-none text-sm text-slate-400">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
    </div>
  );
}

/** Framing a builder may want to set, folded under a one-line readback so the tab leads with the main choices */
function More({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  return (
    <details className="group mt-3 rounded-xl border border-slate-800">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-200">{title}</span>
          <span className="block text-[12px] text-slate-400">{summary}</span>
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 flex-none text-slate-400 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="border-t border-slate-800 px-3 pb-1">{children}</div>
    </details>
  );
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          disabled={Boolean(o.disabled)}
          title={o.disabled}
          onClick={() => onChange(o.value)}
          className="min-h-[38px] rounded-md px-3 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:text-slate-600 disabled:hover:bg-transparent aria-pressed:bg-yellow-400 aria-pressed:text-slate-950"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const selectClass = "min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-800/60 px-2 text-[15px]";

/**
 * A number typed in, used when it's finished: on Enter, on leaving the box,
 * or from the box's own up/down arrows. Not on every key, so "12" isn't
 * pulled to the minimum at the "1". Escape puts back the value in use.
 */
export function NumberBox({ value, onCommit, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & { value: number | string; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string | null) => {
    setDraft(null);
    if (text === null || text.trim() === "") return;
    const v = Number(text);
    if (Number.isFinite(v)) onCommit(v);
  };
  return (
    <input
      inputMode="decimal"
      {...rest}
      type="number"
      value={draft ?? value}
      onChange={(e) => {
        // The box's arrows (no typing): use it at once
        if (!(e.nativeEvent as InputEvent).inputType) commit(e.target.value);
        else setDraft(e.target.value);
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(draft);
        else if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** A slider plus a number field; a drag is one gesture */
function Slider({
  id,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number, gesture?: string) => void;
}) {
  const gesture = useRef<string | null>(null);
  return (
    <>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        className="min-h-[34px] flex-1 accent-yellow-400"
        onPointerDown={() => (gesture.current = newGesture())}
        onKeyDown={() => (gesture.current = null)}
        onChange={(e) => onChange(Number(e.target.value), gesture.current ?? undefined)}
      />
      <NumberBox
        aria-label={`${id} (${unit})`}
        min={min}
        max={max}
        step={step}
        value={Math.round(value * 100) / 100}
        className="w-20 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px]"
        onCommit={(v) => onChange(v)}
      />
    </>
  );
}

/** Colour swatches; with `same`, a first choice that follows another colour (value undefined) */
function Swatches({
  label,
  list,
  value,
  onChange,
  same,
}: {
  label: string;
  list: Swatch[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  same?: { label: string; hex: string };
}) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-[13px] text-slate-400">{label}</div>
      <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
        {same && (
          <button
            type="button"
            aria-pressed={value === undefined}
            onClick={() => onChange(undefined)}
            className="flex h-9 items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 pl-1 pr-3 text-[13px] font-medium text-slate-200 aria-pressed:outline aria-pressed:outline-[3px] aria-pressed:outline-offset-2 aria-pressed:outline-yellow-400"
          >
            <span aria-hidden className="h-7 w-7 rounded-full border-2 border-white/10" style={{ background: same.hex }} />
            {same.label}
          </button>
        )}
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === value}
            aria-label={s.label}
            title={s.label}
            onClick={() => onChange(s.id)}
            style={{ background: s.hex }}
            className="h-9 w-9 rounded-full border-2 border-white/10 aria-pressed:outline aria-pressed:outline-[3px] aria-pressed:outline-offset-2 aria-pressed:outline-yellow-400"
          />
        ))}
      </div>
    </div>
  );
}

// ── Openings ─────────────────────────────────────────────────────────────

const sizeKey = (w: number, h: number) => `${w}x${h}`;
const sizeLabel = (w: number, h: number) => `${formatInches(w)} × ${formatInches(h)}`;

function sizeOptions(o: Opening): { key: string; w: number; h: number }[] {
  if (o.type === "pop-door" || o.type === "cleanout" || o.type === "vent") {
    const c = COOP_OPENING_SIZES[o.type];
    return c.widths.flatMap((w) => c.heights.map((h) => ({ key: sizeKey(w, h), w, h })));
  }
  if (o.type === "window") return MIDCO_WINDOW_SIZES.map(([w, h]) => ({ key: sizeKey(w, h), w, h }));
  if (o.type === "door-barn-sitebuilt") return SITE_DOOR_SIZES.widths.flatMap((w) => SITE_DOOR_SIZES.heights.map((h) => ({ key: sizeKey(w, h), w, h })));
  const widths = o.type === "door-double" ? MIDCO_DOOR_SIZES.widths.french : MIDCO_DOOR_SIZES.widths.single;
  return widths.flatMap((w) => MIDCO_DOOR_SIZES.heights.map((h) => ({ key: sizeKey(w, h), w, h })));
}

/** "Remove the pop door on the left wall?" with Remove and Keep: a remove asks first, in place */
export function ConfirmRemove({ name, onRemove, onKeep }: { name: string; onRemove: () => void; onKeep: () => void }) {
  return (
    <div role="alertdialog" aria-label={`Remove ${name}?`} className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-[13px] text-red-100">
      <span className="mr-auto">Remove {name}?</span>
      <button type="button" autoFocus onClick={onRemove} className="min-h-9 rounded-lg bg-red-500 px-3 font-semibold text-white hover:bg-red-400">
        Remove
      </button>
      <button type="button" onClick={onKeep} className="min-h-9 rounded-lg border border-slate-700 px-3 font-semibold text-slate-100 hover:bg-slate-800">
        Keep
      </button>
    </div>
  );
}

export function OpeningCard({ d, o }: { d: Designer; o: Opening }) {
  const gesture = useRef<string | null>(null);
  const [asking, setAsking] = useState(false);
  const name = openingName(d.spec.openings, o.id);
  const [min, max] = offsetRange(d.spec, o);
  const sizes = sizeOptions(o);
  const current = sizeKey(o.width, o.height);
  const custom = !sizes.some((s) => s.key === current);
  const coopOpening = isCoopOpening(o.type);
  const door = o.type !== "window" && !coopOpening;
  const siteBuilt = o.type === "door-barn-sitebuilt";
  const errors = d.validation.errors.filter((e) => e.ref === o.id);
  const wallLen = o.wall === "front" || o.wall === "back" ? d.spec.width : d.spec.depth;
  const at = planOpenings(d.spec, d.framing).find((p) => p.id === o.id);
  return (
    <div className="mb-2 rounded-xl border border-slate-800 p-3">
      <div className="flex items-center gap-2">
        <select
          aria-label="Opening type"
          className={selectClass}
          value={o.type}
          onChange={(e) => d.change((s) => updateOpening(s, o.id, { type: e.target.value as DesignerOpeningType }))}
        >
          {openingTypesFor(d.spec).map((t) => (
            <option key={t} value={t}>
              {OPENING_NAMES[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Remove ${name}`}
          aria-expanded={asking}
          onClick={() => setAsking((a) => !a)}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {asking && <ConfirmRemove name={name} onRemove={() => d.change((s) => removeOpening(s, o.id))} onKeep={() => setAsking(false)} />}
      <div className="mt-2 flex gap-2">
        <select
          aria-label={siteBuilt || coopOpening ? "Opening size" : door ? "Door size (MIDCO)" : "Window size (MIDCO)"}
          className={selectClass}
          value={current}
          onChange={(e) => {
            const s = sizes.find((x) => x.key === e.target.value);
            if (s) d.change((spec) => updateOpening(spec, o.id, { width: s.w, height: s.h }));
          }}
        >
          {custom && <option value={current}>{sizeLabel(o.width, o.height)}{coopOpening ? "" : " (not stock)"}</option>}
          {sizes.map((s) => (
            <option key={s.key} value={s.key}>
              {sizeLabel(s.w, s.h)}
            </option>
          ))}
        </select>
        <select
          aria-label="Wall"
          className={`${selectClass} max-w-[7.5rem]`}
          value={o.wall}
          onChange={(e) => d.change((s) => updateOpening(s, o.id, { wall: e.target.value as WallId }))}
        >
          {WALL_IDS.map((w) => (
            <option key={w} value={w}>
              {WALL_NAMES[w]} wall
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="range"
          aria-label="Position along the wall"
          min={min}
          max={max}
          step={0.5}
          value={o.offset}
          disabled={min === max}
          className="min-h-[34px] flex-1 accent-yellow-400"
          onPointerDown={() => (gesture.current = newGesture())}
          onKeyDown={() => (gesture.current = null)}
          onChange={(e) => d.change((s) => updateOpening(s, o.id, { offset: Number(e.target.value) }), gesture.current ?? undefined)}
        />
      </div>
      {at && min !== max && (
        <div className="mb-2">
          <CornerPosition length={wallLen} at={at} range={[min, max]} onOffset={(v) => d.change((s) => updateOpening(s, o.id, { offset: v }))} />
        </div>
      )}
      <div className="mt-1 flex items-center gap-2 text-sm">
        {siteBuilt ? (
          <span className="text-slate-400">Opening size; you build the doors to fit (Z-brace on the back)</span>
        ) : door ? (
          <Segmented
            label="Swing"
            value={o.swing}
            options={[
              { value: "out", label: "Outswing" },
              { value: "in", label: "Inswing" },
            ]}
            onChange={(v) => d.change((s) => updateOpening(s, o.id, { swing: v }))}
          />
        ) : (
          <label className="flex items-center gap-2 text-slate-400">
            Sill
            <NumberBox
              min={0}
              max={120}
              step={0.5}
              value={o.sill}
              aria-label="Sill height above the floor (inches)"
              className="w-20 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px] text-white"
              onCommit={(v) => d.change((s) => updateOpening(s, o.id, { sill: v }))}
            />
            in above the floor
          </label>
        )}
      </div>
      {errors.map((e, i) => (
        <p key={i} className="mt-2 text-[13px] text-red-300">
          {e.message}
        </p>
      ))}
    </div>
  );
}

function AddOpening({ d }: { d: Designer }) {
  const type = useRef<HTMLSelectElement>(null);
  const wall = useRef<HTMLSelectElement>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,.8fr)_auto] gap-2">
      <select key={d.spec.kind} ref={type} aria-label="New opening type" className={selectClass} defaultValue={d.spec.kind === "coop" ? "vent" : "window"}>
        {openingTypesFor(d.spec).map((t) => (
          <option key={t} value={t}>
            {OPENING_NAMES[t]}
          </option>
        ))}
      </select>
      <select ref={wall} aria-label="New opening wall" className={selectClass} defaultValue="right">
        {WALL_IDS.map((w) => (
          <option key={w} value={w}>
            {WALL_NAMES[w]}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => d.change((s) => addOpening(s, type.current!.value as DesignerOpeningType, wall.current!.value as WallId).spec)}
        className="flex min-h-[40px] items-center gap-1 rounded-lg bg-yellow-400 px-3 text-sm font-semibold text-slate-950 hover:bg-yellow-300"
      >
        <Plus className="h-4 w-4" /> Add
      </button>
    </div>
  );
}

// ── Haul (coops) ─────────────────────────────────────────────────────────

/** A deck drawn from above: the coops in their grid, the front of the trailer at the left */
function DeckDiagram({ vehicle, across, along, footprint }: { vehicle: HaulVehicle; across: number; along: number; footprint: [number, number] }) {
  const gapA = across > 1 ? (vehicle.deckWidth - across * footprint[0]) / (across - 1) : 0;
  const gapL = along > 1 ? Math.min(4, (vehicle.deckLength - along * footprint[1]) / (along - 1)) : 0;
  const boxes = [];
  for (let i = 0; i < along; i++)
    for (let j = 0; j < across; j++)
      boxes.push(<rect key={`${i}-${j}`} x={i * (footprint[1] + gapL)} y={j * (footprint[0] + gapA)} width={footprint[1]} height={footprint[0]} rx={2} className="fill-amber-200 stroke-amber-700" strokeWidth={1.5} />);
  return (
    <svg viewBox={`-6 -6 ${vehicle.deckLength + 12} ${vehicle.deckWidth + 12}`} className="mt-2 w-full" role="img" aria-label={`${across * along} coops on the deck, ${along} along and ${across} across`}>
      <rect x={0} y={0} width={vehicle.deckLength} height={vehicle.deckWidth} className="fill-stone-100 stroke-slate-500" strokeWidth={1.5} strokeDasharray="6 4" />
      {boxes}
    </svg>
  );
}

function HaulSection({ d }: { d: Designer }) {
  const [vehicleId, setVehicleId] = useState(HAUL_VEHICLES[0].id);
  const [deck, setDeck] = useState<Partial<HaulVehicle>>({});
  const base = HAUL_VEHICLES.find((v) => v.id === vehicleId) ?? HAUL_VEHICLES[0];
  const vehicle = { ...base, ...deck };
  const env = useMemo(() => travelEnvelope(d.framing, d.slabs), [d.framing, d.slabs]);
  const installed = useMemo(() => installedEnvelope(d.framing, d.slabs), [d.framing, d.slabs]);
  const plan = loadPlan(env, vehicle);
  const pallet = palletCheck(d.spec, d.framing);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const field = (key: "deckLength" | "deckWidth" | "deckHeight", label: string) => (
    <label className="flex flex-col text-xs text-slate-400">
      {label}
      <NumberBox
        min={1}
        step={0.5}
        value={vehicle[key]}
        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px] text-white"
        onCommit={(v) => v > 0 && setDeck((p) => ({ ...p, [key]: v }))}
      />
    </label>
  );
  return (
    <Section title="Haul" aside={plan.count ? `${plan.count} on the deck` : "Won't fit"}>
      <Row label="Vehicle" htmlFor="haul-vehicle">
        <select
          id="haul-vehicle"
          className={selectClass}
          value={vehicleId}
          onChange={(e) => {
            setVehicleId(e.target.value);
            setDeck({});
          }}
        >
          {HAUL_VEHICLES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </Row>
      <div className="grid grid-cols-3 gap-2">
        {field("deckLength", "Deck length (in)")}
        {field("deckWidth", "Clear width (in)")}
        {field("deckHeight", "Deck height (in)")}
      </div>
      <p className="mt-1 text-[12px] text-slate-500">{base.source} Measure your own trailer and put its numbers in.</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-slate-400">Shell</dt>
        <dd className="text-slate-100">
          {formatFeetInches(d.spec.width)} × {formatFeetInches(d.spec.depth)}, outside of framing
        </dd>
        <dt className="text-slate-400">Installed</dt>
        <dd className="text-slate-100">
          {formatFeetInches(Math.round(installed.x * 10) / 10)} × {formatFeetInches(Math.round(installed.z * 10) / 10)} footprint, {formatFeetInches(Math.round(installed.height * 10) / 10)} tall, with the overhangs, nests and ramp
        </dd>
        <dt className="text-slate-400">Shipping</dt>
        <dd className="text-slate-100">
          {formatFeetInches(Math.round(env.x * 10) / 10)} × {formatFeetInches(Math.round(env.z * 10) / 10)} × {formatFeetInches(Math.round(env.height * 10) / 10)} tall, ramp{d.spec.foundation.type === "legs" ? " and legs" : ""} off
        </dd>
        <dt className="text-slate-400">Weight</dt>
        <dd className="text-slate-100">Not estimated yet: needs sourced material weights</dd>
      </dl>
      <p className="mt-3 text-[13px] text-slate-300">
        {plan.count > 0 && <span className="font-semibold">Geometry: </span>}
        {plan.count > 0
          ? `${plan.count} fit: ${plan.along} along the deck, ${plan.across} across, each turned with its ${plan.acrossIs === "z" ? "length" : "width"} across the trailer, ${LOAD_GAP_TEXT} apart.`
          : plan.tooTall
            ? `On the deck it stands ${r1(plan.roadHeight)}" off the road, over the ${r1(vehicle.maxHeight)}" limit.`
            : "It is too big for this deck."}{" "}
        {plan.count > 0 && `${formatInches(Math.round(plan.roadHeight))} off the road loaded.`}
      </p>
      {plan.count > 0 && <DeckDiagram vehicle={vehicle} across={plan.across} along={plan.along} footprint={plan.footprint} />}
      <p className={`mt-2 text-[13px] ${pallet.ok ? "text-slate-400" : "text-amber-300"}`}>
        {pallet.ok
          ? `A pallet jack goes in from the end, between the runners: ${r1(pallet.gap)}" between them, ${r1(pallet.clearance)}" under the floor.`
          : pallet.message}
      </p>
    </Section>
  );
}

const LOAD_GAP_TEXT = `${LOAD_GAP}"`;

// ── Flock (coops) ────────────────────────────────────────────────────────

type CoopSpec = NonNullable<StructureSpec["coop"]>;

// ── Run ─────────────────────────────────────────────────────────────────

export function RunSection({ d, coop }: { d: Designer; coop: CoopSpec }) {
  const { spec } = d;
  const run = coop.run;
  const info = d.framing.run;
  const put = (patch: Partial<NonNullable<CoopSpec["run"]>>, gesture?: string) => d.change((s) => setRun(s, patch), gesture);
  const perBird = RUN_SPACE[coop.birdSize].value;
  const need = coop.birds * perBird;
  const popWalls = new Set(spec.openings.filter((o) => o.type === "pop-door").map((o) => o.wall));
  const ft = (n: number) => formatFeetInches(n);
  if (!run) {
    return (
      <Section title="Run">
        <p className="text-sm text-slate-300">
          A hardware-cloth run beside the coop, on the pop door&apos;s wall: {coop.birds} birds need about {need} sq ft ({perBird} each).
        </p>
        <button type="button" onClick={() => d.change(addRun)} className="mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-4 text-sm font-semibold text-yellow-300 hover:bg-slate-800">
          <Plus className="h-4 w-4" /> Add a run
        </button>
      </Section>
    );
  }
  const max = Math.max(24, Math.min(120, runMaxHeight(spec, run)));
  const issues = [...d.validation.errors, ...d.validation.warnings].filter((i) => i.ref === "run");
  const short = info && info.area < need - 1e-6;
  return (
    <Section title="Run" aside={info ? `${Math.round(info.area)} of ${need} sq ft` : undefined}>
      <div className="mb-3">
        <div className="mb-1 text-[13px] text-slate-400">Beside the coop&apos;s</div>
        <Segmented
          label="Run side"
          value={run.side}
          options={WALL_IDS.map((w) => ({ value: w, label: `${WALL_NAMES[w]}${popWalls.has(w) ? " · pop door" : ""}` }))}
          onChange={(v) => put({ side: v })}
        />
      </div>
      <Row label="Out from coop" htmlFor="run-length">
        <Slider id="run-length" value={run.length} min={24} max={480} step={6} unit="in" onChange={(v, g) => put({ length: v }, g)} />
      </Row>
      <p className="-mt-1 mb-2 text-[13px] text-slate-400">
        {ft(info?.width ?? 0)} along the coop × {ft(run.length)}.{" "}
        {short && (
          <button type="button" onClick={() => put({ length: runLengthFor(spec, run.side) })} className="font-semibold text-yellow-300 underline underline-offset-2">
            Size it for {coop.birds} birds
          </button>
        )}
      </p>
      <Row label="Height" htmlFor="run-height">
        <Slider id="run-height" value={run.height} min={24} max={max} step={1} unit="in" onChange={(v, g) => put({ height: v }, g)} />
      </Row>
      <p className="-mt-1 mb-3 text-[13px] text-slate-400">
        {(run.roof === "solid" || run.roof === "clear") && info ? `At the far side; ${ft(run.height + info.drop)} at the coop. ` : ""}Up to {ft(max)} under the coop&apos;s eaves.
      </p>
      <div className="mb-3">
        <div className="mb-1 text-[13px] text-slate-400">Top</div>
        <Segmented
          label="Run top"
          value={run.roof}
          options={[
            { value: "cloth", label: "Cloth" },
            { value: "solid", label: "Metal roof" },
            { value: "clear", label: "Clear roof" },
            { value: "none", label: "Open" },
          ]}
          onChange={(v) => put({ roof: v })}
        />
      </div>
      {coop.style !== "tractor" && (
      <div className="mb-3">
        <div className="mb-1 text-[13px] text-slate-400">Against digging</div>
        <Segmented
          label="Run apron"
          value={run.apron}
          options={[
            { value: "buried", label: `Buried ${RUN_MESH.value.apron}"` },
            { value: "skirt", label: `Skirt ${RUN_MESH.value.apron}" out` },
          ]}
          onChange={(v) => put({ apron: v })}
        />
      </div>
      )}
      {coop.style === "tractor" && (
        <label className="my-3 flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-yellow-400" checked={run.under === true} onChange={(e) => put({ under: e.target.checked })} />
          <span>
            <b className="block font-semibold">Coop over the run</b>
            <span className="text-slate-300">
              The run goes on under the coop, closed in with cloth from the ground to its floor, so the flock gets that ground too and the tractor is shorter
              {info?.under ? `: ${Math.round(info.area - (info.width * info.length) / 144)} sq ft of it is under the coop` : ""}. Its floor needs to be at least {TRACTOR_UNDER.value.clearance}&Prime; up.
            </span>
          </span>
        </label>
      )}
      <label className="my-3 flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-yellow-400" checked={run.door} onChange={(e) => put({ door: e.target.checked })} />
        <span>
          <b className="block font-semibold">People door</b>
          <span className="text-slate-300">
            {RUN_FRAME.value.door.width}&Prime; wide, in the middle of the far side{info?.door ? `, ${ft(info.door.height)} tall` : ""}
          </span>
        </span>
      </label>
      <p className="text-[13px] text-slate-400">
        {MESH.value[meshOf(coop)].label} on the sides{run.roof === "cloth" ? " and top" : ""} (Flock tab), on treated 4×4 posts{info ? ` (${info.posts})` : ""}
        {info?.tractor
          ? ` standing on the ground. Two treated ${TRACTOR.value.runner.replace("x", "×")} runners, ${ft(info.tractor.runnerLength)} long, carry the coop and run; lift the handles ${TRACTOR.value.handle}″ past the run and it rolls on two ${TRACTOR.value.wheelDiameter}″ wheels at the coop end. No apron: move it to fresh grass, and shut the flock in the coop at night.`
          : ` set ${RUN_FRAME.value.embed}″ into the ground.`}
      </p>
      {issues.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {issues.map((i) => (
            <li key={i.code} className={`rounded-lg px-3 py-2 text-[13px] ${i.level === "error" ? "bg-red-500/10 text-red-200" : "bg-amber-400/10 text-amber-100"}`}>
              {i.message}
            </li>
          ))}
        </ul>
      )}
      {coop.style !== "tractor" && <button type="button" onClick={() => d.change(removeRun)} className="mt-3 text-sm font-semibold text-slate-300 underline underline-offset-2">
        Remove the run
      </button>}
    </Section>
  );
}

/** The nest bank: how many, which wall, where the eggs come out, where along the wall (the side panel's Flock, and a tap on the nests) */
export function NestControls({ d, coop }: { d: Designer; coop: CoopSpec }) {
  const put = (patch: Partial<CoopSpec>, gesture?: string) => d.change((s) => setCoop(s, patch), gesture);
  return (
    <>
        <Row label="Nests" htmlFor="nests">
          <select id="nests" className={`${selectClass} max-w-[5.5rem]`} value={coop.nests.count} onChange={(e) => put({ nests: { ...coop.nests, count: Number(e.target.value) } })}>
            {Array.from({ length: 13 }, (_, i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
          <select aria-label="Nest wall" className={selectClass} value={coop.nests.side} onChange={(e) => put({ nests: { ...coop.nests, side: e.target.value as WallId } })}>
            {WALL_IDS.map((w) => (
              <option key={w} value={w}>
                {WALL_NAMES[w]} wall
              </option>
            ))}
          </select>
        </Row>
        <Row label="Eggs from">
          <Segmented
            label="Egg access"
            value={coop.nests.access}
            options={[
              { value: "exterior-lid", label: "Outside lid" },
              { value: "interior", label: "Inside" },
            ]}
            onChange={(v) => put({ nests: { ...coop.nests, access: v } })}
          />
        </Row>
        {coop.nests.count > 0 && (
          <p className="mb-2 text-[13px] text-slate-400">
            {nestsMovable(d.spec) ? (
              <>
                {coop.nests.offset === undefined ? "Centered on the wall" : `Center ${formatFeetInches(nestCenter(d.spec))} from the wall's left end`}. Drag them in the Plan view to move them
                {coop.nests.offset !== undefined && (
                  <>
                    {" "}
                    or{" "}
                    <button type="button" className="font-semibold text-yellow-300 underline underline-offset-2" onClick={() => d.change((s) => placeNests(s, { offset: null }))}>
                      center them
                    </button>
                  </>
                )}
                .
              </>
            ) : (
              `Centered on the wall. On a coop this size the bank stays put; from ${NEST_PLACEMENT.value.minFootprint / 12} × ${NEST_PLACEMENT.value.minFootprint / 12} ft it can be placed.`
            )}
          </p>
        )}
        {coop.nests.count !== nestsFor(coop.birds) && (
          <p className="mb-2 text-[13px] text-slate-400">
            One nest for every {HENS_PER_NEST.value} hens: {nestsFor(coop.birds)} for {coop.birds}.{" "}
            <button type="button" className="font-semibold text-yellow-300 underline underline-offset-2" onClick={() => put({ nests: { ...coop.nests, count: nestsFor(coop.birds) } })}>
              Use {nestsFor(coop.birds)}
            </button>
          </p>
        )}
    </>
  );
}

/** A shed's ramp: at which wall's door, and how wide (the side panel's Loft & ramp, and a tap on the ramp) */
export function RampControls({ d }: { d: Designer }) {
  const { spec } = d;
  return (
    <>
    <Row label="Ramp" htmlFor="ramp-wall">
      <select
        id="ramp-wall"
        className={selectClass}
        value={spec.ramp?.wall ?? "none"}
        onChange={(e) => d.change((s) => setRamp(s, e.target.value === "none" ? undefined : { wall: e.target.value as WallId, width: spec.ramp?.width ?? 48 }))}
      >
        <option value="none">None</option>
        {WALL_IDS.map((w) => (
          <option key={w} value={w} disabled={!spec.openings.some((o) => o.wall === w && o.type !== "window")}>
            At the {WALL_NAMES[w].toLowerCase()} wall&apos;s door
          </option>
        ))}
      </select>
      {spec.ramp && (
        <select aria-label="Ramp width" className={`${selectClass} max-w-[7rem]`} value={spec.ramp.width} onChange={(e) => d.change((s) => setRamp(s, { ...spec.ramp!, width: Number(e.target.value) }))}>
          {[36, 48, 60, 72, 84].map((v) => (
            <option key={v} value={v}>
              {formatInches(v)} wide
            </option>
          ))}
        </select>
      )}
    </Row>
    {d.framing.ramp && (
      <p className="mb-2 text-xs text-slate-400">
        Runs {formatInches(Math.round(d.framing.ramp.run))} out from the wall at 1″ a foot: {d.framing.ramp.wedges.length} treated wedges under a plywood top, flush with the floor.
      </p>
    )}
    </>
  );
}

function FlockSection({ d, coop }: { d: Designer; coop: CoopSpec }) {
  const info = d.framing.coop;
  const put = (patch: Partial<CoopSpec>, gesture?: string) => d.change((s) => setCoop(s, patch), gesture);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const space = COOP_SPACE[coop.birdSize].value;
  return (
    <Section title="Flock" aside={info ? `${r1(info.area)} sq ft inside` : undefined}>
      <Row label="Birds" htmlFor="birds">
        <NumberBox
          id="birds"
          min={1}
          max={100}
          step={1}
          inputMode="numeric"
          value={coop.birds}
          className="w-20 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px]"
          onCommit={(v) => put({ birds: Math.round(v) })}
        />
        <select aria-label="Bird size" className={selectClass} value={coop.birdSize} onChange={(e) => put({ birdSize: e.target.value as CoopSpec["birdSize"] })}>
          <option value="standard">Standard hens</option>
          <option value="bantam">Bantams</option>
          <option value="large">Large breeds</option>
        </select>
      </Row>
      {info && (
        <p className="mb-2 text-[13px] text-slate-400">
          {space.design} sq ft a bird inside is the recommended room ({r1(info.needArea.design)} sq ft); {space.min} is the least.{" "}
          <button type="button" onClick={() => d.change(sizeForFlock)} className="font-semibold text-yellow-300 underline underline-offset-2">
            Size it for {coop.birds} {coop.birds === 1 ? "bird" : "birds"}
          </button>
        </p>
      )}
      <Row label="Style">
        <Segmented
          label="Coop style"
          value={coop.style}
          options={[
            { value: "portable", label: "Portable" },
            { value: "raised", label: "Raised" },
            { value: "walk-in", label: "Walk-in" },
            { value: "tractor", label: "Tractor" },
          ]}
          onChange={(v) => put({ style: v })}
        />
      </Row>
      {(coop.style === "raised" || coop.style === "tractor") && (
        <Row label="Legs (in)" htmlFor="legs">
          <Slider id="legs" value={coop.legHeight} min={12} max={COOP_LEGS.value.maxHeight} step={1} unit="inches" onChange={(v, g) => put({ legHeight: v }, g)} />
        </Row>
      )}
      <NestControls d={d} coop={coop} />
      <Row label="Roosts" htmlFor="roost-rows">
        <select
          id="roost-rows"
          className={selectClass}
          value={coop.roosts === "auto" ? "auto" : coop.roosts.rows}
          onChange={(e) => put({ roosts: e.target.value === "auto" ? "auto" : { rows: Number(e.target.value) } })}
        >
          <option value="auto">Enough rows for the flock</option>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? "row" : "rows"}
            </option>
          ))}
        </select>
      </Row>
      <label className="my-2 flex items-center gap-2 text-sm text-slate-200">
        <input type="checkbox" className="h-5 w-5 accent-yellow-400" checked={coop.droppingsBoard} onChange={(e) => put({ droppingsBoard: e.target.checked })} />
        Droppings board under the roosts
      </label>
      <div className="my-3">
        <div className="mb-1 text-[13px] text-slate-400">Mesh on the vents{coop.run ? " and run" : ""}</div>
        <Segmented
          label="Mesh"
          value={meshOf(coop)}
          options={[
            { value: "1/2-hardware-cloth", label: '½" cloth' },
            { value: "1/4-hardware-cloth", label: '¼" cloth' },
            { value: "chicken-wire", label: "Chicken wire" },
          ]}
          onChange={(v) => put({ mesh: v === "1/2-hardware-cloth" ? undefined : v })}
        />
        {!MESH.value[meshOf(coop)].keepsPredatorsOut && <p className="mt-1 text-[13px] text-amber-200">Keeps the hens in, not predators out.</p>}
      </div>
      {d.spec.openings.some((o) => o.type === "pop-door") && (
        <div className="my-3">
          <div className="mb-1 text-[13px] text-slate-400">Pop door opens</div>
          <Segmented
            label="Pop door opener"
            value={coop.popDoorOpener ?? "manual"}
            options={[
              { value: "manual", label: "By hand" },
              { value: "cord", label: "Pull cord" },
              { value: "automatic", label: "Automatic" },
            ]}
            onChange={(v) => put({ popDoorOpener: v === "manual" ? undefined : v })}
          />
          <p className="mt-1 text-[13px] text-slate-400">
            {coop.popDoorOpener === "cord"
              ? `A slide door on a cord and pulleys, opened from ${coop.run ? "outside the run" : "where you stand"}.`
              : coop.popDoorOpener === "automatic"
                ? "On a timer or light sensor. Needs batteries, a small solar panel or an outlet nearby."
                : "Slide it up or swing it open at the door."}
          </p>
        </div>
      )}
      {info && (
        <p className="text-[13px] text-slate-400">
          {info.roosts.rows} {info.roosts.rows === 1 ? "row" : "rows"} of 2×4 roost bar on the {info.roosts.wall} wall, {formatInches(Math.round(info.roosts.total))} of bar ({formatInches(info.roosts.needed)} needed),{" "}
          {formatInches(ROOST_HEIGHT.value)} up. Vents: {r1(info.ventArea)} of {r1(info.ventNeeded)} sq ft.
          {info.popRamp && ` Pop-door ramp ${formatInches(Math.round(info.popRamp.length))} long with ${info.popRamp.cleats} cleats.`}
        </p>
      )}
    </Section>
  );
}

// ── Inspector ────────────────────────────────────────────────────────────

export type InspectorTab = "size" | "flock" | "run" | "roof" | "openings" | "walls" | "site";

/** The tabs, in order; Flock only for a coop */
export function inspectorTabs(spec: StructureSpec): { id: InspectorTab; label: string }[] {
  return [
    { id: "size", label: "Size" },
    ...(spec.kind === "coop" ? [{ id: "flock" as const, label: "Flock" }, { id: "run" as const, label: "Run" }] : []),
    { id: "roof", label: "Roof" },
    { id: "openings", label: "Openings" },
    { id: "walls", label: "Walls" },
    { id: "site", label: "Site" },
  ];
}

// ── Lean-to: which wall is high, and by how much ─────────────────────────

/** Seen from the front: the low left wall, the high right wall, the roof between, and the numbers */
function LeanToDiagram({ d }: { d: Designer }) {
  const { spec, framing } = d;
  const low = framing.walls.find((w) => w.id === "left")?.height ?? spec.wallHeight;
  const high = framing.walls.find((w) => w.id === "right")?.height ?? spec.wallHeight;
  const W = spec.width;
  const eave = spec.roof.eaveOverhang;
  const rise = high - low;
  const sides = spec.site.facing ? wallFacings(spec.site.facing) : null;
  const dir = (f: Facing) => FACINGS.find((x) => x.id === f)!.label.toLowerCase();
  // Drawing units: inches, one scale both ways (so the slope reads true), fitted
  // to 210 wide and to the roof's highest point (the high eave) 115 tall
  const highEave = high + eave * Math.tan(Math.atan(spec.roof.pitch / 12));
  const k = Math.min(210 / (W + 2 * eave), 115 / highEave);
  const x0 = 140 - (W * k) / 2;
  const x1 = x0 + W * k;
  const ground = 150;
  const yLow = ground - low * k;
  const yHigh = ground - high * k;
  const slope = (yHigh - yLow) / (x1 - x0);
  const roofY = (x: number) => yLow + (x - x0) * slope;
  const ex0 = x0 - eave * k;
  const ex1 = x1 + eave * k;
  return (
    <figure className="mb-3 rounded-xl border border-slate-800 bg-slate-800/60 p-2">
      <svg viewBox="0 0 300 172" role="img" aria-label={`Lean-to seen from the front: the left wall is ${formatInches(Math.round(low))} tall, the right wall ${formatInches(Math.round(high))}; the roof rises ${formatInches(Math.round(rise * 8) / 8)} over the ${formatFeetInches(W)} width and drains to the left.`} className="w-full">
        <line x1="10" y1={ground} x2="290" y2={ground} stroke="#56657B" strokeWidth="1.5" />
        {/* Walls */}
        <rect x={x0} y={yLow} width="5" height={ground - yLow} fill="#E2C08F" stroke="#8A6F4E" strokeWidth="0.75" />
        <rect x={x1 - 5} y={yHigh} width="5" height={ground - yHigh} fill="#E2C08F" stroke="#8A6F4E" strokeWidth="0.75" />
        {/* Roof, with its overhangs */}
        <line x1={ex0} y1={roofY(ex0)} x2={ex1} y2={roofY(ex1)} stroke="#0E1A2B" strokeWidth="4" strokeLinecap="round" />
        {/* Rain off the low side */}
        <path d={`M${ex0 - 2} ${roofY(ex0) + 6} q -6 10 -2 22`} fill="none" stroke="#3B82F6" strokeWidth="1.5" strokeDasharray="3 3" />
        <text x={ex0 - 4} y={roofY(ex0) + 42} textAnchor="middle" fontSize="10" fill="#3F5068">drains</text>
        {/* Wall heights */}
        <text x={x0 + 9} y={(yLow + ground) / 2} fontSize="11" fill="#3F5068">
          Low {formatInches(Math.round(low))}
        </text>
        <text x={x1 - 9} y={(yHigh + ground) / 2} fontSize="11" fill="#3F5068" textAnchor="end">
          High {formatInches(Math.round(high))}
        </text>
        {/* Rise over the run */}
        <line x1={x1 + 10} y1={yHigh} x2={x1 + 10} y2={yLow} stroke="#C2410C" strokeWidth="1" />
        <line x1={x1 + 6} y1={yLow} x2={x1 + 14} y2={yLow} stroke="#C2410C" strokeWidth="1" />
        <line x1={x1 + 6} y1={yHigh} x2={x1 + 14} y2={yHigh} stroke="#C2410C" strokeWidth="1" />
        <line x1={x0} y1={yLow} x2={x1} y2={yLow} stroke="#C2410C" strokeWidth="0.75" strokeDasharray="3 3" />
        <text x={x1 + 16} y={(yHigh + yLow) / 2 + 4} fontSize="11" fill="#C2410C">
          rise
        </text>
        <text x={(x0 + x1) / 2} y={ground + 16} fontSize="11" fill="#3F5068" textAnchor="middle">
          {formatFeetInches(W)} wide · {spec.roof.pitch}/12
        </text>
      </svg>
      <figcaption className="px-1 text-[13px] text-slate-300">
        The roof rises <b>{formatInches(Math.round(rise * 8) / 8)}</b> from the left wall to the right wall and drains off the left
        {sides ? ` (${dir(sides.left)}) side; the high side faces ${dir(sides.right)}` : " side"}.
        {sides ? "" : " Set Facing in Site to see which way that is."}
      </figcaption>
    </figure>
  );
}

// ── Finish: colours, corner boards, accent walls ─────────────────────────

function FinishSection({ d }: { d: Designer }) {
  const { spec } = d;
  const set = (fn: (draft: StructureSpec) => void) => d.change((s) => edit(s, fn));
  const trim = { label: "Same as trim", hex: swatchHex(TRIM_COLORS, spec.finishes.trimColor) };
  const doors = spec.openings.some((o) => o.type === "door-prehung" || o.type === "door-double");
  const windows = spec.openings.some((o) => o.type === "window");
  return (
    <Section title="Finish">
      <Swatches label="Siding" list={SIDING_COLORS} value={spec.finishes.sidingColor} onChange={(id) => id && set((s) => void (s.finishes.sidingColor = id))} />
      <Swatches label="Roofing" list={ROOF_COLORS} value={spec.finishes.roofColor} onChange={(id) => id && set((s) => void (s.finishes.roofColor = id))} />
      <Swatches label="Trim (fascia, rake and casings)" list={TRIM_COLORS} value={spec.finishes.trimColor} onChange={(id) => id && set((s) => void (s.finishes.trimColor = id))} />
      <Swatches label="Corner boards" list={DOOR_COLORS} same={trim} value={spec.finishes.cornerColor} onChange={(id) => set((s) => void (s.finishes.cornerColor = id))} />
      <Row label="Corner size">
        <Segmented
          label="Corner board size"
          value={spec.finishes.cornerBoard ?? "1x4"}
          options={[
            { value: "1x4", label: "1×4" },
            { value: "1x6", label: "1×6" },
          ]}
          onChange={(v) => set((s) => void (s.finishes.cornerBoard = v === "1x4" ? undefined : v))}
        />
      </Row>
      {doors && <Swatches label="Doors" list={DOOR_COLORS} same={trim} value={spec.finishes.doorColor} onChange={(id) => set((s) => void (s.finishes.doorColor = id))} />}
      {windows && <Swatches label="Window frames" list={WINDOW_COLORS} same={trim} value={spec.finishes.windowColor} onChange={(id) => set((s) => void (s.finishes.windowColor = id))} />}
      {spec.openings.some((o) => o.type === "door-barn-sitebuilt") && <p className="text-[13px] text-slate-400">Site-built doors are skinned in their wall&apos;s siding, so they take its color.</p>}
    </Section>
  );
}

function AccentWallSection({ d }: { d: Designer }) {
  const { spec } = d;
  const [wall, setWall] = useState<WallId>("front");
  const own = spec.finishes.perWall?.[wall];
  const facing = spec.site.facing ? wallFacings(spec.site.facing) : null;
  /** Change one wall's own finish; a wall with nothing of its own is dropped */
  const put = (patch: { siding?: Siding; color?: string }) => d.change((s) => setWallFinish(s, wall, patch));
  const accents = WALL_IDS.filter((w) => spec.finishes.perWall?.[w]);
  return (
    <Section title="Accent walls" aside={accents.length ? `${accents.length} set` : undefined}>
      <p className="mb-2 text-[13px] text-slate-400">Give one wall its own siding or color, such as lap siding on the front of a T1-11 shed.</p>
      <Segmented
        label="Wall"
        value={wall}
        options={WALL_IDS.map((w) => ({ value: w, label: `${WALL_NAMES[w]}${facing ? ` (${facing[w]})` : ""}${spec.finishes.perWall?.[w] ? " •" : ""}` }))}
        onChange={setWall}
      />
      <Row label="Siding" htmlFor="accent-siding">
        <select id="accent-siding" className={selectClass} value={own?.siding ?? ""} onChange={(e) => put({ siding: e.target.value === "" ? undefined : (e.target.value as Siding) })}>
          <option value="">Same as the rest ({SIDING_LABELS[spec.walls.siding]})</option>
          {(Object.keys(SIDING_LABELS) as Siding[])
            .filter((t) => t !== spec.walls.siding)
            .map((t) => (
              <option key={t} value={t}>
                {SIDING_LABELS[t]}
              </option>
            ))}
        </select>
      </Row>
      <Swatches
        label={`${WALL_NAMES[wall]} wall color`}
        list={SIDING_COLORS.filter((c) => c.id !== spec.finishes.sidingColor)}
        same={{ label: "Same as the rest", hex: swatchHex(SIDING_COLORS, spec.finishes.sidingColor) }}
        value={own?.color}
        onChange={(id) => put({ color: id })}
      />
      {own && (
        <p className="text-[13px] text-slate-400">
          {WALL_NAMES[wall]} wall: {SIDING_LABELS[wallSiding(spec, wall)]} in {SIDING_COLORS.find((c) => c.id === wallColor(spec, wall))?.label.toLowerCase()}.
        </p>
      )}
    </Section>
  );
}

// ── Site: foundation and facing ─────────────────────────────────────────

type FoundationChoice = "skids" | "gravel-skids" | "legs";

/** A small section through each foundation: ground, what stands on it, the floor */
function FoundationDrawing({ type }: { type: FoundationChoice }) {
  const ground = 50;
  const legs = type === "legs";
  const floorY = legs ? 26 : 40;
  return (
    <svg viewBox="0 0 96 60" aria-hidden className="h-12 w-20 flex-none">
      {/* Ground */}
      <line x1="2" y1={ground} x2="94" y2={ground} stroke="#56657B" strokeWidth="1.5" />
      {[8, 20, 32, 44, 56, 68, 80].map((x) => (
        <line key={x} x1={x} y1={ground + 1} x2={x - 5} y2={ground + 7} stroke="#C3CEDD" strokeWidth="1" />
      ))}
      {type === "gravel-skids" && (
        <g>
          <rect x="6" y={ground - 5} width="84" height="5" fill="#C9C3BB" />
          <rect x="6" y={ground - 5} width="4" height="5" fill="#8A6F4E" />
          <rect x="86" y={ground - 5} width="4" height="5" fill="#8A6F4E" />
          {[14, 22, 30, 38, 46, 54, 62, 70, 78].map((x) => (
            <circle key={x} cx={x} cy={ground - 2.5} r="1" fill="#8D867E" />
          ))}
        </g>
      )}
      {/* Skids, or legs with knee braces */}
      {legs ? (
        <g fill="#C08A4E" stroke="#8A6F4E" strokeWidth="0.75">
          <rect x="20" y={floorY + 4} width="4" height={ground - floorY - 4} />
          <rect x="72" y={floorY + 4} width="4" height={ground - floorY - 4} />
          <line x1="24" y1={floorY + 12} x2="32" y2={floorY + 4} strokeWidth="2" stroke="#C08A4E" />
          <line x1="72" y1={floorY + 12} x2="64" y2={floorY + 4} strokeWidth="2" stroke="#C08A4E" />
        </g>
      ) : (
        <g fill="#C08A4E" stroke="#8A6F4E" strokeWidth="0.75">
          <rect x="20" y={floorY + 4} width="6" height={(type === "gravel-skids" ? ground - 5 : ground) - floorY - 4} />
          <rect x="70" y={floorY + 4} width="6" height={(type === "gravel-skids" ? ground - 5 : ground) - floorY - 4} />
        </g>
      )}
      {/* Floor frame and the building above it */}
      <rect x="16" y={floorY} width="64" height="4" fill="#E2C08F" stroke="#8A6F4E" strokeWidth="0.75" />
      <path d={`M18 ${floorY} V${floorY - 16} L48 ${floorY - 24} L78 ${floorY - 16} V${floorY}`} fill="none" stroke="#3F5068" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function FoundationSection({ d }: { d: Designer }) {
  const { spec } = d;
  const set = (fn: (draft: StructureSpec) => void) => d.change((s) => edit(s, fn));
  const raised = spec.kind === "coop" && (spec.coop?.style === "raised" || spec.coop?.style === "tractor");
  const type = spec.foundation.type;
  const onSkids = type === "skids" || type === "gravel-skids";
  const { past, depth } = GRAVEL_PAD.value;
  const options: { id: FoundationChoice; label: string; note: string }[] = raised
    ? [
        {
          id: "legs",
          label: "Legs",
          note: `Treated 4×4 legs, ${formatInches(spec.coop?.legHeight ?? 0)} tall, with knee braces${spec.coop?.style === "tractor" ? `, bolted to the tractor's runners` : ""}`,
        },
      ]
    : [
        { id: "skids", label: "Skids on the ground", note: "Treated skids on firm, level ground" },
        { id: "gravel-skids", label: "Skids on a gravel pad", note: `${depth}″ of crushed stone, ${past}″ past the building all round` },
      ];
  const pad = gravelPad({ ...spec, foundation: { ...spec.foundation, existing: false } });
  const skirt = critterSkirt({ ...spec, foundation: { ...spec.foundation, critterSkirt: true } });
  return (
    <Section title="Foundation">
      <div role="radiogroup" aria-label="Foundation" className="grid gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={type === o.id}
            onClick={() => set((s) => void (s.foundation.type = o.id))}
            className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-2 text-left hover:border-slate-500 aria-checked:border-yellow-400 aria-checked:bg-yellow-400/10 aria-checked:ring-1 aria-checked:ring-yellow-400"
          >
            <FoundationDrawing type={o.id} />
            <span className="min-w-0">
              <b className="block text-[15px] font-semibold text-white">{o.label}</b>
              <span className="block text-[13px] text-slate-400">{o.note}</span>
            </span>
          </button>
        ))}
      </div>
      {raised && <p className="mt-2 text-[13px] text-slate-400">A raised coop stands on legs. To set it on skids, pick another style under Flock.</p>}
      {onSkids && (
        <Row label="Skids" htmlFor="skids">
          <select
            id="skids"
            className={selectClass}
            value={String(spec.foundation.skidCount)}
            onChange={(e) => set((s) => void (s.foundation.skidCount = e.target.value === "auto" ? "auto" : Number(e.target.value)))}
          >
            <option value="auto">As many as the joists need ({d.framing.floor.skidCount})</option>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Skid size"
            className={`${selectClass} max-w-[6.5rem]`}
            value={spec.foundation.skid}
            onChange={(e) => set((s) => void (s.foundation.skid = e.target.value as "4x4" | "4x6"))}
          >
            <option value="4x4">4×4</option>
            <option value="4x6">4×6</option>
          </select>
        </Row>
      )}
      {type === "gravel-skids" && (
        <label className="my-2 flex min-h-12 items-start gap-3 text-sm text-slate-200">
          <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-yellow-400" checked={Boolean(spec.foundation.existing)} onChange={(e) => set((s) => void (s.foundation.existing = e.target.checked || undefined))} />
          <span>
            <b className="block font-semibold text-white">The pad is already built</b>
            Takes the gravel pad off the materials list{pad ? ` (${Math.ceil(pad.cubicYards * 10) / 10} cu yd of stone, ${formatFeetInches(pad.x)} × ${formatFeetInches(pad.z)})` : ""}.
          </span>
        </label>
      )}
      {onSkids && (
        <label className="my-2 flex min-h-12 items-start gap-3 text-sm text-slate-200">
          <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-yellow-400" checked={Boolean(spec.foundation.critterSkirt)} onChange={(e) => set((s) => void (s.foundation.critterSkirt = e.target.checked || undefined))} />
          <span>
            <b className="block font-semibold text-white">Critter skirt</b>
            ½″ hardware cloth from the floor frame down to the ground and {formatInches(CRITTER_SKIRT.value.apron)} out, so animals can&apos;t dig or nest underneath
            {skirt ? ` (${Math.ceil(skirt.sqFt)} sq ft)` : ""}.
          </span>
        </label>
      )}
    </Section>
  );
}

function FacingSection({ d }: { d: Designer }) {
  const { spec } = d;
  const set = (fn: (draft: StructureSpec) => void) => d.change((s) => edit(s, fn));
  const facing = spec.site.facing;
  const walls = facing ? wallFacings(facing) : null;
  const name = (f: Facing) => FACINGS.find((x) => x.id === f)!.label.toLowerCase();
  // 3 × 3, as on a map: north at the top
  const grid: (Facing | null)[] = ["NW", "N", "NE", "W", null, "E", "SW", "S", "SE"];
  return (
    <Section title="Facing">
      <div className="flex items-center gap-4">
        <div role="radiogroup" aria-label="The front faces" className="grid flex-none grid-cols-3 gap-1">
          {grid.map((f, i) =>
            f ? (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={facing === f}
                aria-label={FACINGS.find((x) => x.id === f)!.label}
                onClick={() => set((s) => void (s.site.facing = s.site.facing === f ? undefined : f))}
                className="grid h-12 w-12 place-items-center rounded-lg border border-slate-800 bg-slate-900 text-sm font-bold text-slate-200 hover:bg-slate-800 aria-checked:border-yellow-400 aria-checked:bg-yellow-400 aria-checked:text-slate-950"
              >
                {f}
              </button>
            ) : (
              <span key={i} aria-hidden className="grid h-12 w-12 place-items-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Front
              </span>
            ),
          )}
        </div>
        <p className="text-[13px] text-slate-400">
          {walls ? (
            <>
              The front faces <b className="text-slate-100">{name(walls.front)}</b>, the back {name(walls.back)}, the left side {name(walls.left)} and the right side {name(walls.right)}. The compass on the ground follows it.
            </>
          ) : (
            "Pick the way the front (door side) will face. The 3D view shows a compass so you can place windows and doors for sun and wind."
          )}
        </p>
      </div>
    </Section>
  );
}

/** Every section, or only one tab's when `tab` is given */
export default function StructureInspector({ d, tab }: { d: Designer; tab?: InspectorTab }) {
  const { spec } = d;
  const show = (t: InspectorTab) => !tab || tab === t;
  const gambrel = spec.roof.gambrel ?? GAMBREL_DEFAULT;
  const loftOk = spec.roof.style === "gable" || spec.roof.style === "saltbox";
  const set = (fn: (draft: StructureSpec) => void) => d.change((s) => edit(s, fn));
  const ft = (inches: number) => inches / 12;
  const heightChoice =
    Math.abs(spec.wallHeight - PRECUT_WALL_HEIGHT) < 1e-6 ? "precut" : Math.abs(spec.wallHeight - TALL_PRECUT_WALL_HEIGHT) < 1e-6 ? "tall" : "custom";
  const presetActive = (id: PresetId) => PRESETS[id].kind === spec.kind && PRESETS[id].width === spec.width && PRESETS[id].depth === spec.depth;
  const presets: readonly PresetId[] = spec.kind === "coop" ? COOP_PRESETS : SHED_PRESETS;
  const numberOrUndefined = (text: string) => (text.trim() === "" || !Number.isFinite(Number(text)) ? undefined : Number(text));

  return (
    <TabLabel.Provider value={tab ? (inspectorTabs(spec).find((t) => t.id === tab)?.label ?? null) : null}>
    <div>
      {!tab && <span id="inspect-size" className="block scroll-mt-4" />}
      {show("size") && (
      <Section title="Size" aside={`${Math.round((spec.width * spec.depth) / 144)} sq ft`}>
        <p className="mb-2 text-sm text-slate-300">
          Starting over?{" "}
          <button type="button" onClick={() => d.openStarter(spec.kind)} className="font-semibold text-yellow-300 underline underline-offset-2">
            New {spec.kind === "coop" ? "coop or shed" : "shed or coop"}
          </button>
        </p>
        <div className="mb-2 flex flex-wrap gap-2">
          {presets.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={presetActive(id)}
              onClick={() => d.change((s) => applyPreset(s, id))}
              className="min-h-[44px] rounded-full border border-slate-800 bg-slate-800/60 px-3 py-1 text-left text-sm leading-tight aria-pressed:border-yellow-400 aria-pressed:shadow-[inset_0_0_0_1px_#1d4ed8]"
            >
              {ft(PRESETS[id].width)}×{ft(PRESETS[id].depth)}
              <small className="block text-[12px] text-slate-400">{PRESETS[id].name.replace(/^\S+\s/, "")}</small>
            </button>
          ))}
        </div>
        {spec.kind === "coop" && (
          <Row label="Shell" htmlFor="shell-size">
            <select
              id="shell-size"
              className={selectClass}
              value={COOP_SHELL_SIZES.some(([w, l]) => w * 12 === spec.width && l * 12 === spec.depth) ? `${spec.width / 12}x${spec.depth / 12}` : "custom"}
              onChange={(e) => {
                if (e.target.value === "custom") return;
                const [w, l] = e.target.value.split("x").map(Number);
                d.change((s) => setSize(s, { width: w * 12, depth: l * 12 }));
              }}
            >
              {COOP_SHELL_SIZES.map(([w, l]) => (
                <option key={`${w}x${l}`} value={`${w}x${l}`}>
                  {w} × {l} ft
                </option>
              ))}
              <option value="custom">Custom size</option>
            </select>
          </Row>
        )}
        <Row label="Width (ft)" htmlFor="width">
          <Slider
            id="width"
            value={ft(spec.width)}
            min={ft(sizeLimits(spec).width.min)}
            max={ft(sizeLimits(spec).width.max)}
            step={1}
            unit="feet"
            onChange={(v, g) => d.change((s) => setSize(s, { width: v * 12 }), g)}
          />
        </Row>
        <Row label="Depth (ft)" htmlFor="depth">
          <Slider
            id="depth"
            value={ft(spec.depth)}
            min={ft(sizeLimits(spec).depth.min)}
            max={ft(sizeLimits(spec).depth.max)}
            step={1}
            unit="feet"
            onChange={(v, g) => d.change((s) => setSize(s, { depth: v * 12 }), g)}
          />
        </Row>
        <Row label="Walls" htmlFor="wall-height">
          <select
            id="wall-height"
            className={selectClass}
            value={heightChoice}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "precut") d.change((s) => setSize(s, { wallHeight: PRECUT_WALL_HEIGHT }));
              else if (v === "tall") d.change((s) => setSize(s, { wallHeight: TALL_PRECUT_WALL_HEIGHT }));
              // Precut heights are fractional: a whole number of inches reads as custom
              else d.change((s) => setSize(s, { wallHeight: Math.round(s.wallHeight) }));
            }}
          >
            <option value="precut">{formatInches(PRECUT_WALL_HEIGHT)} (92⅝″ precut studs)</option>
            <option value="tall">{formatInches(TALL_PRECUT_WALL_HEIGHT)} (104⅝″ precut studs)</option>
            <option value="custom">Custom height</option>
          </select>
        </Row>
        {heightChoice === "custom" && (
          <Row label="Height (in)" htmlFor="wall-height-custom">
            <NumberBox
              id="wall-height-custom"
              min={48}
              max={144}
              step={0.125}
              value={spec.wallHeight}
              className="w-24 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px]"
              onCommit={(v) => d.change((s) => setSize(s, { wallHeight: v }))}
            />
            <span className="text-xs text-slate-400">subfloor to top of plates</span>
          </Row>
        )}
      </Section>
      )}

      {!tab && <span id="inspect-flock" className="block scroll-mt-4" />}
      {show("flock") && spec.kind === "coop" && spec.coop && <FlockSection d={d} coop={spec.coop} />}
      {!tab && <span id="inspect-run" className="block scroll-mt-4" />}
      {show("run") && spec.kind === "coop" && spec.coop && <RunSection d={d} coop={spec.coop} />}
      {!tab && <span id="inspect-site" className="block scroll-mt-4" />}
      {show("site") && <FoundationSection d={d} />}
      {show("site") && <FacingSection d={d} />}
      {show("site") && spec.kind === "coop" && spec.coop && <HaulSection d={d} />}

      {!tab && <span id="inspect-roof" className="block scroll-mt-4" />}
      {show("roof") && (
      <Section title="Roof">
        <Segmented
          label="Roof style"
          value={spec.roof.style}
          options={[
            { value: "gable", label: "Gable" },
            { value: "lean-to", label: "Lean-to" },
            { value: "gambrel", label: "Gambrel" },
            { value: "saltbox", label: "Saltbox" },
          ]}
          onChange={(v) =>
            set((s) => {
              s.roof.style = v;
              // A lean-to's high wall rises with the pitch: start low so it stays within the stud height limit
              if (v === "lean-to") s.roof.pitch = 2;
              // A ridge board needs at least 3/12 (RIDGE_BOARD_MIN_PITCH): back to the usual 6/12 coming from a low lean-to
              if ((v === "gable" || v === "saltbox") && s.roof.pitch < 3) s.roof.pitch = 6;
              if (v === "saltbox" && !s.roof.saltbox) s.roof.saltbox = { steepPitch: Math.min(18, Math.max(s.roof.pitch + 4, 10)) };
              if (v === "gambrel") {
                s.roof.gambrel ??= { ...GAMBREL_DEFAULT };
                s.roof.pitch = s.roof.gambrel.upperPitch;
                // Gambrel trusses end flush with the walls
                s.roof.eaveOverhang = 0;
              }
            })
          }
        />
        {spec.roof.style === "gambrel" ? (
          <>
            <Row label="Upper slope">
              <select
                aria-label="Upper slope"
                className={selectClass}
                value={gambrel.upperPitch}
                onChange={(e) => set((s) => void ((s.roof.gambrel = { ...gambrel, upperPitch: Number(e.target.value) }), (s.roof.pitch = Number(e.target.value))))}
              >
                {[3, 4, 5, 6, 7, 8].map((p) => (
                  <option key={p} value={p}>
                    {p}/12
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Lower slope">
              <select aria-label="Lower slope" className={selectClass} value={gambrel.lowerPitch} onChange={(e) => set((s) => void (s.roof.gambrel = { ...gambrel, lowerPitch: Number(e.target.value) }))}>
                {[18, 21, 24, 29, 36].map((p) => (
                  <option key={p} value={p}>
                    {p}/12
                  </option>
                ))}
              </select>
            </Row>
            <Row label="Knee">
              <select aria-label="Knee position" className={selectClass} value={gambrel.kneeRatio} onChange={(e) => set((s) => void (s.roof.gambrel = { ...gambrel, kneeRatio: Number(e.target.value) }))}>
                {[0.2, 0.25, 0.29, 0.33, 0.4].map((r) => (
                  <option key={r} value={r}>
                    {formatInches(Math.round(r * (spec.width / 2)))} in from each wall
                  </option>
                ))}
              </select>
            </Row>
          </>
        ) : (
          <Row label={spec.roof.style === "saltbox" ? "Long side" : "Pitch"}>
            <select aria-label="Roof pitch" className={selectClass} value={spec.roof.pitch} onChange={(e) => set((s) => void (s.roof.pitch = Number(e.target.value)))}>
              {(spec.roof.style === "lean-to" ? [2, 3, 4, 5, 6] : [3, 4, 5, 6, 7, 8, 9, 10, 12]).map((p) => (
                <option key={p} value={p}>
                  {p}/12
                </option>
              ))}
            </select>
          </Row>
        )}
        {spec.roof.style === "saltbox" && (
          <Row label="Short side">
            <select
              aria-label="Short side pitch"
              className={selectClass}
              value={spec.roof.saltbox?.steepPitch ?? 12}
              onChange={(e) => set((s) => void (s.roof.saltbox = { steepPitch: Number(e.target.value) }))}
            >
              {[6, 7, 8, 9, 10, 12, 14, 16, 18].map((p) => (
                <option key={p} value={p} disabled={p <= spec.roof.pitch}>
                  {p}/12
                </option>
              ))}
            </select>
          </Row>
        )}
        {spec.roof.style === "lean-to" && <LeanToDiagram d={d} />}
        <Row label="Roofing" htmlFor="covering">
          <select id="covering" className={selectClass} value={spec.roof.covering} onChange={(e) => set((s) => void (s.roof.covering = e.target.value as StructureSpec["roof"]["covering"]))}>
            <option value="asphalt">Asphalt shingles</option>
            <option value="metal">Metal panels</option>
            <option value="none">Sheathing only</option>
          </select>
        </Row>
        <More
          title="Overhangs and rafters"
          summary={`${spec.roof.style === "gambrel" ? "" : `${spec.roof.eaveOverhang ? formatInches(spec.roof.eaveOverhang) : "No"} eaves, `}${spec.roof.rakeOverhang ? formatInches(spec.roof.rakeOverhang) : "no"} rakes, ${spec.roof.style === "gambrel" ? "trusses" : (d.framing.roof?.rafter ?? spec.roof.rafter).replace("x", "×") + " rafters"} at ${spec.roof.spacing}″`}
        >
        {spec.roof.style !== "gambrel" && (
          <Row label="Eave overhang" htmlFor="eave">
            <select id="eave" className={selectClass} value={spec.roof.eaveOverhang} onChange={(e) => set((s) => void (s.roof.eaveOverhang = Number(e.target.value)))}>
              {[0, 6, 12, 18, 24].map((v) => (
                <option key={v} value={v}>
                  {v === 0 ? "None" : formatInches(v)}
                </option>
              ))}
            </select>
          </Row>
        )}
        <Row label="Rake overhang" htmlFor="rake">
          <select id="rake" className={selectClass} value={spec.roof.rakeOverhang} onChange={(e) => set((s) => void (s.roof.rakeOverhang = Number(e.target.value)))}>
            {[0, 4.5, 6, 12].map((v) => (
              <option key={v} value={v}>
                {v === 0 ? "None" : formatInches(v)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={spec.roof.style === "gambrel" ? "Trusses" : "Rafters"} htmlFor="rafter">
          {spec.roof.style === "gambrel" ? (
            <span className="flex-1 text-sm text-slate-300">{GAMBREL_TRUSS.value.chord} chords, plywood gussets</span>
          ) : (
            <select id="rafter" className={selectClass} value={spec.roof.rafter} onChange={(e) => set((s) => void (s.roof.rafter = e.target.value as StructureSpec["roof"]["rafter"]))}>
              <option value="auto">Sized for the span{d.framing.roof ? ` (${d.framing.roof.rafter})` : ""}</option>
              {["2x4", "2x6", "2x8", "2x10", "2x12"].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Rafter spacing"
            className={`${selectClass} max-w-[6.5rem]`}
            value={spec.roof.spacing}
            onChange={(e) => set((s) => void (s.roof.spacing = Number(e.target.value) as 16 | 24))}
          >
            <option value={16}>16″ o.c.</option>
            <option value={24}>24″ o.c.</option>
          </select>
        </Row>
        </More>
      </Section>
      )}

      {!tab && <span id="inspect-openings" className="block scroll-mt-4" />}
      {show("openings") && (
      <Section title={spec.kind === "coop" ? "Doors, vents & windows" : "Doors & windows"} aside={spec.openings.length ? `${spec.openings.length} placed` : undefined}>
        {spec.openings.length === 0 && <p className="mb-2 text-sm text-slate-400">No doors or windows yet.</p>}
        {spec.openings.map((o) => (
          <OpeningCard key={o.id} d={d} o={o} />
        ))}
        <AddOpening d={d} />
        <p className="mt-2 text-[13px] text-slate-400">
          Prehung, French doors and windows are MIDCO stock units; barn doors are an opening you build doors for.
          {spec.kind === "coop" && " Pop doors, clean-out doors and vents are framed to the size you pick; vents get 1/2″ hardware cloth."} Position is the center from the left end of
          the wall, seen from outside.
        </p>
      </Section>
      )}

      {show("openings") && spec.kind !== "coop" && (
      <Section title="Loft & ramp">
        <Row label="Loft">
          <Segmented
            label="Loft"
            value={spec.loft?.side ?? "none"}
            options={[
              { value: "none", label: "None" },
              ...(["front", "back", "both"] as const).map((side) => ({
                value: side,
                label: side === "both" ? "Both ends" : `${WALL_NAMES[side]} end`,
                disabled: loftOk ? undefined : "A loft needs a gable or saltbox roof",
              })),
            ]}
            onChange={(v) => d.change((s) => setLoft(s, v === "none" ? undefined : { side: v, depth: spec.loft?.depth ?? 48 }))}
          />
        </Row>
        {spec.loft && (
          <Row label="Loft depth" htmlFor="loft-depth">
            <select id="loft-depth" className={selectClass} value={spec.loft.depth} onChange={(e) => d.change((s) => setLoft(s, { ...spec.loft!, depth: Number(e.target.value) }))}>
              {[24, 36, 48, 60, 72, 96].map((v) => (
                <option key={v} value={v}>
                  {formatInches(v)} from the end wall
                </option>
              ))}
            </select>
          </Row>
        )}
        {d.framing.loft && (
          <p className="mb-2 text-xs text-slate-400">
            {d.framing.loft.joist} loft joists, {d.framing.loft.spacing}″ on center, on the rafter layout (they tie the rafters too).
          </p>
        )}
        <RampControls d={d} />
      </Section>
      )}

      {!tab && <span id="inspect-walls" className="block scroll-mt-4" />}
      {show("walls") && (
      <Section title="Walls & floor">
        <Row label="Siding" htmlFor="siding">
          <select id="siding" className={selectClass} value={spec.walls.siding} onChange={(e) => set((s) => void (s.walls.siding = e.target.value as Siding))}>
            {(Object.keys(SIDING_LABELS) as Siding[]).map((t) => (
              <option key={t} value={t}>
                {SIDING_LABELS[t]}
              </option>
            ))}
          </select>
        </Row>
        <More title="Studs and floor joists" summary={`${spec.walls.stud.replace("x", "×")} studs at ${spec.walls.spacing}″, ${d.framing.floor.joist.replace("x", "×")} joists at ${spec.floor.spacing}″`}>
        <Row label="Studs">
          <Segmented
            label="Stud size"
            value={spec.walls.stud}
            options={[
              { value: "2x4", label: "2×4" },
              { value: "2x6", label: "2×6" },
            ]}
            onChange={(v) => set((s) => void (s.walls.stud = v))}
          />
        </Row>
        <Row label="Spacing">
          <Segmented
            label="Stud spacing"
            value={spec.walls.spacing}
            options={[
              { value: 16, label: "16″ o.c." },
              { value: 24, label: "24″ o.c." },
            ]}
            onChange={(v) => set((s) => void (s.walls.spacing = v))}
          />
        </Row>
        <Row label="Floor joists" htmlFor="joist">
          <select id="joist" className={selectClass} value={spec.floor.joist} onChange={(e) => set((s) => void (s.floor.joist = e.target.value as StructureSpec["floor"]["joist"]))}>
            <option value="auto">Sized for the span ({d.framing.floor.joist})</option>
            {["2x6", "2x8", "2x10", "2x12"].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Joist spacing"
            className={`${selectClass} max-w-[6.5rem]`}
            value={spec.floor.spacing}
            onChange={(e) => set((s) => void (s.floor.spacing = Number(e.target.value) as 12 | 16 | 24))}
          >
            {[12, 16, 24].map((v) => (
              <option key={v} value={v}>
                {v}″ o.c.
              </option>
            ))}
          </select>
        </Row>
        </More>
      </Section>
      )}

      {show("walls") && <FinishSection d={d} />}
      {show("walls") && <AccentWallSection d={d} />}

      {show("site") && (
      <Section title="Your site">
        <p className="mb-2 text-[13px] text-slate-400">Loads for where it will stand. Your local building department can tell you these.</p>
        <Row label="Ground snow" htmlFor="ground-snow">
          <input
            id="ground-snow"
            type="number"
            min={0}
            max={300}
            step={5}
            value={spec.site.groundSnowLoadPsf ?? ""}
            placeholder="psf"
            className="w-24 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px]"
            onChange={(e) => set((s) => void (s.site.groundSnowLoadPsf = numberOrUndefined(e.target.value)))}
          />
          <span className="text-xs text-slate-400">psf (sizes headers)</span>
        </Row>
        <Row label="Roof snow" htmlFor="roof-snow">
          <select
            id="roof-snow"
            className={selectClass}
            value={spec.site.roofSnowLoadPsf}
            onChange={(e) => set((s) => void (s.site.roofSnowLoadPsf = Number(e.target.value) as StructureSpec["site"]["roofSnowLoadPsf"]))}
          >
            {[0, 20, 30, 40, 50].map((v) => (
              <option key={v} value={v}>
                {v} psf
              </option>
            ))}
          </select>
        </Row>
        <Row label="Wind" htmlFor="wind">
          <input
            id="wind"
            type="number"
            min={0}
            max={200}
            step={5}
            value={spec.site.windMph ?? ""}
            placeholder="mph"
            className="w-24 rounded-lg border border-slate-800 bg-slate-800/60 px-2 py-1.5 text-[15px]"
            onChange={(e) => set((s) => void (s.site.windMph = numberOrUndefined(e.target.value)))}
          />
          <select
            aria-label="Wind exposure"
            className={`${selectClass} max-w-[9rem]`}
            value={spec.site.exposure ?? ""}
            onChange={(e) => set((s) => void (s.site.exposure = e.target.value === "" ? undefined : (e.target.value as "B" | "C")))}
          >
            <option value="">Exposure unknown</option>
            <option value="B">Exposure B</option>
            <option value="C">Exposure C</option>
          </select>
        </Row>
      </Section>
      )}
    </div>
    </TabLabel.Provider>
  );
}
