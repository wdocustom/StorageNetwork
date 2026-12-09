// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — framing rules that aren't span tables
//
// Every rule carries where its number came from:
//   sourced      a published source, named in `source`
//   brief        the owner's handoff brief (docs/structures/HANDOFF.md §4)
//   owner        a call the owner made where the code sets no number
//   placeholder  TODO(source): a conservative stand-in. validate.ts reports
//                every placeholder a design relies on as an error, so no plan
//                set can be sold on one.
//
// Do not change a placeholder into a "remembered" value. Replace it with the
// source text and flip its status.
//
// Client-safe: no imports.
// ═══════════════════════════════════════════════════════════════════════════

export type RuleStatus = "sourced" | "brief" | "owner" | "placeholder";

export interface Rule<T> {
  id: string;
  value: T;
  status: RuleStatus;
  /** Citation, or what's needed when a placeholder */
  source: string;
}

const SFPA_P5 = "SFPA, Maximum Spans: Southern Pine Joists & Rafters, 2013 Edition, p. 5 (Support Requirements)";

// ── Roof ───────────────────────────────────────────────────────────────

/** Ridge board instead of a ridge beam only at or above this pitch (rise per 12). */
export const RIDGE_BOARD_MIN_PITCH: Rule<number> = {
  id: "ridge-board-min-pitch",
  value: 3,
  status: "sourced",
  source: `${SFPA_P5}: "A ridge board may be substituted for a ridge beam when the roof slope equals or exceeds 3 in 12"`,
};

/** Ridge board depth: not less than the rafter's plumb cut. */
export const RIDGE_DEPTH_AT_LEAST_PLUMB_CUT: Rule<true> = {
  id: "ridge-depth-plumb-cut",
  value: true,
  status: "sourced",
  source: `${SFPA_P5}: "Ridge boards must be at least one-inch nominal in thickness and not less than the depth of the cut end of the rafter"`,
};

/** And one size deeper than the rafter. */
export const RIDGE_ONE_SIZE_DEEPER: Rule<true> = {
  id: "ridge-one-size-deeper",
  value: true,
  status: "brief",
  source: "HANDOFF.md §4 Roof",
};

/** With a ridge board, a continuous tie between the eave walls at every rafter pair. */
export const RAFTER_TIES_REQUIRED: Rule<true> = {
  id: "rafter-ties",
  value: true,
  status: "sourced",
  source: `${SFPA_P5}: "Rafters must be placed directly opposite each other, and ceiling joists must be installed parallel with rafters to provide a continuous tie between exterior walls"`,
};

/** Rafter tie size and heel-joint nailing. */
export const RAFTER_TIE: Rule<{ nominal: "2x4"; maxSpacing: number }> = {
  id: "rafter-tie-size",
  value: { nominal: "2x4", maxSpacing: 24 },
  status: "sourced",
  source: "2021 IRC R802.5.2.2 (not less than 2 × 4, at most 24 in. on center); heel nailing per Table R802.5.2(1) in rules/rafter-ties.ts",
};

/**
 * Collar ties (optional where rafter ties tie the walls): not less than 1×4
 * nominal (2×4 here), at most 4 ft on center, in the upper third of the attic
 * space, which footnote a of Table R802.5.2(2) measures from the top of the
 * walls to the bottom of the ridge.
 */
export const COLLAR_TIE: Rule<{ nominal: "2x4"; maxSpacing: number; upperFraction: number }> = {
  id: "collar-tie",
  value: { nominal: "2x4", maxSpacing: 48, upperFraction: 1 / 3 },
  status: "sourced",
  source: "2021 IRC R802.4.6 Collar ties; fastening Table R602.3(1) item 5",
};

/** Ridge straps, which R802.4.6 permits in place of collar ties. */
export const RIDGE_STRAP: Rule<{ width: number; gage: number; nailsPerRafter: number; nail: string; minEndDistance: number }> = {
  id: "ridge-strap",
  value: { width: 1.25, gage: 20, nailsPerRafter: 3, nail: '10d common (3" × 0.148")', minEndDistance: 2.375 },
  status: "sourced",
  source: "2021 IRC R802.4.6 (not less than 1-1/4\" × 20 gage, nailed to the top edge of each rafter with not fewer than three 10d common, closest nail not closer than 2-3/8\" from the rafter end)",
};

/**
 * Birdsmouth: material left above the notch, measured square to the rafter
 * edge, as a share of the rafter depth.
 */
