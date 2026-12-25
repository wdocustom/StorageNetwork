"use server";

// ═══════════════════════════════════════════════════════════════════════════
// BLACK BOX — Server-side calculator (proprietary math never leaves server)
// ═══════════════════════════════════════════════════════════════════════════

export type ToteModel = "HDX" | "GM";
export type ToteColor = "black" | "clear";
export type UnitType = "standard" | "mini";
export type Orientation = "standard" | "sideways";

import type { InstallerPricing, SectionAddon, AddonPricing } from "@/types/viewModels";
import { MINI, miniFrameHeight } from "@/lib/mini-rack";
import { moduleColumnEdges, seamWidthIn } from "@/lib/module-split";
import { CEILING_CLEARANCE_IN, ceilingProfile, fitUnderCeiling, fitUnderPeak, type CeilingSection, type SlopedWall } from "@/lib/sloped-ceiling";
import { PLATFORM_BESTSELLER_DEFAULTS, PLATFORM_SHELVING_DEFAULTS, ADDON_PLATFORM_DEFAULTS } from "@/lib/server/pricing-constants";

interface CalculateBuildInput {
  wallWidth?: number;
  wallHeight?: number;
  cols?: number;
  rows?: number;
  toteModel: ToteModel;
  toteColor?: ToteColor; // Only applies to HDX standard units
  unitType?: UnitType;
  orientation?: Orientation; // Only applies to standard units
  addOns: {
    totes: boolean;
    wheels: boolean;
    top: boolean;
  };
  mode: "wallFit" | "manual";
  /** Optional installer pricing overrides (Pro feature) */
  installerPricing?: InstallerPricing;
  /** Per-section addons (Organizer Customization) */
  sectionAddons?: SectionAddon[];
}

interface BuildResult {
  success: true;
  cols: number;
  rows: number;
  price: number;
  addonPrice: number;
  dimensions: { totalW: number; totalH: number; depth: number };
  config: {
    toteModel: ToteModel;
    toteColor: ToteColor;
    unitType: UnitType;
    orientation: Orientation;
    hasTotes: boolean;
    hasWheels: boolean;
    hasTop: boolean;
    slots: number;
    topSheets: number;
  };
}

interface BuildError {
  success: false;
  error: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// UNIT TYPE DIMENSION CONFIGS — Easily extendable for future sizes
// ═══════════════════════════════════════════════════════════════════════════

interface UnitDimensionConfig {
  // Slot/bay dimensions
  slotWidth: number;           // Width of each tote slot
  verticalSpacing: number;     // Rail-to-rail (center-to-center) vertical spacing
  firstRailHeight: number;     // Height of first rail from bottom plate
  depth: number;               // Rail length / unit depth

  // Structure dimensions
  postWidth: number;           // Post narrow face (gap between bays)
  postDepth: number;           // Post wide face
  plateHeight: number;         // Bottom/top plate thickness
  topGap: number;              // Gap above top rail to top plate

  // Rail dimensions
  railWidth: number;           // Width of plywood rail strips
  railThickness: number;       // Thickness of plywood rails

  // Tote dimensions
  toteWidth: number;           // Tote width (for mini, single size)
  toteHeight: number;          // Tote body height
  toteDepth: number;           // Tote depth

  // Structure type
  hasTopPlate: boolean;        // Whether unit has 2x4 top plate
  topIsMandatory: boolean;     // Whether plywood top is mandatory

