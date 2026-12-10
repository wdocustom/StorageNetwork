// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — coop rules: space, roosts, nests, air, doors, legs
//
// The same Rule<T> statuses as rules/framing.ts:
//   sourced      quoted from an extension publication, named in `source`
//   brief        HANDOFF.md §4 Coops (common practice, no publication found)
//   owner        a call the owner made
//   placeholder  TODO(source): validate.ts reports it as an error, so no
//                plan set can be sold on it
//
// Where sources disagree, the rule takes the more generous number (more
// room per bird) and says which source it came from. The sources:
//   VT   Jacobs & Clauer, "Small-scale Poultry Housing", Virginia
//        Cooperative Extension pub. 2902-1092 (APSC-186NP), April 28, 2023
//   USU  Frame, "Housing Backyard Chickens", Utah State University
//        Extension peer-reviewed fact sheet, June 2008
//   PSU  Martin (reviewer), "Small Scale Poultry Housing", Penn State
//        Extension, updated June 25, 2026
//
// Client-safe: no imports.
// ═══════════════════════════════════════════════════════════════════════════

import type { Rule } from "@/lib/structures/rules/framing";

export type BirdSize = "standard" | "bantam" | "large";

const VT = 'Virginia Cooperative Extension pub. 2902-1092, "Small-scale Poultry Housing" (2023)';
const USU = 'Utah State University Extension, "Housing Backyard Chickens" (June 2008)';
const PSU = 'Penn State Extension, "Small Scale Poultry Housing" (updated 2026)';
const USU_RODENTS = 'Utah State University Extension, "Is There a Correlation Between Rodents and Backyard Chickens?" (Reese, August 24, 2018)';

// ── Space ──────────────────────────────────────────────────────────────

/**
 * Floor space inside the coop, square feet per bird. `min` is the low end
 * of the source's range (under it is an error); `design` is its high end
 * (the presets and the "size for my flock" button use it; under it is a
 * warning).
 */
export const COOP_SPACE: Record<BirdSize, Rule<{ min: number; design: number }>> = {
  standard: {
    id: "coop-space-standard",
    value: { min: 3, design: 4 },
    status: "sourced",
    source: `${VT}, Table 1: laying hens, "3-4" sq ft per bird inside`,
  },
  bantam: {
    id: "coop-space-bantam",
    value: { min: 2, design: 3 },
    status: "sourced",
    source: `${VT}, Table 1: bantam chickens, "2-3" sq ft per bird inside`,
  },
  large: {
    id: "coop-space-large",
    value: { min: 4, design: 5 },
    status: "placeholder",
    source: `TODO(source): floor space for large breeds. ${VT} lists only bantams and laying hens; ${PSU} lists "Large Chickens" at 2 sq ft (a minimum, under VT's hens)`,
  },
};

/** Run space, square feet per bird, outside. */
export const RUN_SPACE: Record<BirdSize, Rule<number>> = {
  standard: { id: "run-space-standard", value: 10, status: "sourced", source: `${VT}, Table 1: laying hens, "10" sq ft per bird outside run` },
  bantam: { id: "run-space-bantam", value: 8, status: "sourced", source: `${VT}, Table 1: bantam chickens, "5-8" sq ft per bird outside run (the high end)` },
  large: { id: "run-space-large", value: 10, status: "placeholder", source: `TODO(source): run space for large breeds; ${PSU} Table 1 gives "Large Chickens" 10 sq ft` },
};

// ── Roosts ─────────────────────────────────────────────────────────────

/** Roost bar per bird, inches. */
export const ROOST_PER_BIRD: Rule<number> = {
  id: "roost-per-bird",
  value: 10,
  status: "sourced",
  source: `${VT}: "With chickens, always provide 8-10 inches of perch space per bird" (the high end; ${USU} gives 6 to 10)`,
};

