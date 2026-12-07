// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — rough openings
//
// The spec stores the unit (door slab + frame, window unit); the rough
// opening is the unit plus the allowance for its type. Wall framing
// (walls.ts) builds kings, jacks, header, sill and cripples around it.
// ═══════════════════════════════════════════════════════════════════════════

import { ROUGH_OPENING, type RoughOpeningType } from "@/lib/structures/rules/framing";
import type { Opening, OpeningType } from "@/lib/structures/spec";

/** Opening types Phase 1 frames */
export const FRAMED_OPENING_TYPES: OpeningType[] = ["door-prehung", "door-double", "window"];

export const isDoor = (type: OpeningType): boolean => type.startsWith("door") || type === "rollup";

export function isFramedType(type: OpeningType): type is RoughOpeningType {
  return (FRAMED_OPENING_TYPES as string[]).includes(type);
}

/**
 * Rough opening in wall coordinates: s from the wall's left end seen from
 * outside, heights above the top of the subfloor. Null for a type that
 * isn't framed yet.
 */
export function roughOpening(opening: Opening): { s0: number; s1: number; bottom: number; top: number } | null {
  if (!isFramedType(opening.type)) return null;
  const allow = ROUGH_OPENING.value[opening.type];
  const width = opening.width + allow.width;
  const sill = isDoor(opening.type) ? 0 : opening.sill;
  return {
    s0: opening.offset - width / 2,
    s1: opening.offset + width / 2,
    bottom: isDoor(opening.type) ? 0 : sill - allow.bottom,
    top: sill + opening.height + allow.top,
  };
}