  // Pricing
  pricePerSlot: number;
  pricePerTote: number;
  priceWheels: number;
  pricePlywoodSheet: number;
}

// ── Tote Pricing Constants ────────────────────────────────────────────────
const STANDARD_TOTE_BLACK_PRICE = 12;    // HDX Black/Yellow totes
const STANDARD_TOTE_CLEAR_PRICE = 20;    // HDX Clear/Yellow totes (+$8)

// ── Standard Unit (27 Gallon Totes) ──────────────────────────────────────
const STANDARD_CONFIG: UnitDimensionConfig = {
  slotWidth: 0,                // Calculated from tote model (HDX/GM)
  verticalSpacing: 16,         // 16" center-to-center between tiers
  firstRailHeight: 13,         // ~13" from bottom plate (allows tote body to hang)
  depth: 30,                   // 30" deep

  postWidth: 1.5,              // 2x4 narrow face
  postDepth: 3.5,              // 2x4 wide face
  plateHeight: 1.5,            // 2x4 flat
  topGap: 2.5,                 // Gap above top rail

  railWidth: 1.875,            // 1-7/8" plywood strips
  railThickness: 0.75,         // 3/4" plywood

  toteWidth: 0,                // Set by tote model
  toteHeight: 11,              // Body height
  toteDepth: 28.6,             // Slightly less than unit depth

  hasTopPlate: true,
  topIsMandatory: false,

  pricePerSlot: 30,
  pricePerTote: 12,            // Base price (black), clear uses STANDARD_TOTE_CLEAR_PRICE
  priceWheels: 65,
  pricePlywoodSheet: 95,
};

// ── Standard Unit SIDEWAYS Orientation (27 Gallon Totes rotated 90°) ─────
// Plywood-strip racks: totes placed sideways, width 30.25", depth 20".
// (2×4-rail sideways slots follow the tote brand — rails2x4Bay.)
const SIDEWAYS_CONFIG: UnitDimensionConfig = {
  slotWidth: 30.25,              // Tote placed sideways (30.25" wide slot)
  verticalSpacing: 16,           // Same vertical spacing as standard
  firstRailHeight: 13,           // Same as standard
  depth: 20,                     // Reduced depth (tote width becomes depth)

  postWidth: 1.5,                // 2x4 narrow face (same)
  postDepth: 3.5,                // 2x4 wide face
  plateHeight: 1.5,              // 2x4 flat
  topGap: 2.5,                   // Same as standard

  railWidth: 1.875,              // Same plywood strips
  railThickness: 0.75,           // 3/4" plywood

  toteWidth: 0,                  // Set by tote model (but oriented sideways)
  toteHeight: 11,                // Body height (same)
  toteDepth: 28.6,               // Tote depth (same physical tote)

  hasTopPlate: true,
  topIsMandatory: false,

  // Same pricing as standard (for now)
  pricePerSlot: 30,
  pricePerTote: 12,
  priceWheels: 65,
  pricePlywoodSheet: 95,
};

// ── Mini Unit (6.5 Quart Totes) ──────────────────────────────────────────
const MINI_CONFIG: UnitDimensionConfig = {
  // Measured from a built rack — @/lib/mini-rack is the source of truth
  slotWidth: MINI.opening,          // 8-1/4" between uprights
  verticalSpacing: MINI.railPitch,  // 6-1/2" rail top to rail top
  firstRailHeight: MINI.firstRailTop, // top of first rail 5-3/4" from bottom of upright
  depth: MINI.depth,                // 12-3/4" deep

  postWidth: MINI.postW,            // 2×3 narrow face
  postDepth: MINI.postD,            // 2×3 wide face
  plateHeight: MINI.plateH,         // 2×3 plates, top and bottom
  topGap: MINI.aboveTopRail,        // 2-1/2" above the top rail to the top plate

  railWidth: MINI.railH,            // 3/4" plywood ripped to 1-1/4"
  railThickness: MINI.railT,        // 3/4" plywood

  toteWidth: MINI.tote.width,       // HDX 6.5 qt: 8" lid
  toteHeight: MINI.tote.height,     // 6-1/4" tall
  toteDepth: MINI.tote.length,      // 12-3/4"

  hasTopPlate: true,                // 2×3 top plates
  topIsMandatory: true,        // Always has plywood top

  pricePerSlot: 15,            // Lower price for mini
  pricePerTote: 4,             // 6.5qt totes are cheaper
  priceWheels: 40,             // Slightly cheaper wheels
  pricePlywoodSheet: 95,       // Same plywood price
};

// ── 2x4 Rail Construction Mode ──────────────────────────────────────────
// Uses ripped 2x4s (1-3/4") instead of plywood strips for rails.
// Fixed rail positions, 21" universal openings, max 6 rows.
// 6 rails per 2x4x8' piece (ripped in half → 2 strips × 3 cuts at 30" depth).
const RAILS_2X4_CONFIG: UnitDimensionConfig = {
  slotWidth: 21,                 // 21" universal upright opening (sideways: rails2x4Bay by brand)
  verticalSpacing: RAIL_2X4_PITCH,       // 16" between consecutive rail tops
  firstRailHeight: RAIL_2X4_FIRST_TOP,   // Top of first rail from bottom of upright = 14"
  depth: 30,                     // 30" deep (same as standard)

  postWidth: 1.5,                // 2x4 narrow face
  postDepth: 3.5,                // 2x4 wide face
  plateHeight: 1.5,              // 2x4 flat (bottom plate)
  topGap: RAIL_2X4_ABOVE_TOP,    // 2-1/2" (minimum) above the top rail's top edge to top of upright

  railWidth: 1.5,                // 1-1/2" wide (ripped 2x4, narrow face showing)
  railThickness: RAIL_2X4_H,     // 1-9/16" tall (half a 2x4 less the kerf)

  toteWidth: 0,                  // N/A — universal frame
  toteHeight: 0,                 // N/A
  toteDepth: 0,                  // N/A

  hasTopPlate: true,             // Has both top and bottom 2x4 plates
  topIsMandatory: false,         // No plywood top by default

  pricePerSlot: 30,              // Same slot pricing as standard
  pricePerTote: 0,               // No totes
  priceWheels: 65,               // Same wheel pricing
  pricePlywoodSheet: 95,         // Same plywood top pricing
};

// Rail heights and upright lengths: @/lib/rails2x4 (shared with the engine).
const RAILS_2X4_MAX_ROWS = RAIL_2X4_MAX_ROWS;

// ── Config getter ────────────────────────────────────────────────────────
function getUnitConfig(unitType: UnitType, orientation: Orientation = "standard", use2x4Rails = false, model?: ToteModel): UnitDimensionConfig {
  if (use2x4Rails) {
    // Sideways = shallower (20" instead of 30") with wider slots that follow
    // the tote brand: 30-1/4" HDX-size, 32" Greenmade-size (@/lib/rails2x4)
    if (orientation === "sideways") return { ...RAILS_2X4_CONFIG, depth: 20, slotWidth: rails2x4Bay(true, model) };
    return RAILS_2X4_CONFIG;
  }
  if (unitType === "mini") return MINI_CONFIG;
  // Standard unit: check orientation
  return orientation === "sideways" ? SIDEWAYS_CONFIG : STANDARD_CONFIG;
}

// ── Mini Unit Constraints ────────────────────────────────────────────────
const MINI_MAX_TIERS = 4;        // Max 4 tiers to prevent tipping
const MINI_MAX_WIDTH = 96;       // Max 96" (8 ft) total width

// ── Wheel Height ─────────────────────────────────────────────────────────
const WHEEL_HEIGHT = 2.75;       // Industrial caster height for calculations
const PLYWOOD_TOP_HEIGHT = 0.75; // Optional top on standard units sits above the frame
const WALL_FIT_MAX_ROWS = 20;    // Same cap as sizing a unit by hand

// ── Proprietary constants (legacy, kept for reference) ───────────────────
const OPENING_HDX = 19.75;
const OPENING_GM = 20.75;

function getOpening(model: ToteModel, unitType: UnitType, orientation: Orientation = "standard", use2x4Rails = false): number {
  if (use2x4Rails) {
    // Sideways 2x4: wider slots that follow the tote brand (@/lib/rails2x4)
    if (orientation === "sideways") return rails2x4Bay(true, model);
    return RAILS_2X4_CONFIG.slotWidth; // 21" universal
  }
  if (unitType === "mini") {
    return MINI_CONFIG.slotWidth;
  }
  // Sideways orientation uses fixed 30.25" slot width
  if (orientation === "sideways") {
    return SIDEWAYS_CONFIG.slotWidth;
  }
  return model === "HDX" ? OPENING_HDX : OPENING_GM;
}

/** Outside width as built: modules are their own frames, so uprights double up where two meet. */
function unitWidth(config: UnitDimensionConfig, opening: number, cols: number, orientation: Orientation): number {
  return cols * opening + (cols + 1) * config.postWidth + seamWidthIn(cols, orientation);
}

/** Height of a unit without wheels. Differs by construction type. */
function unitFrameHeight(config: UnitDimensionConfig, unitType: UnitType, use2x4Rails: boolean, rows: number): number {
  if (use2x4Rails) {
    // 2x4 rail mode: bottom plate + upright + top plate. Upright = top rail
    // + 2-1/2" (1–5 high) or a full 8' board (6 high).
    // Example: 4×2 = 1.5 + 31-1/2 + 1.5 = 34-1/2" total
    return config.plateHeight * 2 + upright2x4Length(rows);
  }
  if (unitType === "mini") {
    // Mini: 2×3 bottom plate + upright (top rail + 2-1/2") + 2×3 top plate + 3/4" plywood top
    return miniFrameHeight(rows) + 0.75;
  }
  // Standard: bottom plate + top plate + rails + top gap
  return rows * config.verticalSpacing + config.plateHeight * 2 + config.topGap;
}

/** What stands on or under the frame: wheels, and a standard unit's optional plywood top. */
function aboveFrameHeight(unitType: UnitType, use2x4Rails: boolean, wheels: boolean, top: boolean): number {
  // A mini's top is already in its frame height
  const separateTop = top && (unitType !== "mini" || use2x4Rails);
  return (wheels ? WHEEL_HEIGHT : 0) + (separateTop ? PLYWOOD_TOP_HEIGHT : 0);
}

function maxRowsFor(unitType: UnitType, use2x4Rails: boolean, standardMax: number): number {
  if (use2x4Rails) return RAILS_2X4_MAX_ROWS;
  return unitType === "mini" ? MINI_MAX_TIERS : standardMax;
}

export async function calculateBuild(
  input: CalculateBuildInput
): Promise<BuildResult | BuildError> {
  const { toteModel, addOns, mode } = input;
  const unitType: UnitType = input.unitType ?? "standard";
  const use2x4Rails = input.installerPricing?.use_2x4_rails === true;
  // Orientation applies to standard units and 2x4 rail mode (sideways = wider slots, shallower depth)
  const orientation: Orientation = unitType === "standard" ? (input.orientation ?? "standard") : "standard";
  // Tote color only applies to HDX standard units with totes included
  const toteColor: ToteColor = (toteModel === "HDX" && unitType === "standard" && addOns.totes)
    ? (input.toteColor ?? "black")
    : "black";
  const config = getUnitConfig(unitType, orientation, use2x4Rails, toteModel);
  const opening = getOpening(toteModel, unitType, orientation, use2x4Rails);

  const effectiveAddOns = addOns;

  let cols: number;
  let rows: number;

  if (mode === "wallFit") {
    const { wallWidth, wallHeight } = input;
    if (!wallWidth || !wallHeight || wallWidth <= 0 || wallHeight <= 0) {
      return { success: false, error: "Valid wall dimensions are required." };
    }
    // For Mini units, cap the effective wall width at MINI_MAX_WIDTH (96")
    const effectiveWallWidth = (unitType === "mini" && !use2x4Rails)
      ? Math.min(wallWidth, MINI_MAX_WIDTH)
      : wallWidth;

    // Wall fit calculation using config values
    cols = 0;
    while (unitWidth(config, opening, cols + 1, orientation) <= effectiveWallWidth) cols++;

    // As many rows as stand under the wall height at the size the rack is
    // actually built (frame, wheels and plywood top), with room to spare above
    const extraH = aboveFrameHeight(unitType, use2x4Rails, effectiveAddOns.wheels, effectiveAddOns.top) + CEILING_CLEARANCE_IN;
    const maxRows = maxRowsFor(unitType, use2x4Rails, WALL_FIT_MAX_ROWS);
    rows = 0;
    while (rows < maxRows && unitFrameHeight(config, unitType, use2x4Rails, rows + 1) + extraH <= wallHeight) rows++;

    if (cols < 1 || rows < 1) return { success: false, error: "That wall is too small for even one tote." };
  } else {
    cols = input.cols ?? 1;
    rows = input.rows ?? 1;
    if (cols < 1) cols = 1;
    if (cols > 20) cols = 20;
    if (rows < 1) rows = 1;
    if (rows > 20) rows = 20;

    // Apply max tier constraints
    if (use2x4Rails && rows > RAILS_2X4_MAX_ROWS) {
      rows = RAILS_2X4_MAX_ROWS;
    } else if (unitType === "mini" && !use2x4Rails && rows > MINI_MAX_TIERS) {
      rows = MINI_MAX_TIERS;
    }
  }

  // ── Dimensions ─────────────────────────────────────────────────────────
  const totalW = unitWidth(config, opening, cols, orientation);
  // Total height includes wheel height if wheels are selected
  const frameH = unitFrameHeight(config, unitType, use2x4Rails, rows);
  const totalH = effectiveAddOns.wheels ? frameH + WHEEL_HEIGHT : frameH;

  // ── Pricing ────────────────────────────────────────────────────────────
  // Apply installer pricing overrides if provided (Pro feature)
  const ip = input.installerPricing;
  const slots = cols * rows;
  const baseSlotPrice = unitType === "mini"
    ? (ip?.mini_slot ?? config.pricePerSlot)
    : (ip?.standard_slot ?? config.pricePerSlot);
  // Volume/quantity discount tiers override the per-slot rate within their matched range;
  // slot counts outside any enabled tier (including above the top tier's max) use the base rate.
  const matchedTier = ip?.slot_volume_discount_config?.enabled
    ? ip.slot_volume_discount_config.tiers.find((t) => slots >= t.min_slots && slots <= t.max_slots)
    : undefined;
  const effectiveSlotPrice = matchedTier?.price_per_slot ?? baseSlotPrice;
  const effectiveWheelsPrice = unitType === "mini"
    ? (ip?.mini_wheels ?? config.priceWheels)
    : (ip?.standard_wheels ?? config.priceWheels);
  const effectiveTopPrice = ip?.plywood_top ?? config.pricePlywoodSheet;

  let price = slots * effectiveSlotPrice;
  if (effectiveAddOns.totes) {
    let totePrice: number;
    if (toteModel === "HDX" && unitType === "standard" && toteColor === "clear") {
      totePrice = ip?.standard_tote_clear ?? STANDARD_TOTE_CLEAR_PRICE;
    } else if (unitType === "mini") {
      totePrice = ip?.mini_tote ?? config.pricePerTote;
    } else {
      totePrice = ip?.standard_tote ?? config.pricePerTote;
    }
    price += slots * totePrice;
  }
  if (effectiveAddOns.wheels) price += effectiveWheelsPrice;

  // Plywood top calculation
  let topSheets = 0;
  // Priced on the width without doubled uprights, so prices don't move with them
  const topW = totalW - seamWidthIn(cols, orientation);
  const effectiveHasTop = config.topIsMandatory || effectiveAddOns.top;

  if (effectiveHasTop) {
    if (unitType === "mini") {
      // Mini: calculate plywood for top + rails
      // Top: totalW x depth
      // Rails: 1" x depth for each rail (2 rails per bay per tier)
      const topSqFt = (topW * config.depth) / 144;
      const railSqFt = (config.railWidth * config.depth * cols * rows * 2) / 144;
      const totalSqFt = topSqFt + railSqFt;
      // 4x8 sheet = 32 sq ft
      topSheets = Math.ceil(totalSqFt / 32);
    } else {
      // Standard: simple sheet calculation
      if (topW > 192) topSheets = 3;
      else if (topW > 96) topSheets = 2;
      else topSheets = 1;
    }
    price += topSheets * effectiveTopPrice;
  }

  // ── Section Addon Pricing (Organizer Customization) ──────────────────
  let addonPrice = 0;
  const sectionAddons = input.sectionAddons ?? [];
  if (sectionAddons.length > 0) {
    const ap = ip?.addon_pricing;
    const doorPrice = ap?.plywood_door ?? ADDON_PLATFORM_DEFAULTS.plywood_door;
    const sidePanelPrice = ap?.side_panel ?? ADDON_PLATFORM_DEFAULTS.side_panel;
    const railRemovalPrice = ap?.rail_removal ?? ADDON_PLATFORM_DEFAULTS.rail_removal;
    const shelfPrice = ap?.shelf ?? ADDON_PLATFORM_DEFAULTS.shelf;

    for (const addon of sectionAddons) {
      switch (addon.type) {
        case "plywood_door":
          // "doors_on" = all columns get a door (retail-facing: total price for on/off)
          if (addon.target === "doors_on") {
            addonPrice += doorPrice * cols;
          } else {
            addonPrice += doorPrice;
          }
          break;
        case "side_panel":
          addonPrice += sidePanelPrice;
          break;
        case "hinge_concealed":
          // Concealed hinges are included in door price for retail customers
          // Only charge separately if added individually
          addonPrice += ap?.concealed_hinge_pair ?? ADDON_PLATFORM_DEFAULTS.concealed_hinge_pair;
          break;
        case "rail_removed":
          addonPrice += railRemovalPrice;
          break;
        case "shelf":
          addonPrice += shelfPrice;
          break;
      }
    }
  }
  price += addonPrice;

  return {
    success: true,
    cols,
    rows,
    price,
    addonPrice,
    dimensions: { totalW, totalH, depth: config.depth },
    config: {
      toteModel,
      toteColor,
      unitType,
      orientation,
      hasTotes: effectiveAddOns.totes,
      hasWheels: effectiveAddOns.wheels,
      hasTop: effectiveHasTop,
      slots,
      topSheets,
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Sloped ceilings — a row of racks that steps down with the ceiling
// ═══════════════════════════════════════════════════════════════════════════

const SLOPED_MAX_COLS = 12;      // Per rack, same as the design studio
const SLOPED_MAX_ROWS = 10;

/**
 * Racks that fit under a sloped ceiling, left to right as you face the wall.
 * Under a peak it's one rack with levels stacked on it (CeilingSection.stack).
 * Sizes only: each one is priced as a normal unit with calculateBuild.
 */
export async function fitSlopedCeiling(input: {
  wall: SlopedWall;
  toteModel: ToteModel;
  unitType?: UnitType;
  orientation?: Orientation;
  hasWheels: boolean;
  hasTop: boolean;
  use2x4Rails?: boolean;
}): Promise<{ success: true; sections: CeilingSection[] } | BuildError> {
  const profile = ceilingProfile(input.wall);
  if ("error" in profile) return { success: false, error: profile.error };

  const unitType: UnitType = input.unitType ?? "standard";
  const use2x4Rails = input.use2x4Rails === true;
  const orientation: Orientation = unitType === "standard" ? (input.orientation ?? "standard") : "standard";
  const config = getUnitConfig(unitType, orientation, use2x4Rails, input.toteModel);
  const opening = getOpening(input.toteModel, unitType, orientation, use2x4Rails);
  const mini = unitType === "mini" && !use2x4Rails;
  const extraH = aboveFrameHeight(unitType, use2x4Rails, input.hasWheels, input.hasTop);

  const maxCols = mini ? Math.floor((MINI_MAX_WIDTH - config.postWidth) / (opening + config.postWidth)) : SLOPED_MAX_COLS;
  const maxRows = maxRowsFor(unitType, use2x4Rails, SLOPED_MAX_ROWS);
  const row = () => fitUnderCeiling(profile.points, {
    maxCols,
    maxRows,
    widthOf: (cols) => unitWidth(config, opening, cols, orientation),
    heightOf: (rows) => unitFrameHeight(config, unitType, use2x4Rails, rows) + extraH,
  });

  let sections: CeilingSection[];
  if (input.wall.shape === "peak") {
    // One rack with levels stacked toward the peak, every column lined up.
    // Casters and a worktop go on the bottom rack.
    const tall = !mini && !use2x4Rails;
    const rack = fitUnderPeak(profile.points, {
      maxCols,
      // A 2×4-rail rack stops at 6 because its uprights are one 8' board;
      // levels stacked on it bring their own
      maxRows: mini ? maxRows : SLOPED_MAX_ROWS,
      maxBaseRows: maxRows,
      maxLevelRows: Math.min(maxRows, RAILS_2X4_MAX_ROWS),
      columnsOf: (cols) => moduleColumnEdges(cols, orientation, opening, config.postWidth),
      // Over 6 high a plywood-rail rack is built in two frames, each with its own plates
      heightOf: (rows) => unitFrameHeight(config, unitType, use2x4Rails, rows) + (tall && rows > RAILS_2X4_MAX_ROWS ? 0.5 : 0) + extraH,
      // A stacked frame is exactly its uprights and plates
      levelHeightOf: (rows) => (tall ? rows * config.verticalSpacing + config.plateHeight * 2 : unitFrameHeight(config, unitType, use2x4Rails, rows)),
      topIn: 0,
    });
    sections = rack ? [rack] : [];
    // On a wall wider than the widest rack, a row of racks can hold more
    const widest = moduleColumnEdges(maxCols, orientation, opening, config.postWidth)[maxCols - 1].right;
    if (!rack || input.wall.widthIn > widest) {
      const totes = (s: CeilingSection[]) =>
        s.reduce((n, r) => n + r.cols * r.rows + (r.stack ?? []).reduce((m, l) => m + l.cols * l.rows, 0), 0);
      const side = row();
      if (totes(side) > totes(sections)) sections = side;
    }
  } else sections = row();
  if (sections.length === 0) return { success: false, error: "That space is too low or narrow for a rack." };
  return { success: true, sections };
}

// ═══════════════════════════════════════════════════════════════════════════
// Bestseller Presets — imported from shared lib (safe for client import)
// ═══════════════════════════════════════════════════════════════════════════
import { BESTSELLER_PRESETS } from "@/lib/presets";
export type { PresetSubUnit, BestsellerPreset } from "@/lib/presets";

import { SHELVING_CONFIGS } from "@/lib/shelving";
export type { ShelvingConfig, ShelvingWidth, ShelvingHeight } from "@/lib/shelving";

export interface CompoundBuildResult {
  success: true;
  presetId: string;
  presetName: string;
  totalPrice: number;
  subUnits: {
    cols: number;
    rows: number;
    price: number;
    totalW: number;
    totalH: number;
    depth: number;
    slots: number;
  }[];
  /** Combined width of all sub-units placed side-by-side */
  combinedW: number;
  /** Height of the tallest sub-unit */
  maxH: number;
  depth: number;
  totalSlots: number;
}

export interface CompoundBuildError {
  success: false;
  error: string;
}

/**
 * Calculate pricing and dimensions for a compound bestseller preset.
 * Runs calculateBuild for each sub-unit and aggregates.
 */
export async function calculateCompoundBuild(input: {
  presetId: string;
  hasTotes: boolean;
  installerPricing?: InstallerPricing;
}): Promise<CompoundBuildResult | CompoundBuildError> {
  const preset = BESTSELLER_PRESETS.find((p) => p.id === input.presetId);
  if (!preset) {
    return { success: false, error: "Unknown preset." };
  }

  // Installer-level totes_disabled always wins — no totes regardless of preset
  // Then: preset.totesAreMandatory forces totes ON (e.g. Track Norris drawer slides)
  // Then: preset.totesDisabled forces totes OFF (frame-only presets)
  // Otherwise: use the customer's choice
  const installerTotesOff = input.installerPricing?.totes_disabled === true;
  const hasTotes = installerTotesOff ? false : preset.totesAreMandatory ? true : preset.totesDisabled ? false : input.hasTotes;

  // Still calculate each sub-unit for dimensions/slots (pricing may be overridden)
  const subUnits: CompoundBuildResult["subUnits"] = [];
  let combinedW = 0;
  let maxH = 0;
  let depth = 0;
  let totalSlots = 0;

  for (const unit of preset.units) {
    const result = await calculateBuild({
      cols: unit.cols,
      rows: unit.rows,
      toteModel: preset.toteModel,
      toteColor: preset.toteColor,
      unitType: preset.unitType,
      orientation: preset.orientation,
      addOns: {
        totes: hasTotes,
        wheels: unit.hasWheels,
        top: unit.hasTop,
      },
      mode: "manual",
      installerPricing: input.installerPricing,
    });

    if (!result.success) {
      return { success: false, error: "Calculation failed for sub-unit." };
    }

    subUnits.push({
      cols: result.cols,
      rows: result.rows,
      price: result.price,
      totalW: result.dimensions.totalW,
      totalH: result.dimensions.totalH,
      depth: result.dimensions.depth,
      slots: result.config.slots,
    });

    combinedW += result.dimensions.totalW;
    maxH = Math.max(maxH, result.dimensions.totalH);
    depth = Math.max(depth, result.dimensions.depth);
    totalSlots += result.config.slots;
  }

  // ── Pricing ──────────────────────────────────────────────────────────
  // Always dynamically calculated from the installer's rates (or platform
  // defaults when no custom pricing is set).  Fixed marketing prices on the
  // preset definition (basePrice / withTotesPrice) are no longer used for
  // customer-facing pricing — every installer gets their own price.
  //
  // Priority:
  //   1. Per-bestseller total-price override (installer set a flat price for
  //      this specific preset, WITH totes included).  If customer toggles
  //      totes off, we subtract the tote cost at the installer's tote rate.
  //   2. Dynamic sum of sub-unit prices (slot × rate + plywood + wheels +
  //      totes if selected).
  //
  // Totes are always priced using the installer's tote rate (or platform
  // default) so the customer sees a consistent per-tote cost.

  const ip = input.installerPricing;
  const bestsellerKey = `bestseller_${preset.id.replace(/-/g, "_")}` as keyof InstallerPricing;
  const installerOverride = ip?.[bestsellerKey] as number | undefined;
  // Fallback: platform default bestseller price (e.g., $950 for Indiana Joe)
  const platformDefault = PLATFORM_BESTSELLER_DEFAULTS[bestsellerKey];
  // Installer override takes priority, then platform default, then dynamic calc
  const bestsellerOverride = (installerOverride !== undefined && installerOverride !== null)
    ? installerOverride
    : platformDefault;

  // Calculate what the tote add-on costs (used by both paths)
  const effectiveTotePrice =
    preset.toteColor === "clear" && preset.toteModel === "HDX" && preset.unitType === "standard"
      ? (ip?.standard_tote_clear ?? STANDARD_TOTE_CLEAR_PRICE)
      : preset.unitType === "mini"
        ? (ip?.mini_tote ?? MINI_CONFIG.pricePerTote)
        : (ip?.standard_tote ?? STANDARD_CONFIG.pricePerTote);

  let totalPrice: number;

  if (bestsellerOverride !== undefined && bestsellerOverride !== null) {
    // Path 1: Bestseller total price — installer override or platform default.
    // When customer toggles totes OFF → subtract tote cost at installer's rate.
    // BUT: for totesDisabled presets, the default price already excludes totes,
    // so don't subtract again.
    totalPrice = bestsellerOverride;
    if (!hasTotes && !preset.totesDisabled) {
      totalPrice -= totalSlots * effectiveTotePrice;
    }
  } else {
    // Path 2: No bestseller override and no platform default — dynamically
    // calculate from sub-units.  Sub-unit prices include totes when hasTotes
    // is true.
    totalPrice = subUnits.reduce((sum, su) => sum + su.price, 0);
  }

  return {
    success: true,
    presetId: preset.id,
    presetName: preset.name,
    totalPrice,
    subUnits,
    combinedW,
    maxH,
    depth,
    totalSlots,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Open Shelving Unit Calculator
// ═══════════════════════════════════════════════════════════════════════════

export interface ShelvingBuildResult {
  success: true;
  configId: string;
  label: string;
  price: number;
  widthIn: number;
  frameH: number;
  depth: number;
  shelves: number;
}

export interface ShelvingBuildError {
  success: false;
  error: string;
}

/**
 * Calculate pricing for an open shelving unit.
 * Uses installer override if set, otherwise falls back to the platform default.
 */
export async function calculateShelvingUnit(input: {
  configId: string;
  installerPricing?: InstallerPricing;
}): Promise<ShelvingBuildResult | ShelvingBuildError> {
  const config = SHELVING_CONFIGS.find((c) => c.id === input.configId);
  if (!config) {
    return { success: false, error: "Unknown shelving configuration." };
  }

  // Pricing key: shelving_<id_with_underscores> e.g. "shelving_shelf_4ft_short"
  const pricingKey = `shelving_${config.id.replace(/-/g, "_")}` as keyof InstallerPricing;
  const installerOverride = input.installerPricing?.[pricingKey] as number | undefined;
  const pricingKeyForDefault = `shelving_${config.id.replace(/-/g, "_")}`;
  const platformDefault = PLATFORM_SHELVING_DEFAULTS[pricingKeyForDefault] ?? 0;
  const price = (installerOverride !== undefined && installerOverride !== null)
    ? installerOverride
    : platformDefault;

  return {
    success: true,
    configId: config.id,
    label: config.label,
    price,
    widthIn: config.widthIn,
    frameH: config.frameH,
    depth: config.depth,
    shelves: config.shelves,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Overhead Ceiling Storage Calculator
// ═══════════════════════════════════════════════════════════════════════════

import {
  calculateOverheadStorage as calcOverhead,
  type OverheadStorageConfig,
  type OverheadStorageResult,
  type OverheadToteType,
} from "@/lib/overhead-storage";
import { RAIL_2X4_ABOVE_TOP, RAIL_2X4_FIRST_TOP, RAIL_2X4_H, RAIL_2X4_MAX_ROWS, RAIL_2X4_PITCH, rails2x4Bay, upright2x4Length } from "@/lib/rails2x4";

export type { OverheadStorageConfig, OverheadStorageResult, OverheadToteType };

export async function calculateOverheadStorageUnit(input: {
  config: OverheadStorageConfig;
  installerPricing?: InstallerPricing;
}): Promise<{ success: true; result: OverheadStorageResult } | { success: false; error: string }> {
  try {
    const { PLATFORM_OVERHEAD_DEFAULTS: ohDefaults, OVERHEAD_BASE_PRICE_PER_SLOT: ohSlotPrice, PLATFORM_DEFAULTS: pd } = await import("@/lib/server/pricing-constants");
    const result = calcOverhead(input.config, input.installerPricing as Record<string, number | boolean | undefined>, ohDefaults, ohSlotPrice, pd.standard_tote);
    return { success: true, result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Calculation failed" };
  }
}
