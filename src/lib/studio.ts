// ═══════════════════════════════════════════════════════════════════════════
// Design studio — pure rules for the single-page designer on /design.
//
// In the studio the quote IS the design: every cart item (UnitConfig) is a
// unit on the system map, edited in place and re-priced live. These helpers
// keep a tote unit's options exactly as the step-by-step configurator
// allowed them (effective top / orientation / tote color, size limits, the
// cart description) so a studio quote is indistinguishable from one built
// the old way.
// ═══════════════════════════════════════════════════════════════════════════

import type { CompoundBuildResult, Orientation, UnitType } from "@/app/actions/calculator";
import type { ToteColor, ToteType, UnitConfig } from "@/hooks/configurator/types";
import type { SectionAddon } from "@/types/viewModels";
import { BESTSELLER_PRESETS, type BestsellerPreset } from "@/lib/presets";
import type { CeilingSection } from "@/lib/sloped-ceiling";
import { floorIndex, floorLines, levelsOn, type OnTop } from "@/lib/stacked-units";

/** What the installer offers — drives which options a tote unit can take. */
export interface StudioRules {
  use2x4Rails: boolean;
  totesDisabled: boolean;
  miniEnabled: boolean;
}

export type StudioItemKind = "tote" | "bestseller" | "shelving" | "overhead" | "raised-bed" | "chair";

/** The options a customer picks for a tote unit. */
export interface ToteUnitOptions {
  cols: number;
  rows: number;
  toteType: ToteType;
  toteColor: ToteColor;
  unitType: UnitType;
  orientation: Orientation;
  hasTotes: boolean;
  hasWheels: boolean;
  hasTop: boolean;
}

export const STUDIO_MAX_COLS = 12;
const MINI_MAX_ROWS = 4;
const RAILS_2X4_MAX_ROWS = 6;
const STANDARD_MAX_ROWS = 10;

export const DEFAULT_TOTE_UNIT: ToteUnitOptions = {
  cols: 4,
  rows: 4,
  toteType: "HDX",
  toteColor: "black",
  unitType: "standard",
  orientation: "standard",
  hasTotes: false,
  hasWheels: false,
  hasTop: false,
};

export function studioItemKind(item: UnitConfig): StudioItemKind {
  if (item.presetUnits && item.presetUnits.length > 0) return "bestseller";
  if (item.shelvingConfigId) return "shelving";
  if (item.overheadStorageConfig) return "overhead";
  if (item.raisedBedConfig) return "raised-bed";
  if (item.chairConfig) return "chair";
  return "tote";
}

/** Tallest a unit can be — same limits as the step-by-step size inputs. */
export function studioMaxRows(unitType: UnitType, use2x4Rails: boolean): number {
  if (unitType === "mini") return MINI_MAX_ROWS;
  return use2x4Rails ? RAILS_2X4_MAX_ROWS : STANDARD_MAX_ROWS;
}

/** Can this installer's customers pick the Mini unit size? */
export function miniAvailable(rules: StudioRules): boolean {
  return rules.miniEnabled && !rules.totesDisabled && !rules.use2x4Rails;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo));

/**
 * The options as they'll be priced and built. Mirrors the configurator's
 * effective values: minis always have a top and face standard; clear totes
 * only for included HDX totes on a standard unit; no totes when the
 * installer doesn't sell them; sizes within the configurator's limits.
 */
export function normalizeToteUnit(u: ToteUnitOptions, rules: StudioRules): ToteUnitOptions {
  const unitType: UnitType = u.unitType === "mini" && miniAvailable(rules) ? "mini" : "standard";
  const hasTotes = rules.totesDisabled ? false : u.hasTotes;
  return {
    cols: clamp(u.cols, 1, STUDIO_MAX_COLS),
    rows: clamp(u.rows, 1, studioMaxRows(unitType, rules.use2x4Rails)),
    toteType: u.toteType,
    toteColor: u.toteType === "HDX" && unitType === "standard" && hasTotes ? u.toteColor : "black",
    unitType,
    orientation: unitType === "standard" ? u.orientation : "standard",
    hasTotes,
    hasWheels: u.hasWheels,
    hasTop: unitType === "mini" ? true : u.hasTop,
  };
}

/** The tote options of a cart item. */
export function toteOptionsOf(item: UnitConfig): ToteUnitOptions {
  return {
    cols: item.cols,
    rows: item.rows,
    toteType: item.toteType,
    toteColor: item.toteColor,
    unitType: item.unitType,
    orientation: item.orientation,
    hasTotes: item.hasTotes,
    hasWheels: item.hasWheels,
    hasTop: item.hasTop,
  };
}

/** Everything that changes a tote unit's price — a cache key. */
export function toteUnitSignature(item: UnitConfig): string {
  const o = toteOptionsOf(item);
  return JSON.stringify([o.cols, o.rows, o.toteType, o.toteColor, o.unitType, o.orientation, o.hasTotes, o.hasWheels, o.hasTop, item.addons ?? []]);
}

