"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the designer's controls
//
// Size (presets, width, depth, wall height), roof, doors and windows, walls
// and floor, finishes, and the site loads the framing is sized for. Every
// control edits the spec through designer/edits.ts; sliders send one
// gesture per drag, so a drag undoes in one step.
//
// What the engine can't frame yet (coops, trusses) is shown but
// disabled, so the buyer sees it's coming without being able to pick it.
// ═══════════════════════════════════════════════════════════════════════════

import { useRef, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { newGesture, type Designer } from "@/components/structures/useStructureDesigner";
import { formatInches } from "@/lib/builder/units";
import {
  DESIGNER_OPENING_TYPES,
  OPENING_NAMES,
  SIZE_LIMITS,
  addOpening,
  applyPreset,
  edit,
  offsetRange,
  removeOpening,
  setLoft,
  setRamp,
  setSize,
  SITE_DOOR_SIZES,
  updateOpening,
  type DesignerOpeningType,
} from "@/lib/structures/designer/edits";
import { PRESETS, type PresetId } from "@/lib/structures/presets";
import { ROOF_COLORS, SIDING_COLORS, TRIM_COLORS, type Swatch } from "@/lib/structures/render/finishes";
import { GAMBREL_DEFAULT } from "@/lib/structures/framing/roof-gambrel";
import { GAMBREL_TRUSS } from "@/lib/structures/rules/framing";
import { MIDCO_DOOR_SIZES, MIDCO_WINDOW_SIZES } from "@/lib/structures/rules/products";
import { PRECUT_WALL_HEIGHT, WALL_IDS, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

const TALL_PRECUT_WALL_HEIGHT = 104.625 + 4.5;
const WALL_NAMES: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };

// ── Small controls ───────────────────────────────────────────────────────

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-stone-200 px-4 py-4 last:border-0">
      <h3 className="mb-3 flex items-baseline justify-between gap-2 text-[15px] font-bold text-stone-900">
        {title}
        {aside && <small className="text-[13px] font-normal text-stone-500">{aside}</small>}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="my-2 flex items-center gap-3">
      <label htmlFor={htmlFor} className="w-24 flex-none text-sm text-stone-500">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
    </div>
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
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-lg border border-stone-200 bg-white p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          disabled={Boolean(o.disabled)}
          title={o.disabled}
          onClick={() => onChange(o.value)}
          className="min-h-[38px] rounded-md px-3 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-300 disabled:hover:bg-transparent aria-pressed:bg-blue-700 aria-pressed:text-white"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const selectClass = "min-h-[40px] min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[15px]";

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
        className="min-h-[34px] flex-1 accent-blue-700"
        onPointerDown={() => (gesture.current = newGesture())}
        onKeyDown={() => (gesture.current = null)}
        onChange={(e) => onChange(Number(e.target.value), gesture.current ?? undefined)}
      />
      <input
        type="number"
        aria-label={`${id} (${unit})`}
        min={min}
        max={max}
        step={step}
        value={Math.round(value * 100) / 100}
        className="w-20 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[15px]"
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(v)) onChange(v);
        }}
      />
    </>
  );
}

