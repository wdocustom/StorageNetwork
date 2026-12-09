// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the spec: the only thing saved
//
// A StructureSpec is a short parametric description of a shed or coop:
// footprint, walls, roof, openings, finishes, site. Members, takeoff,
// drawings and steps are all derived from it, the way the Custom Builder
// derives everything from its scene. Store `spec` + its version; read
// untrusted input through parseSpec(), which runs migrate().
//
// The schema covers the whole product (coops, every roof style) from
// version 1 so saved designs don't need migrating as phases land. What the
// engine can't frame yet is rejected by validate.ts, not by the schema.
//
// Conventions: inches; "front" is the wall facing +Z (the viewer), "left"
// is at −X. `width` runs along X and is the direction the roof slopes
// (rafters span it); `depth` runs along Z (the ridge runs along it). So a
// gable shed's front and back are its gable-end walls.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { z } from "zod";

export const SPEC_VERSION = 1;

const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const oneOf = <T extends number>(...values: [T, T, ...T[]]) =>
  z.union(values.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<T>, z.ZodLiteral<T>, ...z.ZodLiteral<T>[]]);

export const WALL_IDS = ["front", "back", "left", "right"] as const;
export const WallIdSchema = z.enum(WALL_IDS);
export type WallId = z.infer<typeof WallIdSchema>;

export const OPENING_TYPES = [
  "door-prehung",
  "door-double",
  "door-barn-sitebuilt",
  "rollup",
  "window",
  "transom",
  "vent-gable",
  "pop-door",
  "cleanout",
  "egg-door",
  /** A screened opening (coops). Added within version 1: an enum value, so earlier designs still read. */
  "vent",
] as const;
export type OpeningType = (typeof OPENING_TYPES)[number];

const HeaderSizeSchema = z.enum(["auto", "2x6", "2x8", "2x10", "2x12"]);

export const OpeningSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  type: z.enum(OPENING_TYPES),
  wall: WallIdSchema,
  /** Center of the unit, inches from the wall's left end as seen from outside (outside corner) */
  offset: num(0, 600),
  /**
   * Doors: the standard door (slab) size from the MIDCO tables, e.g. 35.75 ×
   * 79.25 for a 3/0 × 6/8, or a French pair's 60/64/68/72 × height. Windows:
   * the exact unit size. The rough opening is derived (rules/products.ts).
   */
  width: num(6, 240),
  height: num(6, 144),
  /** Bottom of the unit above the top of the subfloor (0 for doors) */
  sill: num(0, 120),
  /** Header size in a bearing wall; 'auto' sizes from the header table */
  header: HeaderSizeSchema.default("auto"),
  /** Doors: which way the door swings. Outswing frames are 3/4" shorter (MIDCO). */
  swing: z.enum(["out", "in"]).default("out"),
});
export type Opening = z.infer<typeof OpeningSchema>;

const SidingSchema = z.enum(["t1-11", "lp-lap", "board-batten"]);
/** One wall's own siding or colour, over the building's (an accent wall) */
const WallFinishSchema = z.object({ siding: SidingSchema.optional(), color: z.string().max(32).optional() });

const JoistSizeSchema = z.enum(["auto", "2x6", "2x8", "2x10", "2x12"]);
const RafterSizeSchema = z.enum(["auto", "2x4", "2x6", "2x8", "2x10", "2x12"]);

