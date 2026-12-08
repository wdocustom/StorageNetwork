// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — presets
//
// The three golden gable sheds and three golden coops the engine is tested
// against.
// Openings follow the prototype: doors on the front (gable end), windows on
// the side walls. Header sizes are fixed so the goldens don't move; each is
// checked against IRC Table R602.7(1) like any other (rules/headers.ts).
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { DEFAULT_SPEC, PRECUT_WALL_HEIGHT, type Opening, type StructureSpec } from "@/lib/structures/spec";

function shed(name: string, width: number, depth: number, skidCount: number, openings: Opening[]): StructureSpec {
  return {
    ...DEFAULT_SPEC,
    name,
    width,
    depth,
    foundation: { type: "gravel-skids", skid: "4x6", skidCount },
    floor: { ...DEFAULT_SPEC.floor, joist: "2x6" },
    roof: { ...DEFAULT_SPEC.roof, rafter: "2x6" },
    openings,
  };
}

const window24x36 = (id: string, wall: Opening["wall"], offset: number): Opening => ({
  id,
  type: "window",
  wall,
  offset,
  width: 24,
  height: 36,
  sill: 46,
  header: "2x6",
  swing: "out",
});

const opening = (id: string, type: Opening["type"], wall: Opening["wall"], offset: number, width: number, height: number, sill: number): Opening => ({
  id,
  type,
  wall,
  offset,
  width,
  height,
  sill,
  header: "auto",
  swing: "out",
});
/** Pop door, its rough opening on the rough sill (POP_DOOR: about 12 × 14) */
const popDoor = (wall: Opening["wall"], offset: number) => opening("pop-door", "pop-door", wall, offset, 12, 14, 3);
const prehung = (offset: number): Opening => ({ id: "door", type: "door-prehung", wall: "front", offset, width: 35.75, height: 79.25, sill: 0, header: "2x8", swing: "out" });

/**
 * A coop: the shed's body with a flock. Sized at the recommended room
 * (rules/coop.ts COOP_SPACE design: 4 sq ft a standard bird inside), nests
 * for the flock, vents to VENT_PER_BIRD above the roosts.
 */
function coop(name: string, width: number, depth: number, wallHeight: number, raised: boolean, birds: number, nests: { count: number; side: Opening["wall"] }, openings: Opening[]): StructureSpec {
  return {
    ...DEFAULT_SPEC,
    kind: "coop",
    name,
    width,
    depth,
    wallHeight,
    foundation: raised ? { type: "legs", skid: "4x4", skidCount: "auto" } : { type: "gravel-skids", skid: "4x6", skidCount: "auto" },
    floor: { ...DEFAULT_SPEC.floor, joist: "2x6" },
    roof: { ...DEFAULT_SPEC.roof, rafter: "2x6" },
    openings,
    finishes: { sidingColor: "barn-red", roofColor: "charcoal", trimColor: "white" },
    coop: {
      birds,
      birdSize: "standard",
      style: raised ? "raised" : "walk-in",
      legHeight: raised ? 24 : 0,
      nests: { ...nests, access: "exterior-lid" },
      roosts: "auto",
      droppingsBoard: true,
    },
  };
}

export const PRESETS = {
  "shed-8x10": shed("8×10 garden shed", 96, 120, 2, [
    { id: "door", type: "door-prehung", wall: "front", offset: 48, width: 35.75, height: 79.25, sill: 0, header: "2x8", swing: "out" },
  ]),
  "shed-10x12": shed("10×12 storage shed", 120, 144, 3, [
    { id: "door", type: "door-double", wall: "front", offset: 60, width: 60, height: 79.25, sill: 0, header: "2x8", swing: "out" },
    window24x36("window-right", "right", 72),
  ]),
  "shed-12x16": shed("12×16 workshop", 144, 192, 3, [
    { id: "door", type: "door-double", wall: "front", offset: 72, width: 72, height: 79.25, sill: 0, header: "2x10", swing: "out" },
    window24x36("window-left", "left", 96),
    window24x36("window-right", "right", 96),
  ]),
  // 4×8 raised on 24" legs, 5' walls: nests on the front gable end, roosts
  // across the back, a clean-out door on the right; vents high on both
  // long walls (2 × 3 sq ft for 6 birds)
  "coop-4x8": coop("4×8 raised coop, 4–6 hens", 48, 96, 60, true, 6, { count: 2, side: "front" }, [
    popDoor("left", 72),
    opening("vent-left", "vent", "left", 30, 36, 12, 38),
    opening("cleanout", "cleanout", "right", 22, 24, 18, 3),
    opening("vent-right", "vent", "right", 66, 36, 12, 38),
  ]),
  // 8×8 walk-in: a people door and the pop door on the front, nests on the
  // left, roosts on the right; vents over 12 sq ft, all above the roosts
  "coop-8x8": coop("8×8 walk-in coop, 8–12 hens", 96, 96, PRECUT_WALL_HEIGHT, false, 12, { count: 3, side: "left" }, [
    prehung(48),
    popDoor("front", 81),
    opening("vent-back-1", "vent", "back", 24, 32, 24, 60),
    opening("vent-back-2", "vent", "back", 72, 32, 24, 60),
    opening("vent-left", "vent", "left", 15, 14, 24, 60),
  ]),
  // 10×12 walk-in for 20: five nests on the left, two rows of roosts on
  // the right; 21 sq ft of vents
  "coop-10x12": coop("10×12 walk-in coop, 16–20 hens", 120, 144, PRECUT_WALL_HEIGHT, false, 20, { count: 5, side: "left" }, [
    prehung(60),
    popDoor("front", 100),
    opening("vent-front", "vent", "front", 20, 24, 24, 60),
    opening("vent-back-1", "vent", "back", 30, 40, 24, 60),
    opening("vent-back-2", "vent", "back", 90, 40, 24, 60),
    opening("vent-left", "vent", "left", 20, 24, 24, 60),
  ]),
  // Built in the shop and hauled finished: 4 ft × 6 ft 6 in on two 4×4
  // runners (a pallet jack's forks go between them), a 3/12 metal lean-to
  // with 1" eaves and no rake, the nests inside on the front wall. Its
  // finished size, 80.7" × 51.5", puts four side by side on a 7×18 car
  // hauler, across the 82" between the fenders (haul.ts).
  "coop-4x6-portable": {
    ...coop("4×6½ portable coop, 4–6 hens", 48, 78, 60, false, 5, { count: 2, side: "front" }, [
      opening("vent-left", "vent", "left", 22, 28, 12, 38),
      popDoor("left", 62),
      opening("vent-right", "vent", "right", 39, 36, 12, 38),
    ]),
    foundation: { type: "skids", skid: "4x4", skidCount: 2 },
    roof: { ...DEFAULT_SPEC.roof, style: "lean-to", pitch: 3, covering: "metal", rafter: "auto", eaveOverhang: 1, rakeOverhang: 0 },
    coop: {
      birds: 5,
      birdSize: "standard",
      style: "portable",
      legHeight: 0,
      nests: { count: 2, side: "front", access: "interior" },
      roosts: "auto",
      droppingsBoard: true,
    },
  },
} satisfies Record<string, StructureSpec>;

export const SHED_PRESETS = ["shed-8x10", "shed-10x12", "shed-12x16"] as const satisfies readonly PresetId[];
export const COOP_PRESETS = ["coop-4x6-portable", "coop-4x8", "coop-8x8", "coop-10x12"] as const satisfies readonly PresetId[];

export type PresetId = keyof typeof PRESETS;