function Swatches({ label, list, value, onChange }: { label: string; list: Swatch[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-[13px] text-stone-500">{label}</div>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === value}
            aria-label={s.label}
            title={s.label}
            onClick={() => onChange(s.id)}
            style={{ background: s.hex }}
            className="h-9 w-9 rounded-full border-2 border-black/10 aria-pressed:outline aria-pressed:outline-[3px] aria-pressed:outline-offset-2 aria-pressed:outline-blue-700"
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
  if (o.type === "window") return MIDCO_WINDOW_SIZES.map(([w, h]) => ({ key: sizeKey(w, h), w, h }));
  if (o.type === "door-barn-sitebuilt") return SITE_DOOR_SIZES.widths.flatMap((w) => SITE_DOOR_SIZES.heights.map((h) => ({ key: sizeKey(w, h), w, h })));
  const widths = o.type === "door-double" ? MIDCO_DOOR_SIZES.widths.french : MIDCO_DOOR_SIZES.widths.single;
  return widths.flatMap((w) => MIDCO_DOOR_SIZES.heights.map((h) => ({ key: sizeKey(w, h), w, h })));
}

function OpeningCard({ d, o }: { d: Designer; o: Opening }) {
  const gesture = useRef<string | null>(null);
  const [min, max] = offsetRange(d.spec, o);
  const sizes = sizeOptions(o);
  const current = sizeKey(o.width, o.height);
  const custom = !sizes.some((s) => s.key === current);
  const door = o.type !== "window";
  const siteBuilt = o.type === "door-barn-sitebuilt";
  const errors = d.validation.errors.filter((e) => e.ref === o.id);
  return (
    <div className="mb-2 rounded-xl border border-stone-200 p-3">
      <div className="flex items-center gap-2">
        <select
          aria-label="Opening type"
          className={selectClass}
          value={o.type}
          onChange={(e) => d.change((s) => updateOpening(s, o.id, { type: e.target.value as DesignerOpeningType }))}
        >
          {DESIGNER_OPENING_TYPES.map((t) => (
            <option key={t} value={t}>
              {OPENING_NAMES[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Remove ${o.id}`}
          onClick={() => d.change((s) => removeOpening(s, o.id))}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        <select
          aria-label={siteBuilt ? "Door opening" : door ? "Door size (MIDCO)" : "Window size (MIDCO)"}
          className={selectClass}
          value={current}
          onChange={(e) => {
            const s = sizes.find((x) => x.key === e.target.value);
            if (s) d.change((spec) => updateOpening(spec, o.id, { width: s.w, height: s.h }));
          }}
        >
          {custom && <option value={current}>{sizeLabel(o.width, o.height)} (not stock)</option>}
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
          className="min-h-[34px] flex-1 accent-blue-700"
          onPointerDown={() => (gesture.current = newGesture())}
          onKeyDown={() => (gesture.current = null)}
          onChange={(e) => d.change((s) => updateOpening(s, o.id, { offset: Number(e.target.value) }), gesture.current ?? undefined)}
        />
        <span className="w-16 text-right font-mono text-xs text-stone-500">{formatInches(o.offset)}</span>
      </div>
      <div className="mt-1 flex items-center gap-2 text-sm">
        {siteBuilt ? (
          <span className="text-stone-500">Opening size; you build the doors to fit (Z-brace on the back)</span>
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
          <label className="flex items-center gap-2 text-stone-500">
            Sill
            <input
              type="number"
              min={0}
              max={120}
              step={0.5}
              value={o.sill}
              aria-label="Sill height above the floor (inches)"
              className="w-20 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[15px] text-stone-900"
              onChange={(e) => {
                const v = Number(e.target.value);
                if (e.target.value !== "" && Number.isFinite(v)) d.change((s) => updateOpening(s, o.id, { sill: v }));
              }}
            />
            in above the floor
          </label>
        )}
      </div>
      {errors.map((e, i) => (
        <p key={i} className="mt-2 text-[13px] text-red-700">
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
      <select ref={type} aria-label="New opening type" className={selectClass} defaultValue="window">
        {DESIGNER_OPENING_TYPES.map((t) => (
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
        className="flex min-h-[40px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800"
      >
        <Plus className="h-4 w-4" /> Add
      </button>
    </div>
  );
}

// ── Inspector ────────────────────────────────────────────────────────────

export default function StructureInspector({ d }: { d: Designer }) {
  const { spec } = d;
  const gambrel = spec.roof.gambrel ?? GAMBREL_DEFAULT;
  const loftOk = spec.roof.style === "gable" || spec.roof.style === "saltbox";
  const set = (fn: (draft: StructureSpec) => void) => d.change((s) => edit(s, fn));
  const ft = (inches: number) => inches / 12;
  const heightChoice =
    Math.abs(spec.wallHeight - PRECUT_WALL_HEIGHT) < 1e-6 ? "precut" : Math.abs(spec.wallHeight - TALL_PRECUT_WALL_HEIGHT) < 1e-6 ? "tall" : "custom";
  const presetActive = (id: PresetId) => PRESETS[id].width === spec.width && PRESETS[id].depth === spec.depth;
  const numberOrUndefined = (text: string) => (text.trim() === "" || !Number.isFinite(Number(text)) ? undefined : Number(text));

  return (
    <div>
      <Section title="Size" aside={`${Math.round((spec.width * spec.depth) / 144)} sq ft`}>
        <div className="mb-3">
          <Segmented
            label="Structure"
            value={spec.kind}
            options={[
              { value: "shed", label: "Shed" },
              { value: "coop", label: "Chicken coop", disabled: "Coops are coming in a later release" },
            ]}
            onChange={() => {}}
          />
        </div>
        <div className="mb-2 flex flex-wrap gap-2">
          {(Object.keys(PRESETS) as PresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={presetActive(id)}
              onClick={() => d.change((s) => applyPreset(s, id))}
              className="min-h-[44px] rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-left text-sm leading-tight aria-pressed:border-blue-700 aria-pressed:shadow-[inset_0_0_0_1px_#1d4ed8]"
            >
              {ft(PRESETS[id].width)}×{ft(PRESETS[id].depth)}
              <small className="block text-[12px] text-stone-500">{PRESETS[id].name.replace(/^\S+\s/, "")}</small>
            </button>
          ))}
        </div>
        <Row label="Width (ft)" htmlFor="width">
          <Slider
            id="width"
            value={ft(spec.width)}
            min={ft(SIZE_LIMITS.width.min)}
            max={ft(SIZE_LIMITS.width.max)}
            step={1}
            unit="feet"
            onChange={(v, g) => d.change((s) => setSize(s, { width: v * 12 }), g)}
          />
        </Row>
        <Row label="Depth (ft)" htmlFor="depth">
          <Slider
            id="depth"
            value={ft(spec.depth)}
            min={ft(SIZE_LIMITS.depth.min)}
            max={ft(SIZE_LIMITS.depth.max)}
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
            <input
              id="wall-height-custom"
              type="number"
              min={48}
              max={144}
              step={0.125}
              value={spec.wallHeight}
              className="w-24 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[15px]"
              onChange={(e) => {
                const v = numberOrUndefined(e.target.value);
                if (v !== undefined) d.change((s) => setSize(s, { wallHeight: v }));
              }}
            />
            <span className="text-xs text-stone-500">subfloor to top of plates</span>
          </Row>
        )}
      </Section>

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
        {spec.roof.style === "lean-to" && (
          <p className="mb-2 text-xs text-stone-500">
            The roof slopes down to the left wall; the right wall is framed {formatInches(d.framing.walls.find((w) => w.id === "right")?.height ?? spec.wallHeight)} tall.
          </p>
        )}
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
            <span className="flex-1 text-sm text-stone-600">{GAMBREL_TRUSS.value.chord} chords, plywood gussets</span>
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
        <Row label="Roofing" htmlFor="covering">
          <select id="covering" className={selectClass} value={spec.roof.covering} onChange={(e) => set((s) => void (s.roof.covering = e.target.value as StructureSpec["roof"]["covering"]))}>
            <option value="asphalt">Asphalt shingles</option>
            <option value="metal">Metal panels</option>
            <option value="none">Sheathing only</option>
          </select>
        </Row>
      </Section>

      <Section title="Doors & windows" aside={spec.openings.length ? `${spec.openings.length} placed` : undefined}>
        {spec.openings.length === 0 && <p className="mb-2 text-sm text-stone-500">No doors or windows yet.</p>}
        {spec.openings.map((o) => (
          <OpeningCard key={o.id} d={d} o={o} />
        ))}
        <AddOpening d={d} />
        <p className="mt-2 text-[13px] text-stone-500">
          Prehung, French doors and windows are MIDCO stock units; barn doors are an opening you build doors for. Position is the center from the left end of the wall, seen from outside.
        </p>
      </Section>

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
          <p className="mb-2 text-xs text-stone-500">
            {d.framing.loft.joist} loft joists, {d.framing.loft.spacing}″ on center, on the rafter layout (they tie the rafters too).
          </p>
        )}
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
          <p className="mb-2 text-xs text-stone-500">
            Runs {formatInches(Math.round(d.framing.ramp.run))} out from the wall at 1″ a foot: {d.framing.ramp.wedges.length} treated wedges under a plywood top, flush with the floor.
          </p>
        )}
      </Section>

      <Section title="Walls & floor">
        <Row label="Siding" htmlFor="siding">
          <select id="siding" className={selectClass} value={spec.walls.siding} onChange={(e) => set((s) => void (s.walls.siding = e.target.value as StructureSpec["walls"]["siding"]))}>
            <option value="t1-11">T1-11 panel</option>
            <option value="lp-lap">LP lap</option>
            <option value="board-batten">Board and batten</option>
          </select>
        </Row>
        <Row label="Studs">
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
      </Section>

      <Section title="Finish">
        <Swatches label="Siding" list={SIDING_COLORS} value={spec.finishes.sidingColor} onChange={(id) => set((s) => void (s.finishes.sidingColor = id))} />
        <Swatches label="Roofing" list={ROOF_COLORS} value={spec.finishes.roofColor} onChange={(id) => set((s) => void (s.finishes.roofColor = id))} />
        <Swatches label="Trim" list={TRIM_COLORS} value={spec.finishes.trimColor} onChange={(id) => set((s) => void (s.finishes.trimColor = id))} />
      </Section>

      <Section title="Your site">
        <p className="mb-2 text-[13px] text-stone-500">Loads for where it will stand. Your local building department can tell you these.</p>
        <Row label="Ground snow" htmlFor="ground-snow">
          <input
            id="ground-snow"
            type="number"
            min={0}
            max={300}
            step={5}
            value={spec.site.groundSnowLoadPsf ?? ""}
            placeholder="psf"
            className="w-24 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[15px]"
            onChange={(e) => set((s) => void (s.site.groundSnowLoadPsf = numberOrUndefined(e.target.value)))}
          />
          <span className="text-xs text-stone-500">psf (sizes headers)</span>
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
            className="w-24 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[15px]"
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
    </div>
  );
}