/** Roost bars: 2×4s laid flat. */
export const ROOST_BAR: Rule<{ nominal: "2x4"; flat: true }> = {
  id: "roost-bar",
  value: { nominal: "2x4", flat: true },
  status: "brief",
  source: `HANDOFF.md §4 Coops ("2×4 flat or rounded 2×2"); ${USU} prefers "2 x 2 inch … material with rounded tops"`,
};

/** Rows of bars, center to center, inches. */
export const ROOST_SPACING: Rule<number> = {
  id: "roost-spacing",
  value: 14,
  status: "sourced",
  source: `${USU}: "Space the perch bars 14 inches (36 cm) apart" (${PSU}: one foot)`,
};

/** First bar's center out from the wall behind it, inches. */
export const ROOST_FROM_WALL: Rule<number> = {
  id: "roost-from-wall",
  value: 12,
  status: "brief",
  source: "HANDOFF.md §4 Coops (rows 12–18\" from the wall; the low end)",
};

/** Top of the bars above the floor: no higher than this, inches. */
export const ROOST_HEIGHT: Rule<number> = {
  id: "roost-height",
  value: 36,
  status: "sourced",
  source: `${USU}: "Perches should not be more than about 3 feet (0.9 m) off the ground" (${PSU}: "Never allow chickens … to perch more than 4 feet off the floor")`,
};

/** Clear space under the bars, inches: the droppings board sits this far below. */
export const ROOST_CLEARANCE: Rule<number> = {
  id: "roost-clearance",
  value: 12,
  status: "sourced",
  source: `${USU}: "Plan at least 12 inches (30 cm) clearance under the perches"`,
};

/** Keep the roosts this far from the nests, inches (a warning under it). */
export const ROOST_NEST_DISTANCE: Rule<number> = {
  id: "roost-nest-distance",
  value: 48,
  status: "sourced",
  source: `${PSU}: "Always locate the nests at least 2 feet off the ground and at least four feet away from the roosts"`,
};

/**
 * Roost bar supports: the bars span wall to wall on a 2×4 cleat on each
 * wall they end at. How far a flat 2×4 bar may span is not sourced.
 */
export const ROOST_SUPPORT: Rule<{ cleat: "2x4" }> = {
  id: "roost-support",
  value: { cleat: "2x4" },
  status: "placeholder",
  source: "TODO(source): longest unsupported 2×4 roost bar laid flat, and the cleats and fastening that carry the bars",
};

/** Droppings board: plywood on 2×4 cleats, reaching past the outer bar. */
export const DROPPINGS_BOARD: Rule<{ panel: "ply-15/32"; pastOuterBar: number }> = {
  id: "droppings-board",
  value: { panel: "ply-15/32", pastOuterBar: 7 },
  status: "placeholder",
  source: "TODO(source): droppings board panel, its supports, and how far it reaches past the outer roost bar (half a roost spacing is the stand-in)",
};

// ── Nests ──────────────────────────────────────────────────────────────

/** Hens per nest. */
export const HENS_PER_NEST: Rule<number> = {
  id: "hens-per-nest",
  value: 4,
  status: "sourced",
  source: `${VT}: "Always provide at least one nest for every 4-5 females in the flock" (the low end; ${USU}: "One nest box is required for each four to five hens")`,
};

/** Inside of one nest, inches: width, depth and height. */
export const NEST_SIZE: Record<BirdSize, Rule<{ width: number; depth: number; height: number }>> = {
  standard: {
    id: "nest-size-standard",
    value: { width: 12, depth: 12, height: 12 },
    status: "sourced",
    source: `${USU}: "Nest box height and width should be 12 to 15 inches …; depth should be least 12 inches"; ${PSU}: "at least 12\\" x 12\\""`,
  },
  bantam: {
    id: "nest-size-bantam",
    value: { width: 12, depth: 12, height: 12 },
    status: "sourced",
    source: `${PSU}: "For chickens nest should be at least 12\\" x 12\\"" (no smaller size is given for bantams)`,
  },
  large: {
    id: "nest-size-large",
    value: { width: 15, depth: 12, height: 15 },
    status: "sourced",
    source: `${USU}: "Nest box height and width should be 12 to 15 inches" (the high end); ${PSU}: "Increase the nesting area space for larger birds"`,
  },
};