export const HEEL_MIN_FRACTION: Rule<number> = {
  id: "heel-min-fraction",
  value: 2 / 3,
  status: "brief",
  source: "HANDOFF.md §4 Roof. RAFTER_NOTCH (the code's D/4) is stricter, so this never governs",
};

/**
 * Birdsmouth notch at the bearing, measured square to the rafter edge: at
 * most a quarter of the rafter depth, with at least 1-1/2" of bearing on
 * the plate. The seat is cut shorter than the wall is thick when the full
 * width would notch too deep.
 */
export const RAFTER_NOTCH: Rule<{ maxFraction: number; minBearing: number }> = {
  id: "rafter-notch",
  value: { maxFraction: 1 / 4, minBearing: 1.5 },
  status: "sourced",
  source: "2021 IRC R802.7.1 and Figure R802.7.1.1 (D/4 max at the bearing); R802.6 (not less than 1-1/2 in. of bearing on wood)",
};

/** Ladder (lookout) block spacing along the rake, inches. */
export const LADDER_SPACING: Rule<number> = {
  id: "ladder-spacing",
  value: 24,
  status: "owner",
  source: "Owner decision: no wider than the roof sheathing's span rating (7/16 OSB, 24/16)",
};

/**
 * Wood structural panels: the span rating each sheet we list carries, and
 * the widest joist or rafter spacing it may span as subfloor and as roof
 * sheathing (IRC Table R503.2.1.1(1)). The 5/8" and 1/2" plywood are taken
 * as 40/20 and 32/16 rated sheets, the 3/4" tongue-and-groove as 48/24.
 */
export const PANEL_SPAN: Rule<Record<"osb-7/16" | "ply-1/2" | "ply-5/8" | "ply-3/4-tg", { rating: string; floor: number; roof: number }>> = {
  id: "panel-span",
  value: {
    "osb-7/16": { rating: "24/16", floor: 16, roof: 24 },
    "ply-1/2": { rating: "32/16", floor: 16, roof: 32 },
    "ply-5/8": { rating: "40/20", floor: 20, roof: 40 },
    "ply-3/4-tg": { rating: "48/24", floor: 24, roof: 48 },
  },
  status: "placeholder",
  source:
    "TODO(source): IRC Table R503.2.1.1(1), as reproduced by building-department handouts (LA County DPW); confirm against the adopted code, its edge-support footnotes, and the span rating stamped on the sheets we list",
};

// ── Walls ──────────────────────────────────────────────────────────────

export type RoughOpeningType = "door-prehung" | "door-double" | "door-barn-sitebuilt" | "window" | "pop-door" | "cleanout" | "egg-door" | "vent";

/** Door rough openings: the MIDCO frame plus 1" wide and 1/2" tall (rules/products.ts). */
export const DOOR_ROUGH_OPENING: Rule<{ width: number; height: number }> = {
  id: "door-rough-opening",
  value: { width: 1, height: 0.5 },
  status: "sourced",
  source: "MIDCO Building Products 2026/2027 Product Catalog p. 19 (frame sizes; \"For Rough Opening height add 1/2\", for Rough Opening width add 1\"\")",
};

/** Window rough openings: the exact-size MIDCO aluminum unit plus 1/2" each way, centered. */
export const WINDOW_ROUGH_OPENING: Rule<{ width: number; top: number; bottom: number }> = {
  id: "window-rough-opening",
  value: { width: 0.5, top: 0.25, bottom: 0.25 },
  status: "owner",
  source: "Owner, relaying a MIDCO sales rep: MIDCO aluminum windows are exact unit size; frame the rough opening 1/2\" larger in width and height",
};

/**
 * Jack studs each side of an opening under a flat header in a nonbearing
 * wall. Bearing headers take NJ from IRC Table R602.7(1) (rules/headers.ts).
 */
export const JACKS_PER_SIDE: Rule<number> = {
  id: "jacks-per-side",
  value: 1,
  status: "sourced",
  source: "2021 IRC R602.7.4 (a nonbearing wall needs no load-bearing header; one jack under the flat header is beyond the minimum)",
};

/** Bearing-wall header plies and spacer for a 2×4 wall. */
export const HEADER_BUILD: Rule<{ plies: 2; spacer: "ply-15/32" }> = {
  id: "header-build",
  value: { plies: 2, spacer: "ply-15/32" },
  status: "brief",
  source: "HANDOFF.md §4 Walls (doubled 2× with 1/2\" spacer in bearing walls); 2021 IRC Table R602.3(1) item 10 lists the same built-up header and its nailing",
};