export const CoopSchema = z.object({
  birds: z.number().int().min(1).max(100),
  birdSize: z.enum(["standard", "bantam", "large"]),
  /** portable: low on two treated runners, for a pallet jack or two people (added within version 1) */
  style: z.enum(["walk-in", "raised", "tractor", "portable"]),
  legHeight: num(0, 60),
  nests: z.object({
    count: z.number().int().min(0).max(30),
    side: WallIdSchema,
    access: z.enum(["exterior-lid", "interior"]),
    /**
     * Center of the bank, inches from the wall's left end seen from outside
     * (as an opening's offset). Absent: centered. Only coops large enough
     * to place their nests (NEST_PLACEMENT) use it. Added within version 1.
     */
    offset: num(0, 600).optional(),
  }),
  roosts: z.union([z.literal("auto"), z.object({ rows: z.number().int().min(1).max(6) })]),
  droppingsBoard: z.boolean(),
  /** Over the vents and the run (added within version 1); absent: 1/2" hardware cloth */
  mesh: z.enum(["1/2-hardware-cloth", "1/4-hardware-cloth", "chicken-wire"]).optional(),
  /** How the pop door opens (added within version 1); absent: by hand */
  popDoorOpener: z.enum(["manual", "cord", "automatic"]).optional(),
  run: z
    .object({
      length: num(24, 480),
      height: num(24, 120),
      side: WallIdSchema,
      /** solid: metal panels; clear: clear corrugated panels (added within version 1) */
      roof: z.enum(["cloth", "solid", "clear", "none"]),
      apron: z.enum(["buried", "skirt"]),
      door: z.boolean(),
      /**
       * A tractor's coop stands over the near end of its run: the run goes on
       * under the coop, closed in with cloth between the legs, and the
       * flock has that ground too (added within version 1). Tractors only.
       */
      under: z.boolean().optional(),
    })
    .optional(),
});

export const StructureSpecSchema = z.object({
  version: z.literal(SPEC_VERSION),
  kind: z.enum(["shed", "coop"]),
  name: z.string().max(60).default("Untitled shed"),
  /** Along X, the roof's slope direction, outside of framing (inches).
   *  Down to 2 ft for small coops (lowered from 4 ft within version 1);
   *  validate.ts holds a shed to 4 ft. */
  width: num(24, 288),
  /** Along Z, outside of framing (inches) */
  depth: num(24, 480),
  /** Top of subfloor to top of the double top plate (inches) */
  wallHeight: num(48, 144),
  foundation: z.object({
    type: z.enum(["skids", "blocks", "gravel-skids", "slab", "piers", "legs"]),
    /** Treated skids under the floor frame, running across the joists */
    skid: z.enum(["4x4", "4x6"]).default("4x6"),
    /** Number of skids, or 'auto' (from the joist span table) */
    skidCount: z.union([z.literal("auto"), z.number().int().min(2).max(8)]).default("auto"),
    /** The pad is already on site: the gravel pad comes off the materials list (added within version 1) */
    existing: z.boolean().optional(),
    /** Hardware-cloth skirt from the floor frame down to grade and out along the ground, against digging animals (added within version 1) */
    critterSkirt: z.boolean().optional(),
  }),
  floor: z.object({
    joist: JoistSizeSchema,
    spacing: oneOf(12, 16, 24),
    subfloor: z.enum(["ply-3/4-tg", "ply-5/8", "none"]),
  }),
  walls: z.object({
    stud: z.enum(["2x4", "2x6"]),
    spacing: oneOf(16, 24),
    corners: z.enum(["three-stud", "california"]).default("three-stud"),
    siding: SidingSchema,
    housewrap: z.boolean(),
  }),
  roof: z.object({
    style: z.enum(["gable", "lean-to", "gambrel", "saltbox"]),
    /** Rise per 12 */
    pitch: num(1, 18),
    gambrel: z.object({ lowerPitch: num(1, 36), upperPitch: num(1, 18), kneeRatio: num(0.1, 0.9) }).optional(),
    /**
     * Saltbox: `pitch` is the long (left) slope and this the short, steeper
     * (right) one; the walls stay level and the ridge moves toward the right.
     * Added within version 1: optional, so earlier designs still read.
     */
    saltbox: z.object({ steepPitch: num(1, 18) }).optional(),
    framing: z.enum(["rafters", "trusses"]),
    rafter: RafterSizeSchema,
    spacing: oneOf(16, 24),
    /** Horizontal, from the outside face of the wall framing to the tail plumb cut */
    eaveOverhang: num(0, 36),
    /** From the outside face of the gable-end framing to the outside of the fly rafter */
    rakeOverhang: num(0, 24),
    sheathing: z.enum(["osb-7/16", "ply-1/2"]),
    covering: z.enum(["asphalt", "metal", "none"]),
    ridgeVent: z.boolean(),
  }),
  openings: z.array(OpeningSchema).max(24),
  loft: z.object({ depth: num(24, 240), side: z.enum(["front", "back", "both"]) }).optional(),
  ramp: z.object({ wall: WallIdSchema, width: num(24, 120) }).optional(),
  finishes: z.object({
    sidingColor: z.string().max(32),
    roofColor: z.string().max(32),
    trimColor: z.string().max(32),
    // Added within version 1, all optional: unset follows the trim (colours) or 1×4 (corner boards)
    cornerColor: z.string().max(32).optional(),
    doorColor: z.string().max(32).optional(),
    windowColor: z.string().max(32).optional(),
    cornerBoard: z.enum(["1x4", "1x6"]).optional(),
    /** Accent walls: a wall's own siding and/or colour */
    perWall: z
      .object({ front: WallFinishSchema.optional(), back: WallFinishSchema.optional(), left: WallFinishSchema.optional(), right: WallFinishSchema.optional() })
      .optional(),
  }),
  coop: CoopSchema.optional(),
  site: z.object({
    /** Design roof snow load (psf), as the rafter tables use it: not the ground snow load */
    roofSnowLoadPsf: oneOf(0, 20, 30, 40, 50),
    /** Ground snow load (psf), for the header table (IRC Table R602.7(1)). Required when a bearing header is framed. */
    groundSnowLoadPsf: num(0, 300).optional(),
    /** Ultimate design wind speed (mph), for king studs (IRC Table R602.7.5) */
    windMph: num(0, 200).optional(),
    /** Wind exposure category; unknown reads the column that needs more studs */
    exposure: z.enum(["B", "C"]).optional(),
    region: z.string().max(40),
    /** The compass direction the front wall faces (added within version 1) */
    facing: z.enum(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]).optional(),
  }),
});