/** Nest floor above the coop floor, inches. */
export const NEST_HEIGHT: Rule<number> = {
  id: "nest-height",
  value: 18,
  status: "sourced",
  source: `${USU}: "Place nest boxes no less than 18 inches (46 cm) off the floor"`,
};

/** Lip across the front of the nests, inches tall. */
export const NEST_LIP: Rule<number> = {
  id: "nest-lip",
  value: 4,
  status: "sourced",
  source: `${USU}: "A front panel, 4 to 6 inches … high"; ${PSU}: "a three to four inch lip in the front of the nests"`,
};

/**
 * Which coops place their nests. Under `minFootprint` inches either way
 * (the raised and portable sizes, up to 4×8 and 6×8) the bank stays
 * centered on its wall: tight, with the wall's framing kept symmetric and
 * no second layout to cut. From 8×8 (the walk-in sizes) the keeper can put
 * it anywhere along a wall.
 */
export const NEST_PLACEMENT: Rule<{ minFootprint: number }> = {
  id: "nest-placement",
  value: { minFootprint: 96 },
  status: "owner",
  source: "Owner, 2026-12-09: smaller coops keep the nests tight and where they make sense; larger ones can be moved. The 8 ft line between them is the designer's, between the 4×8 raised and the 8×8 walk-in presets",
};

/** Nest bank panels, and the stand-in for how the bank hangs on the wall. */
export const NEST_BANK: Rule<{ panel: "ply-15/32"; lidOverhang: number; lidRise: number; screwsPerKing: number }> = {
  id: "nest-bank",
  value: { panel: "ply-15/32", lidOverhang: 1, lidRise: 2, screwsPerKing: 4 },
  status: "placeholder",
  source: "TODO(source): the exterior nest bank's attachment to the wall framing (screws into the king studs), its lid overhang and slope, and the lid's hinges",
};

// ── Air and doors ──────────────────────────────────────────────────────

/** Screened vent area, square feet per bird. */
export const VENT_PER_BIRD: Rule<number> = {
  id: "vent-per-bird",
  value: 1,
  status: "brief",
  source: `HANDOFF.md §4 Coops ("roughly 1 sq ft per bird"); ${VT} and ${PSU} say only that "windows or vents on one side of the house usually provide plenty of ventilation" for small coops`,
};

/** Every vent and window is covered with this. */
export const VENT_SCREEN: Rule<"1/2-hardware-cloth"> = {
  id: "vent-screen",
  value: "1/2-hardware-cloth",
  status: "brief",
  source: `HANDOFF.md §4 Coops (1/2" hardware cloth); ${PSU}: "Windows and doors must be securely covered with heavy-gauge mesh wire"`,
};

/** What goes over the vents and the run. Absent from a spec: 1/2" hardware cloth. */
export type Mesh = "1/2-hardware-cloth" | "1/4-hardware-cloth" | "chicken-wire";

/**
 * The mesh choices, and whether each keeps predators out. Hardware cloth
 * from 1/4" to 1/2" does; chicken wire only keeps the birds in (a warning).
 */
export const MESH: Rule<Record<Mesh, { label: string; keepsPredatorsOut: boolean }>> = {
  id: "mesh",
  value: {
    "1/2-hardware-cloth": { label: '1/2" hardware cloth', keepsPredatorsOut: true },
    "1/4-hardware-cloth": { label: '1/4" hardware cloth', keepsPredatorsOut: true },
    "chicken-wire": { label: "Chicken wire", keepsPredatorsOut: false },
  },
  status: "sourced",
  source: `${USU_RODENTS}: "Chicken wire should only be used to keep chickens in, not to keep predators out." and "use tightly woven mesh hardware cloth that is one-fourth to one-half inch for the best protection"`,
};

