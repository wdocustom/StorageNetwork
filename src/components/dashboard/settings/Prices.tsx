"use client";

// What the installer charges. One short list of products; each opens to its
// own on/off switch with its prices right under it. A price left blank uses
// the standard one.

import { useState } from "react";
import { X } from "lucide-react";
import BottomDrawer from "@/components/build/BottomDrawer";
import { resetInstallerPricing, updateInstallerPricing } from "@/app/actions/pricing";
import { Busy, Card, ErrorNote, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { BESTSELLER_PRESETS } from "@/lib/presets";
import { SHELVING_CONFIGS } from "@/lib/shelving";
import { OVERHEAD_GRID_PRESETS } from "@/lib/overhead-storage";
import { RAISED_BED_SIZES } from "@/lib/raised-beds";
import { overheadKey, ownPriceCount, presetKey, raisedBedKey, shelvingKey } from "@/lib/pricing-keys";
import type { AddonPricing, InstallerPricing } from "@/types/viewModels";
import { Group, MoneyInput, NumberInput, SaveBar, Switch, SwitchRow, ValueRow, asNumber, plain } from "./kit";
import type { ScreenProps, StandardPrices } from "./types";

type Key = keyof InstallerPricing;

interface Line {
  key: Key;
  title: string;
  detail?: string;
  standard: number;
  /** The setting that takes this one product off the page */
  offKey?: Key;
}
interface Product {
  title: string;
  /** On/off for the whole product. Racks have none: they're the business */
  onKey?: Key;
  onTitle?: string;
  onDetail?: string;
  intro?: string;
  groups: { title?: string; lines: Line[] }[];
}

export const PRICE_VIEWS = ["price-racks", "price-sizes", "price-volume", "price-options", "price-mini", "price-shelving", "price-overhead", "price-beds", "price-chairs"] as const;
export type PriceView = (typeof PRICE_VIEWS)[number];

export const PRICE_TITLES: Record<PriceView, string> = {
  "price-racks": "Tote racks",
  "price-sizes": "Popular sizes",
  "price-volume": "Bigger racks for less",
  "price-options": "Doors, panels and paint",
  "price-mini": "Mini racks",
  "price-shelving": "Open shelving",
  "price-overhead": "Overhead storage",
  "price-beds": "Raised garden beds",
  "price-chairs": "Adirondack chairs",
};

const ON_KEYS: Partial<Record<PriceView, Key>> = {
  "price-mini": "mini_enabled",
  "price-shelving": "open_shelving_enabled",
  "price-overhead": "overhead_storage_enabled",
  "price-beds": "raised_bed_enabled",
  "price-chairs": "adirondack_chair_enabled",
};

/** The standard price of a popular size: its slots, totes, tops and wheels */
function presetStandard(id: string, s: StandardPrices): number {
  const set = s.bestsellers[presetKey(id) as keyof typeof s.bestsellers] as number | undefined;
  if (set !== undefined) return set;
  const preset = BESTSELLER_PRESETS.find((p) => p.id === id)!;
  const mini = preset.unitType === "mini";
  const tote = mini ? s.mini_tote : preset.toteColor === "clear" ? s.standard_tote_clear : s.standard_tote;
  const slot = mini ? s.mini_slot : s.standard_slot;
  return preset.units.reduce((sum, u) => sum + u.cols * u.rows * (slot + tote) + (u.hasTop ? s.plywood_top : 0) + (u.hasWheels ? (mini ? s.mini_wheels : s.standard_wheels) : 0), 0);
}

function product(view: PriceView, s: StandardPrices): Product | null {
  const beds = (style: string): Line[] =>
    RAISED_BED_SIZES.filter((b) => b.style === style).map((b) => ({
      key: raisedBedKey(b.id) as Key,
      title: `${b.widthIn}" × ${b.lengthIn}"`,
      detail: `${b.heightIn}" tall${b.hasStringLightPost ? ", with a post for lights" : ""}`,
      standard: s.raisedBeds[raisedBedKey(b.id)] ?? 0,
    }));
  const bedExtra = (key: keyof StandardPrices["raisedBedAddons"], title: string, detail?: string): Line => ({ key, title, detail, standard: s.raisedBedAddons[key] });

  switch (view) {
    case "price-racks":
      return {
        title: "Tote racks",
        groups: [
          {
            title: "Racks",
            lines: [
              { key: "standard_slot", title: "Each slot", detail: "One space for a 27 gallon tote", standard: s.standard_slot },
              { key: "standard_wheels", title: "Set of wheels", standard: s.standard_wheels },
              { key: "plywood_top", title: "Plywood top", detail: "Each 4 × 8 sheet", standard: s.plywood_top },
            ],
          },
          {
            title: "Totes",
            lines: [
              { key: "standard_tote", title: "Black tote", standard: s.standard_tote },
              { key: "standard_tote_clear", title: "Clear tote", standard: s.standard_tote_clear },
            ],
          },
        ],
      };
    case "price-sizes":
      return {
        title: "Popular sizes",
        intro: "The whole price with totes. If a customer leaves out the totes, your tote price comes off. Turn off any size you don't want to build.",
        groups: [
          {
            lines: BESTSELLER_PRESETS.map((p) => ({
              key: presetKey(p.id) as Key,
              title: p.name,
              detail: `${p.units.reduce((n, u) => n + u.cols * u.rows, 0)} totes`,
              standard: presetStandard(p.id, s),
              offKey: `${presetKey(p.id)}_disabled` as Key,
            })),
          },
        ],
      };
    case "price-mini":
      return {
        title: "Mini racks",
        onKey: "mini_enabled",
        onTitle: "Offer mini racks",
        onDetail: "Small racks for 6.5 quart totes",
        groups: [
          {
            title: "Your prices",
            lines: [
              { key: "mini_slot", title: "Each slot", standard: s.mini_slot },
              { key: "mini_tote", title: "Mini tote", standard: s.mini_tote },
              { key: "mini_wheels", title: "Set of wheels", standard: s.mini_wheels },
            ],
          },
        ],
      };
    case "price-shelving":
      return {
        title: "Open shelving",
        onKey: "open_shelving_enabled",
        onTitle: "Offer open shelving",
        onDetail: "Plywood shelves on a 2x4 frame",
        groups: [
          {
            title: "Your prices",
            lines: SHELVING_CONFIGS.map((c) => ({
              key: shelvingKey(c.id) as Key,
              title: `${c.widthFt} ft wide, ${c.height}`,
              detail: `${c.shelves} ${c.shelves === 1 ? "shelf" : "shelves"} and a top`,
              standard: (s.shelving as Record<string, number>)[shelvingKey(c.id)] ?? 0,
            })),
          },
        ],
      };
    case "price-overhead":
      return {
        title: "Overhead storage",
        onKey: "overhead_storage_enabled",
        onTitle: "Offer overhead storage",
        onDetail: "Totes hung from the garage ceiling",
        groups: [
          {
            title: "Your prices",
            lines: OVERHEAD_GRID_PRESETS.map((p) => ({
              key: overheadKey(p.id) as Key,
              title: `${p.label} grid`,
              detail: `${p.toteCount} totes. Drop height and deck are added on top`,
              standard: (s.overhead as Record<string, number>)[overheadKey(p.id)] ?? 0,
            })),
          },
        ],
      };
    case "price-beds":
      return {
        title: "Raised garden beds",
        onKey: "raised_bed_enabled",
        onTitle: "Offer raised garden beds",
        onDetail: "Handmade cedar planters",
        groups: [
          { title: "Beds on legs", lines: beds("with_legs") },
          { title: "Beds on the ground", lines: beds("without_legs") },
          {
            title: "Extras",
            lines: [
              bedExtra("raised_bed_stain_addon", "Cedar stain"),
              bedExtra("raised_bed_paint_white_addon", "Painted white"),
              bedExtra("raised_bed_liner_addon", "Landscape liner"),
              bedExtra("raised_bed_depth_increase_addon", 'Deeper bed, 12"'),
              bedExtra("raised_bed_bottom_shelf_addon", "Bottom shelf", "Tall beds"),
              bedExtra("raised_bed_post_72_addon", "6 ft cedar post", "Beds on legs"),
              bedExtra("raised_bed_post_84_addon", "7 ft cedar post", "Beds on legs"),
              bedExtra("raised_bed_post_96_addon", "8 ft cedar post", "Beds on legs"),
              bedExtra("raised_bed_hook_addon", "Hook for the post", "For hanging plants"),
              bedExtra("raised_bed_high_wind_weighted_addon", "High wind kit", "Anchors a bed on legs"),
            ],
          },
        ],
      };
    case "price-chairs":
      return {
        title: "Adirondack chairs",
        onKey: "adirondack_chair_enabled",
        onTitle: "Offer Adirondack chairs",
        onDetail: "The Low Boy, a low outdoor chair",
        groups: [
          {
            title: "Your prices",
            lines: [
              { key: "adirondack_chair", title: "Each chair", detail: "Natural finish", standard: s.adirondack_chair },
              { key: "adirondack_chair_paint_addon", title: "Paint", detail: "White or black, each chair", standard: s.adirondack_chair_paint_addon },
            ],
          },
        ],
      };
    default:
      return null;
  }
}

// ── The list ───────────────────────────────────────────────────────────────

export function PriceList({ profile, patch, open }: ScreenProps & { open: (v: PriceView) => void }) {
  const p = profile.pricing_config ?? {};
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const row = (v: PriceView, value: string) => <ValueRow key={v} title={PRICE_TITLES[v]} value={value} onClick={() => open(v)} />;
  const { symbol } = useCurrency();
  const slot = p.standard_slot !== undefined ? `${symbol}${plain(p.standard_slot)} a slot` : "";
  const hidden = BESTSELLER_PRESETS.filter((b) => p[`${presetKey(b.id)}_disabled` as Key] === true).length;
  const tiers = p.slot_volume_discount_config;

  return (
    <>
      <p className="px-1 text-slate-300">These fill in every quote you make and your customers&apos; design page.</p>
      <Group title="Racks">
        {row("price-racks", slot)}
        {row("price-sizes", hidden ? `${BESTSELLER_PRESETS.length - hidden} of ${BESTSELLER_PRESETS.length} on` : "All on")}
        {row("price-volume", tiers?.enabled && tiers.tiers.length ? "On" : "Off")}
        {row("price-options", p.addon_pricing?.organizer_customization_enabled ? "On" : "Off")}
      </Group>
      <Group title="More you can offer">{(Object.keys(ON_KEYS) as PriceView[]).filter((v) => v !== "price-mini" || !p.totes_disabled).map((v) => row(v, p[ON_KEYS[v]!] === true ? "On" : "Off"))}</Group>
      {profile.pricing_config && (ownPriceCount(p) > 0 || Object.keys(p).length > 0) && (
        <button type="button" onClick={() => setResetting(true)} className={`${quietBtn} px-1`}>
          Go back to standard prices
        </button>
      )}
      <BottomDrawer isOpen={resetting} onClose={() => setResetting(false)} title="Clear all your prices?">
        <p className="text-slate-300">Every price goes back to standard, and everything under &quot;More you can offer&quot; turns off. Quotes you already sent keep their price.</p>
        <div className="mt-4 space-y-2">
          <ErrorNote>{error}</ErrorNote>
          <button
            type="button"
            disabled={busy}
            className={`${secondaryBtn} !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const r = await resetInstallerPricing(profile.id).catch(() => null);
              setBusy(false);
              if (!r?.success) return setError(r?.error || "That didn't work. Please try again.");
              patch({ pricing_config: null });
              setResetting(false);
            }}
          >
            <Busy on={busy}>Clear my prices</Busy>
          </button>
          <button type="button" onClick={() => setResetting(false)} className={secondaryBtn}>
            Keep my prices
          </button>
        </div>
      </BottomDrawer>
    </>
  );
}

// ── One price ──────────────────────────────────────────────────────────────

function PriceLine({ title, detail, standard, value, onChange, on, onSwitch, extra }: { extra?: React.ReactNode; title: string; detail?: string; standard: number; value: string; onChange: (v: string) => void; on?: boolean; onSwitch?: (on: boolean) => void }) {
  const { symbol } = useCurrency();
  const own = asNumber(value) !== null && asNumber(value) !== standard;
  const off = on === false;
  const note = off ? "Customers can't pick this" : [detail, own ? `Standard is ${symbol}${plain(standard)}` : null].filter(Boolean).join(". ");
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      {onSwitch && <Switch label={title} on={!off} onChange={onSwitch} />}
      <span className={`min-w-0 flex-1 ${off ? "opacity-60" : ""}`}>
        <span className="block font-bold text-white">{title}</span>
        {note && <span className="block text-sm text-slate-400">{note}</span>}
        {!off && extra}
      </span>
      {!off && <MoneyInput label={`${title} price`} value={value} onChange={onChange} placeholder={plain(standard)} className="w-28" />}
    </div>
  );
}

const blankNote = <p className="px-1 text-sm text-slate-400">Leave a price blank to charge the standard price shown in gray.</p>;

/** Saves a changed set of prices, and closes the screen when it worked */
async function savePrices(props: ScreenProps, next: InstallerPricing) {
  const r = await updateInstallerPricing(props.profile.id, next);
  if (!r.success) return r.error || "That didn't save. Please try again.";
  props.done({ pricing_config: r.pricing ?? next });
}

/** Racks, sizes and the other products */
export function PriceEditor({ view, standard, ...props }: ScreenProps & { view: PriceView; standard: StandardPrices }) {
  const saved = props.profile.pricing_config ?? {};
  const info = product(view, standard)!;
  const lines = info.groups.flatMap((g) => g.lines);
  const [was] = useState(() => ({
    on: info.onKey ? saved[info.onKey] === true : true,
    prices: Object.fromEntries(lines.map((l) => [l.key, typeof saved[l.key] === "number" ? plain(saved[l.key] as number) : ""])) as Record<string, string>,
    off: lines.filter((l) => l.offKey && saved[l.offKey] === true).map((l) => l.key as string),
    framesOnly: saved.totes_disabled === true,
    rails: saved.use_2x4_rails === true,
  }));
  const [v, setV] = useState(was);

  const save = () => {
    const next = { ...saved } as Record<string, unknown>;
    const flag = (key: string, on: boolean) => (on ? (next[key] = true) : delete next[key]);
    if (info.onKey) flag(info.onKey, v.on);
    for (const l of lines) {
      const n = asNumber(v.prices[l.key]);
      if (n === null) delete next[l.key];
      else next[l.key] = n;
      if (l.offKey) flag(l.offKey, v.off.includes(l.key));
    }
    if (view === "price-racks") {
      flag("totes_disabled", v.framesOnly);
      flag("use_2x4_rails", v.rails);
    }
    return savePrices(props, next as InstallerPricing);
  };

  return (
    <>
      {info.onKey && (
        <Group>
          <SwitchRow title={info.onTitle!} detail={info.onDetail} on={v.on} onChange={(on) => setV({ ...v, on })} />
        </Group>
      )}
      {info.intro && <p className="px-1 text-slate-300">{info.intro}</p>}
      {v.on && (
        <div className="space-y-3">
          {info.groups
            .filter((g) => !(v.framesOnly && g.title === "Totes"))
            .map((g, i) => (
              <Group key={g.title ?? i} title={g.title}>
                {g.lines.map((l) => (
                  <PriceLine
                    key={l.key}
                    title={l.title}
                    detail={l.detail}
                    standard={l.standard}
                    value={v.prices[l.key]}
                    onChange={(x) => setV({ ...v, prices: { ...v.prices, [l.key]: x } })}
                    on={l.offKey ? !v.off.includes(l.key) : undefined}
                    onSwitch={l.offKey ? (on) => setV({ ...v, off: on ? v.off.filter((k) => k !== l.key) : [...v.off, l.key] }) : undefined}
                  />
                ))}
              </Group>
            ))}
          {blankNote}
        </div>
      )}
      {view === "price-racks" && (
        <Group title="How you build">
          <SwitchRow title="Racks only, no totes" detail="Customers won't see totes anywhere" on={v.framesOnly} onChange={(framesOnly) => setV({ ...v, framesOnly })} />
          <SwitchRow title="Rails ripped from 2x4s" detail="Instead of plywood strips. Changes your cut lists to 21 inch openings" on={v.rails} onChange={(rails) => setV({ ...v, rails })} />
        </Group>
      )}
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}

// ── Doors, panels and paint ────────────────────────────────────────────────

const OPTIONS: { onKey: keyof AddonPricing; prices: { key: "plywood_door" | "side_panel" | "concealed_hinge_pair" | "rail_removal" | "shelf" | "paint_frame_price" | "paint_doors_panels_price"; title: string; detail?: string }[] }[] = [
  { onKey: "plywood_door_enabled", prices: [{ key: "plywood_door", title: "Plywood door", detail: "Each, hinges included" }] },
  { onKey: "side_panel_enabled", prices: [{ key: "side_panel", title: "Side panel", detail: "Each side" }] },
  { onKey: "shelf_enabled", prices: [{ key: "shelf", title: "Plywood shelf", detail: "Each, sits on the rails" }] },
  { onKey: "rail_removal_enabled", prices: [{ key: "rail_removal", title: "Leave out a rail", detail: "Each one" }] },
  { onKey: "hinge_concealed_enabled", prices: [{ key: "concealed_hinge_pair", title: "Hidden hinges", detail: "Each pair" }] },
  {
    onKey: "paint_enabled",
    prices: [
      { key: "paint_frame_price", title: "Paint the frame", detail: "Red, white or black" },
      { key: "paint_doors_panels_price", title: "Paint doors and panels", detail: "Red, white or black" },
    ],
  },
];

export function OptionsEditor({ standard, ...props }: ScreenProps & { standard: StandardPrices }) {
  const saved = props.profile.pricing_config ?? {};
  const [was] = useState(() => {
    const a = saved.addon_pricing ?? {};
    return {
      on: a.organizer_customization_enabled === true,
      each: Object.fromEntries(OPTIONS.map((o) => [o.onKey, a[o.onKey] !== false])) as Record<string, boolean>,
      prices: Object.fromEntries(OPTIONS.flatMap((o) => o.prices).map((p) => [p.key, a[p.key] != null ? plain(Math.abs(a[p.key]!)) : ""])) as Record<string, string>,
      // Leaving out a rail saves lumber, so it usually takes money off
      railOff: (a.rail_removal ?? standard.addon.rail_removal) < 0,
    };
  });
  const [v, setV] = useState(was);

  const save = () => {
    const prices: Record<string, number> = {};
    for (const [k, x] of Object.entries(v.prices)) {
      const n = asNumber(x);
      if (n !== null) prices[k] = k === "rail_removal" && v.railOff ? -n : n;
    }
    return savePrices(props, { ...saved, addon_pricing: { organizer_customization_enabled: v.on, ...v.each, ...prices } });
  };

  return (
    <>
      <Group>
        <SwitchRow title="Offer these extras" detail="Customers can add them while they design" on={v.on} onChange={(on) => setV({ ...v, on })} />
      </Group>
      {v.on && (
        <>
          <Group>
            {OPTIONS.flatMap((o) =>
              // Paint is one switch for both of its prices
              o.prices.slice(0, v.each[o.onKey] ? undefined : 1).map((p, i) => (
                <PriceLine
                  key={p.key}
                  title={p.title}
                  detail={p.detail}
                  standard={Math.abs(standard.addon[p.key])}
                  extra={
                    p.key === "rail_removal" ? (
                      <button type="button" onClick={() => setV({ ...v, railOff: !v.railOff, prices: { ...v.prices, rail_removal: v.prices.rail_removal || plain(Math.abs(standard.addon.rail_removal)) } })} className={`${quietBtn} -mb-2 text-left`}>
                        {v.railOff ? "Takes money off" : "Adds to the price"}
                      </button>
                    ) : undefined
                  }
                  value={v.prices[p.key]}
                  onChange={(x) => setV({ ...v, prices: { ...v.prices, [p.key]: x } })}
                  on={v.each[o.onKey]}
                  onSwitch={i === 0 ? (on) => setV({ ...v, each: { ...v.each, [o.onKey]: on } }) : undefined}
                />
              )),
            )}
          </Group>
          {blankNote}
        </>
      )}
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}

// ── Bigger racks for less ──────────────────────────────────────────────────

export function VolumeEditor({ standard, ...props }: ScreenProps & { standard: StandardPrices }) {
  const { symbol } = useCurrency();
  const saved = props.profile.pricing_config ?? {};
  const slot = saved.standard_slot ?? standard.standard_slot;
  const [was] = useState(() => ({
    on: saved.slot_volume_discount_config?.enabled === true,
    tiers: (saved.slot_volume_discount_config?.tiers ?? []).map((t) => ({ min: String(t.min_slots), max: String(t.max_slots), price: plain(t.price_per_slot) })),
  }));
  const [v, setV] = useState(was);
  const set = (i: number, t: Partial<(typeof v.tiers)[number]>) => setV({ ...v, tiers: v.tiers.map((x, j) => (j === i ? { ...x, ...t } : x)) });
  const withNext = (tiers = v.tiers) => {
    const from = Number(tiers.at(-1)?.max || 11) + 1;
    return [...tiers, { min: String(from), max: String(from + 11), price: "" }];
  };

  const save = async () => {
    const tiers = v.tiers.map((t) => ({ min_slots: Number(t.min), max_slots: Number(t.max), price_per_slot: asNumber(t.price) ?? NaN }));
    if (v.tiers.some((t) => !t.min || !t.max || asNumber(t.price) === null)) return "Fill in every box, or remove the size you don't need.";
    if (tiers.some((t) => t.min_slots < 1 || t.max_slots < t.min_slots)) return "The second number of slots needs to be bigger than the first.";
    const sorted = [...tiers].sort((a, b) => a.min_slots - b.min_slots);
    if (sorted.some((t, i) => i > 0 && t.min_slots <= sorted[i - 1].max_slots)) return "Two of these sizes overlap. Start each one after the last one ends.";
    const next = { ...saved };
    if (v.on || tiers.length) next.slot_volume_discount_config = { enabled: v.on, tiers };
    else delete next.slot_volume_discount_config;
    return savePrices(props, next);
  };

  return (
    <>
      <Group>
        <SwitchRow title="Charge less per slot on bigger racks" detail={`Any other size stays at your usual ${symbol}${plain(slot)} a slot`} on={v.on} onChange={(on) => setV({ on, tiers: on && !v.tiers.length ? withNext() : v.tiers })} />
      </Group>
      {v.on && (
        <Card>
          <ul className="space-y-4">
            {v.tiers.map((t, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-slate-300">
                <NumberInput label="From slots" value={t.min} onChange={(min) => set(i, { min })} className="!w-14 !px-1" />
                to
                <NumberInput label="To slots" value={t.max} onChange={(max) => set(i, { max })} className="!w-14 !px-1" />
                slots
                <span className="ml-auto flex items-center">
                  <MoneyInput label="Price for each slot" value={t.price} onChange={(price) => set(i, { price })} className="w-24" placeholder={plain(slot)} />
                  <button type="button" aria-label="Remove this size" onClick={() => setV({ ...v, tiers: v.tiers.filter((_, j) => j !== i) })} className="-mr-3 flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setV({ ...v, tiers: withNext() })} className={`${quietBtn} mt-2`}>
            Add a size
          </button>
        </Card>
      )}
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}