/** Bearing header sizes and jack studs: rules/headers.ts. */
export const HEADER_SPANS: Rule<"irc-r602.7(1)"> = {
  id: "header-spans",
  value: "irc-r602.7(1)",
  status: "sourced",
  source: "2021 IRC Table R602.7(1), Roof and ceiling, 30 and 50 psf ground snow",
};

/** Full-height (king) studs at each end of a header: rules/headers.ts. */
export const KING_STUDS: Rule<"irc-r602.7.5"> = {
  id: "king-studs",
  value: "irc-r602.7.5",
  status: "sourced",
  source: "2021 IRC Table R602.7.5",
};

/** Header in a nonbearing (gable) wall: one 2×4 laid flat, within the limits in rules/headers.ts. */
export const NONBEARING_HEADER: Rule<"flat"> = {
  id: "nonbearing-header",
  value: "flat",
  status: "sourced",
  source: "2021 IRC R602.7.4 (single flat 2×4 for openings up to 8 ft wide, nailing surface above within 24 in.)",
};

/** Windows this wide or wider (rough opening, inches) get a doubled sill. */
export const DOUBLE_SILL_OVER: Rule<number> = {
  id: "double-sill",
  value: 48,
  status: "owner",
  source: "Owner decision: windows with a rough opening 48\" or wider get a doubled sill",
};

/** Minimum offset between top-plate and cap-plate splices, inches. */
export const PLATE_SPLICE_OFFSET: Rule<number> = {
  id: "plate-splice-offset",
  value: 24,
  status: "sourced",
  source: "2021 IRC Table R602.3(1) item 14, double top plate splice (minimum 24\" lap splice length each side of end joint)",
};

/** Stud height limit for 2×4 bearing walls carrying a roof only, inches. */
export const STUD_HEIGHT_LIMIT: Rule<Record<"2x4" | "2x6", { bearing: { height: number; spacing: number }; nonbearing: { height: number; spacing: number } }>> = {
  id: "stud-height",
  // Inches. Bearing: "supporting a roof-ceiling assembly or a habitable
  // attic assembly, only". Heights are laterally unsupported heights
  // (footnote a: bearing walls sheathed on at least one side).
  value: {
    "2x4": { bearing: { height: 10 * 12, spacing: 24 }, nonbearing: { height: 14 * 12, spacing: 24 } },
    "2x6": { bearing: { height: 10 * 12, spacing: 24 }, nonbearing: { height: 20 * 12, spacing: 24 } },
  },
  status: "sourced",
  source: "2021 IRC Table R602.3(5), size, height and spacing of wood studs",
};

// ── Floor ──────────────────────────────────────────────────────────────

/** Mid-span blocking when the joist clear span is over this, inches. */
export const BLOCKING_OVER: Rule<number> = {
  id: "blocking-over",
  value: 96,
  status: "brief",
  source: "HANDOFF.md §4 Floor (mid-span blocking when the span is over 8 ft)",
};

/**
 * Site-built gambrel trusses: chord size, plywood gussets on both faces at
 * the heels, knees and peak, each gusset reaching `leg` along every chord
 * it joins, nailed with `nailsPerChord` per chord per face.
 */
export const GAMBREL_TRUSS: Rule<{ chord: "2x4"; gusset: "ply-15/32"; leg: number; heelLeg: number; nailsPerChord: number; nail: "8d" }> = {
  id: "gambrel-truss",
  value: { chord: "2x4", gusset: "ply-15/32", leg: 12, heelLeg: 12, nailsPerChord: 6, nail: "8d" },
  status: "placeholder",
  source:
    "TODO(source): gambrel truss chord size, gusset size and gusset nailing. The IRC has no prescriptive table for site-built trusses (R802.10.2 calls for a truss design to ANSI/TPI 1); needs an engineered truss design or a published, engineered plan",
};

/** Least slope for asphalt shingles, rise per 12 (2/12 to 4/12 also needs double underlayment). */
export const SHINGLE_MIN_SLOPE: Rule<{ min: number; doubleUnderlaymentBelow: number }> = {
  id: "shingle-min-slope",
  value: { min: 2, doubleUnderlaymentBelow: 4 },
  status: "sourced",
  source: "IRC R905.2.2: asphalt shingles only on roof slopes of 2 units vertical in 12 units horizontal or greater; slopes from 2/12 up to 4/12 need double underlayment (R905.1.1)",
};