export const meshOf = (coop: { mesh?: Mesh } | undefined): Mesh => coop?.mesh ?? "1/2-hardware-cloth";

/** Pop door, inches. */
export const POP_DOOR: Rule<{ width: number; height: number }> = {
  id: "pop-door",
  value: { width: 12, height: 14 },
  status: "brief",
  source: `HANDOFF.md §4 Coops ("about 12×14″"); ${PSU}: "Be sure doorways are large enough for the birds to move through easily"`,
};

/** Cleats across the pop-door ramp, inches apart. */
export const RAMP_CLEATS: Rule<{ spacing: number; stock: "batten" }> = {
  id: "ramp-cleats",
  value: { spacing: 3, stock: "batten" },
  status: "sourced",
  source: `${PSU}: "Use slats spaced three inches apart or a textured surface like a roofing shingle on the surface of the ramps to provide traction"`,
};

/** Pop-door ramp slope and plank. */
export const POP_RAMP: Rule<{ maxAngleDeg: number; plank: "pt-2x10" }> = {
  id: "pop-ramp",
  value: { maxAngleDeg: 35, plank: "pt-2x10" },
  status: "placeholder",
  source: "TODO(source): steepest pop-door ramp, its plank, and how its top end hangs at the door",
};

// ── Raised coops ───────────────────────────────────────────────────────

/** 4×4 legs under a raised coop's runners, with knee braces. */
export const COOP_LEGS: Rule<{ post: "4x4"; runner: "4x4"; maxHeight: number; maxPostSpacing: number; brace: "2x4"; braceLeg: number }> = {
  id: "coop-legs",
  value: { post: "4x4", runner: "4x4", maxHeight: 36, maxPostSpacing: 48, brace: "2x4", braceLeg: 12 },
  status: "placeholder",
  source: "TODO(source): leg size, tallest leg, leg spacing along the runners, knee brace size and length, their fastening, and anchoring against wind",
};

/**
 * How the legs hold the runners (no code table covers it): a galvanized
 * post-to-beam connector on each leg, and the knee braces screwed into the
 * leg and the runner at each end. Our default until a source says otherwise.
 */
export const COOP_LEG_FASTENING: Rule<{ legToRunner: string; legToRunnerWhere: string; brace: string; braceWhere: string }> = {
  id: "coop-leg-fastening",
  value: {
    legToRunner: "1 galvanized 4×4 post cap (post-to-beam connector)",
    legToRunnerWhere: "On top of each leg, the runner seated in it; nail or screw it with the fasteners its maker lists",
    brace: '2-3" exterior structural screws',
    braceWhere: "Each end: into the leg at the bottom, into the runner at the top",
  },
  status: "placeholder",
  source: "TODO(source): a connector or bolt schedule for coop legs to runners and knee braces; a common builder's choice until then",
};

// ── Run ────────────────────────────────────────────────────────────────

/**
 * The run's cloth: on the open sides and, with a cloth roof, the top. The
 * apron runs `apron` inches down into a trench (buried) or out along the
 * ground (skirt); cloth laps `lap` inches onto its framing.
 */
export const RUN_MESH: Rule<{ mesh: "1/2-hardware-cloth-19ga"; apron: number; lap: number }> = {
  id: "run-mesh",
  value: { mesh: "1/2-hardware-cloth-19ga", apron: 24, lap: 1 },
  status: "brief",
  source: 'HANDOFF.md §4 Coops: "½″ 19-gauge hardware cloth on sides and top (not chicken wire), buried apron or skirt (12–24″)"; the generous end of the range',
};

/**
 * The run's frame: treated 4×4 posts set `embed` into the ground at most
 * `maxPostSpacing` apart, treated 2×4 bottom rails, 2×4 top and mid rails
 * (the mid rail where a `rollWidth` roll of cloth seams), 2×4 roof joists
 * on top at most `joistSpacing` apart, a solid roof sloped `solidPitch`
 * in 12 away from the coop, and a framed people door.
 */
