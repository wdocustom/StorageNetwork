// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — presets
//
// Phase 1 ships the three golden gable sheds the engine is tested against.
// Openings follow the prototype: doors on the front (gable end), windows on
// the side walls. Header sizes are fixed so the goldens don't move; each is
// checked against IRC Table R602.7(1) like any other (rules/headers.ts).
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { DEFAULT_SPEC, type Opening, type StructureSpec } from "@/lib/structures/spec";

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
} satisfies Record<string, StructureSpec>;

export type PresetId = keyof typeof PRESETS;