/** Least slope for lapped, nonsoldered metal roof panels without lap sealant, rise per 12. */
export const METAL_MIN_SLOPE: Rule<number> = {
  id: "metal-min-slope",
  value: 3,
  status: "sourced",
  source: "IRC R905.10.2: the minimum slope for lapped, nonsoldered seam metal roofs without applied lap sealant is 3 units vertical in 12 units horizontal",
};

// ── Site-built doors, ramp, loft ──────────────────────────────────────

/**
 * Site-built shed doors: siding on a flat 2×4 Z-brace frame (rails top and
 * bottom, stiles, a diagonal up from the hinge side), hung in a rough
 * opening the size the buyer picks. `gap` all round and between leaves;
 * two leaves when the opening is wider than `singleLeafMax`.
 */
export const SITE_DOOR: Rule<{ gap: number; frame: "2x4"; singleLeafMax: number; hingesPerLeaf: number; nailsPerJoint: number; nail: "8d" }> = {
  id: "site-door",
  value: { gap: 0.25, frame: "2x4", singleLeafMax: 42, hingesPerLeaf: 3, nailsPerJoint: 4, nail: "8d" },
  status: "placeholder",
  source: "TODO(source): site-built shed door construction: clearance gaps, Z-brace frame, the widest single leaf, hinges per leaf and frame nailing, from a published shed door detail",
};

/**
 * Ramp: treated wedges ripped from 2× stock, `wedgeSpacing` on center,
 * falling `risePer12` per foot from a treated 2×4 ledger on the floor's rim;
 * a plywood top, its top flush with the floor inside the door.
 */
export const RAMP: Rule<{ risePer12: number; wedgeSpacing: number; ledger: "2x4"; top: "ply-23/32-tg" }> = {
  id: "ramp",
  value: { risePer12: 1, wedgeSpacing: 6, ledger: "2x4", top: "ply-23/32-tg" },
  status: "owner",
  source: "Owner decision: sloped wedges from 2× lumber every 6\", about 1\" per foot (3/4\" was also offered), plywood or OSB top, ledgered down from the opening so the ramp's top meets the floor",
};

/** Ramp fastening: ledger to the rim, wedges to the ledger, top to the wedges. */
export const RAMP_FASTENING: Rule<{ ledgerNailsPerFoot: number; wedgeNails: number; topNailSpacing: number; nail: "16d" }> = {
  id: "ramp-fastening",
  value: { ledgerNailsPerFoot: 2, wedgeNails: 2, topNailSpacing: 6, nail: "16d" },
  status: "placeholder",
  source: "TODO(source): ramp fastening: the ledger to the floor's rim, each wedge to the ledger, and the plywood top to the wedges (owner to choose)",
};

/** Loft deck edge along a gable wall: a 2×4 ledger nailed to the gable studs. */
export const LOFT_LEDGER: Rule<{ nominal: "2x4"; nailsPerStud: number }> = {
  id: "loft-ledger",
  value: { nominal: "2x4", nailsPerStud: 2 },
  status: "placeholder",
  source: "TODO(source): the ledger carrying the loft deck's edge along the gable wall, its size and its nailing to the gable studs",
};

/** Every rule, for the design-basis printout and the placeholder check. */
export const FRAMING_RULES: Rule<unknown>[] = [
  RIDGE_BOARD_MIN_PITCH,
  RIDGE_DEPTH_AT_LEAST_PLUMB_CUT,
  RIDGE_ONE_SIZE_DEEPER,
  RAFTER_TIES_REQUIRED,
  RAFTER_TIE,
  COLLAR_TIE,
  RIDGE_STRAP,
  HEEL_MIN_FRACTION,
  RAFTER_NOTCH,
  LADDER_SPACING,
  DOOR_ROUGH_OPENING,
  WINDOW_ROUGH_OPENING,
  JACKS_PER_SIDE,
  HEADER_BUILD,
  HEADER_SPANS,
  KING_STUDS,
  NONBEARING_HEADER,
  DOUBLE_SILL_OVER,
  PLATE_SPLICE_OFFSET,
  STUD_HEIGHT_LIMIT,
  BLOCKING_OVER,
  GAMBREL_TRUSS,
  SHINGLE_MIN_SLOPE,
  METAL_MIN_SLOPE,
  SITE_DOOR,
  RAMP,
  RAMP_FASTENING,
  LOFT_LEDGER,
];