export const RUN_FRAME: Rule<{
  post: "4x4";
  rail: "2x4";
  maxPostSpacing: number;
  embed: number;
  rollWidth: number;
  joistSpacing: number;
  solidPitch: number;
  door: { width: number; height: number };
}> = {
  id: "run-frame",
  value: { post: "4x4", rail: "2x4", maxPostSpacing: 96, embed: 24, rollWidth: 36, joistSpacing: 24, solidPitch: 2, door: { width: 30, height: 72 } },
  status: "placeholder",
  source:
    "TODO(source): HANDOFF.md §4 names \"4×4 PT posts at a set spacing, top and bottom rails ... a people door, optional solid roof\" but no numbers. Needed: post spacing and depth in the ground (and the frost line where it matters), rail and roof joist sizes and spacing, the solid roof's slope and covering, the door size, and the fastening of each",
};

/**
 * Clear corrugated panels over the run: how wide each covers, the lengths
 * sold, and the end lap where a roof longer than one panel takes two
 * courses. Laid like the metal roof, at RUN_FRAME.solidPitch.
 */
export const CLEAR_PANEL: Rule<{ coverWidth: number; lengths: number[]; endLap: number }> = {
  id: "clear-panel",
  value: { coverWidth: 24, lengths: [96, 120, 144], endLap: 6 },
  status: "placeholder",
  source: "TODO(source): clear corrugated roof panels (polycarbonate or PVC): covering width with side laps, lengths sold, end lap where two courses meet, lowest slope, purlin or joist spacing under them, and their fastening",
};

/**
 * A chicken tractor: the coop on legs and its run, moved across the grass
 * together. Two treated runners lie on the ground along the run's ends,
 * under the coop's legs, bolted to the legs and the run's corner posts;
 * they run `handle` past the far side of the run to lift by. At the coop
 * end a wheel on each runner, its bottom `wheelClear` off the ground, takes
 * the weight once the handles are lifted.
 */
export const TRACTOR: Rule<{ runner: "4x4"; handle: number; wheelDiameter: number; wheelWidth: number; wheelClear: number }> = {
  id: "tractor",
  value: { runner: "4x4", handle: 24, wheelDiameter: 10, wheelWidth: 3, wheelClear: 0.5 },
  status: "placeholder",
  source: "TODO(source): chicken tractor frame: runner size and bolting to the legs and posts, handle length, wheel size and mounting (a flat-free wheel on a bolt through the runner), and the most weight a person should lift at the handles",
};

/**
 * A tractor with its coop over the run: the birds walk under the coop's
 * floor, so the legs give them at least `clearance` inches of headroom
 * there, and the ground under the coop counts toward the run's room.
 */
export const TRACTOR_UNDER: Rule<{ clearance: number }> = {
  id: "tractor-under",
  value: { clearance: 18 },
  status: "placeholder",
  source: "TODO(source): headroom a standard hen needs to walk under a coop's floor, and whether the ground under it counts as run space",
};

export const COOP_RULES: Rule<unknown>[] = [
  TRACTOR_UNDER,
  ...Object.values(COOP_SPACE),
  ...Object.values(RUN_SPACE),
  ROOST_PER_BIRD,
  ROOST_BAR,
  ROOST_SPACING,
  ROOST_FROM_WALL,
  ROOST_HEIGHT,
  ROOST_CLEARANCE,
  ROOST_NEST_DISTANCE,
  ROOST_SUPPORT,
  DROPPINGS_BOARD,
  HENS_PER_NEST,
  ...Object.values(NEST_SIZE),
  NEST_HEIGHT,
  NEST_LIP,
  NEST_BANK,
  NEST_PLACEMENT,
  VENT_PER_BIRD,
  VENT_SCREEN,
  POP_DOOR,
  RAMP_CLEATS,
  POP_RAMP,
  COOP_LEGS,
  COOP_LEG_FASTENING,
  RUN_MESH,
  RUN_FRAME,
  TRACTOR,
  MESH,
  CLEAR_PANEL,
];
