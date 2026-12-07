// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — framing rules that aren't span tables
//
// Every rule carries where its number came from:
//   sourced      a published source, named in `source`
//   brief        the owner's handoff brief (docs/structures/HANDOFF.md §4)
//   placeholder  TODO(source): a conservative stand-in. validate.ts reports
//                every placeholder a design relies on as an error, so no plan
//                set can be sold on one.
//
// Do not change a placeholder into a "remembered" value. Replace it with the
// source text and flip its status.
//
// Client-safe: no imports.
// ═══════════════════════════════════════════════════════════════════════════

export type RuleStatus = "sourced" | "brief" | "placeholder";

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
export const RAFTER_TIE: Rule<{ nominal: "2x4"; everyPair: true }> = {
  id: "rafter-tie-size",
  value: { nominal: "2x4", everyPair: true },
  status: "placeholder",
  source: "TODO(source): rafter tie size, spacing and heel-joint nailing (IRC R802.5.2 and its table)",
};

/** Collar ties: size, max spacing (in), and that they sit in the upper third of the rise. */
export const COLLAR_TIE: Rule<{ nominal: "2x4"; maxSpacing: number; upperFraction: number }> = {
  id: "collar-tie",
  value: { nominal: "2x4", maxSpacing: 48, upperFraction: 1 / 3 },
  status: "placeholder",
  source: "TODO(source): collar tie size and spacing (IRC R802.4.6); upper third is from HANDOFF.md §4",
};

/**
 * Birdsmouth: material left above the notch, measured square to the rafter
 * edge, as a share of the rafter depth.
 */
export const HEEL_MIN_FRACTION: Rule<number> = {
  id: "heel-min-fraction",
  value: 2 / 3,
  status: "brief",
  source: "HANDOFF.md §4 Roof. TODO(source): confirm against IRC R802.7.1 end-notch limit",
};

/** Ladder (lookout) block spacing along the rake, inches. */
export const LADDER_SPACING: Rule<number> = {
  id: "ladder-spacing",
  value: 24,
  status: "placeholder",
  source: "TODO(source): rake overhang framing (lookout spacing and maximum rake overhang)",
};

// ── Walls ──────────────────────────────────────────────────────────────

export type RoughOpeningType = "door-prehung" | "door-double" | "window";

/** Rough opening = unit + allowance. Inches. */
export const ROUGH_OPENING: Rule<Record<RoughOpeningType, { width: number; top: number; bottom: number }>> = {
  id: "rough-opening",
  value: {
    "door-prehung": { width: 2, top: 2, bottom: 0 },
    "door-double": { width: 2, top: 2, bottom: 0 },
    window: { width: 0.5, top: 0.25, bottom: 0.25 },
  },
  status: "placeholder",
  source: "TODO(source): rough-opening allowances from the door and window product lines the plans assume",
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
  source: "HANDOFF.md §4 Walls (doubled 2× with 1/2\" spacer in bearing walls)",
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

/** Windows wider than this (rough opening, inches) get a doubled sill. */
export const DOUBLE_SILL_OVER: Rule<number> = {
  id: "double-sill",
  value: 48,
  status: "placeholder",
  source: "TODO(source): rough sill doubling threshold",
};

/** Minimum offset between top-plate and cap-plate splices, inches. */
export const PLATE_SPLICE_OFFSET: Rule<number> = {
  id: "plate-splice-offset",
  value: 48,
  status: "placeholder",
  source: "TODO(source): top plate end-joint offset (IRC R602.3.2)",
};

/** Stud height limit for 2×4 bearing walls carrying a roof only, inches. */
export const STUD_HEIGHT_LIMIT: Rule<null> = {
  id: "stud-height",
  value: null,
  status: "placeholder",
  source: "TODO(source): stud size, height and spacing (IRC Table R602.3(5)); wall height is limited to precut studs until then",
};

// ── Floor ──────────────────────────────────────────────────────────────

/** Mid-span blocking when the joist clear span is over this, inches. */
export const BLOCKING_OVER: Rule<number> = {
  id: "blocking-over",
  value: 96,
  status: "brief",
  source: "HANDOFF.md §4 Floor (mid-span blocking when the span is over 8 ft)",
};

/** Every rule, for the design-basis printout and the placeholder check. */
export const FRAMING_RULES: Rule<unknown>[] = [
  RIDGE_BOARD_MIN_PITCH,
  RIDGE_DEPTH_AT_LEAST_PLUMB_CUT,
  RIDGE_ONE_SIZE_DEEPER,
  RAFTER_TIES_REQUIRED,
  RAFTER_TIE,
  COLLAR_TIE,
  HEEL_MIN_FRACTION,
  LADDER_SPACING,
  ROUGH_OPENING,
  JACKS_PER_SIDE,
  HEADER_BUILD,
  HEADER_SPANS,
  KING_STUDS,
  NONBEARING_HEADER,
  DOUBLE_SILL_OVER,
  PLATE_SPLICE_OFFSET,
  STUD_HEIGHT_LIMIT,
  BLOCKING_OVER,
];