/** Cart line description — identical to the configurator's "Add to quote". */
export function toteUnitDesc(o: ToteUnitOptions, onTop?: OnTop): string {
  let label = o.unitType === "mini" ? "Mini" : "Standard";
  if (o.unitType === "standard" && o.orientation === "sideways") label = "Standard (Sideways)";
  const clear = o.hasTotes && o.toteType === "HDX" && o.unitType === "standard" && o.toteColor === "clear";
  return `${label}: ${o.cols}W × ${o.rows}H${clear ? " (Clear Totes)" : ""}${onTop ? " (stacked on the rack before it)" : ""}`;
}

/** The bestseller a cart item came from (cart lines carry its name, not its id). */
export function presetOfItem(item: UnitConfig): BestsellerPreset | undefined {
  if (studioItemKind(item) !== "bestseller") return undefined;
  return BESTSELLER_PRESETS.find((p) => item.desc.startsWith(p.name));
}

/** Can the customer choose whether a bestseller includes totes? */
export function presetTotesChoice(preset: BestsellerPreset, totesDisabled: boolean): "choice" | "always" | "never" {
  if (totesDisabled || preset.totesDisabled) return "never";
  if (preset.totesAreMandatory) return "always";
  return "choice";
}

/** A bestseller's cart line — the shape the configurator has always submitted. */
export function presetOrderItem(preset: BestsellerPreset, build: CompoundBuildResult, hasTotes: boolean): UnitConfig {
  const subDesc = build.subUnits.map((su) => `${su.cols}x${su.rows}`).join(" + ");
  return {
    cols: build.subUnits.reduce((s, u) => s + u.cols, 0),
    rows: Math.max(...build.subUnits.map((u) => u.rows)),
    toteType: preset.toteModel as ToteType,
    toteColor: preset.toteColor as ToteColor,
    unitType: preset.unitType,
    orientation: preset.orientation,
    hasTotes,
    hasWheels: preset.units.some((u) => u.hasWheels),
    hasTop: preset.units.some((u) => u.hasTop),
    price: build.totalPrice,
    totalW: build.combinedW,
    totalH: build.maxH,
    depth: build.depth,
    desc: `${preset.name} (${subDesc})`,
    addons: [],
    presetUnits: build.subUnits.map((su, idx) => ({
      cols: su.cols,
      rows: su.rows,
      totalW: su.totalW,
      totalH: su.totalH,
      hasTop: preset.units[idx]?.hasTop ?? false,
      hasWheels: preset.units[idx]?.hasWheels ?? false,
    })),
    drawerSlideRows: preset.drawerSlideRows,
    drawerSlideColumns: preset.drawerSlideColumns,
  };
}

/** Units in the order, counting quantities. */
export function studioUnitCount(items: UnitConfig[]): number {
  // Levels stacked on a rack are part of it
  return floorLines(items).reduce((s, it) => s + (it.quantity || 1), 0);
}

/**
 * Overall size of the tote racks in the order, side by side (as the 3D shows
 * them): width in inches, tallest height, and tote slots. Null when the order
 * has no racks.
 */
export function studioSystemSize(items: UnitConfig[]): { widthIn: number; heightIn: number; slots: number } | null {
  const racks = items.filter((it) => {
    const k = studioItemKind(it);
    return k === "tote" || k === "bestseller";
  });
  if (racks.length === 0) return null;
  let widthIn = 0;
  let heightIn = 0;
  let slots = 0;
  let standing = 0; // height so far of the rack the levels stand on
  for (const it of racks) {
    const qty = it.quantity || 1;
    if (it.onTop) standing += it.onTop.addsIn;
    else {
      standing = it.totalH || 0;
      widthIn += (it.totalW || 0) * qty;
    }
    heightIn = Math.max(heightIn, standing);
    slots += (it.presetUnits ? it.presetUnits.reduce((s, su) => s + su.cols * su.rows, 0) : it.cols * it.rows) * qty;
  }
  return { widthIn, heightIn, slots };
}

/** Installer's paint prices: frame, and each of doors / side panels. */
export interface StudioPaintPrices {
  frame: number;
  doorsPanels: number;
}

/**
 * Paint on one unit (per unit — quantities multiply the line). The pricing
 * engine doesn't price paint, so the studio adds it to the line; the quote
 * card already lists these exact amounts under the unit.
 */
export function studioPaintCost(
  item: Pick<UnitConfig, "paintFrameColor" | "paintDoorColor" | "paintSidePanelColor" | "onTop">,
  prices: StudioPaintPrices,
): number {
  // Paint is priced per rack, and levels are part of the rack they stand on
  if (item.onTop) return 0;
  return (item.paintFrameColor ? prices.frame : 0) + (item.paintDoorColor ? prices.doorsPanels : 0) + (item.paintSidePanelColor ? prices.doorsPanels : 0);
}

/** Section add-ons that still exist after a resize (bays / tiers beyond the unit are dropped). */
export function pruneAddons(addons: SectionAddon[] | undefined, cols: number, rows: number): SectionAddon[] {
  return (addons ?? []).filter(
    (a) => (typeof a.target !== "number" || a.target < cols) && (a.row === undefined || a.row < rows),
  );
}