export type StructureSpec = z.infer<typeof StructureSpecSchema>;
export type StructureSpecInput = z.input<typeof StructureSpecSchema>;

/** 97-1/8": a 92-5/8" precut stud on a single bottom plate under a double top plate. */
export const PRECUT_WALL_HEIGHT = 92.625 + 4.5;
/** 109-1/8": a 104-5/8" precut stud, the same way. */
export const TALL_PRECUT_WALL_HEIGHT = 104.625 + 4.5;

export const DEFAULT_SPEC: StructureSpec = {
  version: SPEC_VERSION,
  kind: "shed",
  name: "10×12 gable shed",
  width: 120,
  depth: 144,
  wallHeight: PRECUT_WALL_HEIGHT,
  foundation: { type: "gravel-skids", skid: "4x6", skidCount: "auto" },
  floor: { joist: "auto", spacing: 16, subfloor: "ply-3/4-tg" },
  walls: { stud: "2x4", spacing: 16, corners: "three-stud", siding: "t1-11", housewrap: false },
  roof: {
    style: "gable",
    pitch: 6,
    framing: "rafters",
    rafter: "auto",
    spacing: 16,
    eaveOverhang: 12,
    rakeOverhang: 6,
    sheathing: "osb-7/16",
    covering: "asphalt",
    ridgeVent: false,
  },
  openings: [],
  finishes: { sidingColor: "barn-red", roofColor: "charcoal", trimColor: "white" },
  // An example site: the buyer enters their own loads
  site: { roofSnowLoadPsf: 20, groundSnowLoadPsf: 30, region: "southeast" },
};

/**
 * Bring a stored spec of any version up to SPEC_VERSION. Version 1 is the
 * first; later versions add a case here. Returns null for anything that
 * isn't a spec we know.
 */
export function migrate(raw: unknown): unknown | null {
  if (!raw || typeof raw !== "object") return null;
  const version = (raw as { version?: unknown }).version;
  if (version === SPEC_VERSION) return raw;
  return null;
}

/** Read an untrusted spec (object or JSON string). Null when it isn't valid. */
export function parseSpec(raw: unknown): StructureSpec | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const migrated = migrate(value);
  if (!migrated) return null;
  const result = StructureSpecSchema.safeParse(migrated);
  return result.success ? result.data : null;
}