/**
 * Put a sloped-ceiling fit into the order: the unit at `index` becomes one
 * rack per section, left to right, with that unit's options. Racks from an
 * earlier fit of the same wall are replaced, so fitting again never piles up.
 * Levels stacked on a rack follow it as their own lines (`onTop`), without
 * casters or a worktop.
 * Returns the order and where the first rack landed.
 */
export function applyCeilingSections(
  items: UnitConfig[],
  index: number,
  sections: Pick<CeilingSection, "cols" | "rows" | "stack">[],
  rules: StudioRules,
  groupId: string,
): { items: UnitConfig[]; index: number } {
  const source = items[index];
  if (!source || studioItemKind(source) !== "tote" || sections.length === 0) return { items, index };
  const oldGroup = source.ceilingGroup;
  const inFit = (it: UnitConfig, i: number) => i === index || (!!oldGroup && it.ceilingGroup === oldGroup);
  const first = items.findIndex(inFit);
  const lines = sections.flatMap((s, i): { cols: number; rows: number; i: number; onTop?: OnTop }[] => [
    { cols: s.cols, rows: s.rows, i },
    ...(s.stack ?? []).map((l) => ({ cols: l.cols, rows: l.rows, i, onTop: { col: l.offset, addsIn: l.heightIn } })),
  ]);
  const racks = lines.map(({ i, onTop, ...size }): UnitConfig => {
    const from = toteOptionsOf(source);
    const o = normalizeToteUnit({ ...from, ...size, ...(onTop ? { hasWheels: false, hasTop: false } : {}) }, rules);
    const { indoorDelivery, indoorDeliveryFee, ceilingGroup: _g, onTop: _t, ...rest } = source;
    return {
      ...rest,
      ...o,
      quantity: 1,
      desc: toteUnitDesc(o, onTop),
      // Bays changed, so per-bay add-ons can't carry over; doors go on every
      // rack and end panels on the two outside ends
      addons: (source.addons ?? []).filter(
        (a) =>
          a.target === "doors_on" ||
          (!onTop && a.target === "left" && i === 0) ||
          (!onTop && a.target === "right" && i === sections.length - 1),
      ),
      // One wall, one trip inside: the fee stays on the first rack only
      ...(indoorDelivery && i === 0 && !onTop ? { indoorDelivery, indoorDeliveryFee } : {}),
      ...(lines.length > 1 ? { ceilingGroup: groupId } : {}),
      ...(onTop ? { onTop } : {}),
    };
  });
  const rest = items.filter((it, i) => !inFit(it, i));
  return { items: [...rest.slice(0, first), ...racks, ...rest.slice(first)], index: first };
}

/**
 * Change a tote rack's options. Levels stacked on it follow its totes; a new
 * size, unit type or tote direction takes them off, since they were fitted to
 * the old rack.
 */
export function updateToteItem(items: UnitConfig[], index: number, patch: Partial<ToteUnitOptions>, rules: StudioRules): UnitConfig[] {
  const at = floorIndex(items, index);
  const item = items[at];
  if (!item || studioItemKind(item) !== "tote") return items;
  const o = normalizeToteUnit({ ...toteOptionsOf(item), ...patch }, rules);
  const next: UnitConfig = { ...item, ...o, addons: pruneAddons(item.addons, o.cols, o.rows), desc: toteUnitDesc(o) };
  const levels = levelsOn(items, at);
  const resized =
    o.cols !== item.cols || o.rows !== item.rows || o.unitType !== item.unitType || o.orientation !== item.orientation;
  const kept = resized
    ? []
    : levels.map((l): UnitConfig => {
        const lo = { ...toteOptionsOf(l), toteType: o.toteType, toteColor: o.toteColor, hasTotes: o.hasTotes };
        return { ...l, ...lo, desc: toteUnitDesc(lo, l.onTop) };
      });
  return [...items.slice(0, at), next, ...kept, ...items.slice(at + 1 + levels.length)];
}

/** Add-ons and paint for a rack: levels on it take its paint, and doors when every column has one. */
export function updateItemExtras(
  items: UnitConfig[],
  index: number,
  extras: Partial<Pick<UnitConfig, "addons" | "paintFrameColor" | "paintDoorColor" | "paintSidePanelColor">>,
): UnitConfig[] {
  const at = floorIndex(items, index);
  const item = items[at];
  if (!item || studioItemKind(item) !== "tote") return items;
  const last = at + levelsOn(items, at).length;
  return items.map((it, i) => {
    if (i < at || i > last) return it;
    const next = { ...it, ...extras };
    const addons = i === at ? next.addons : (next.addons ?? []).filter((a) => a.target === "doors_on");
    return { ...next, addons: pruneAddons(addons, next.cols, next.rows) };
  });
}

/** Order more or fewer of a rack; its levels come with every one. */
export function setItemQuantity(items: UnitConfig[], index: number, quantity: number): UnitConfig[] {
  const at = floorIndex(items, index);
  const last = at + levelsOn(items, at).length;
  const n = Math.max(1, Math.round(quantity) || 1);
  return items.map((it, i) => (i >= at && i <= last ? { ...it, quantity: n } : it));
}
