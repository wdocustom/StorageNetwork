// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — rough openings
//
// The spec stores the product: a standard MIDCO door size (prehung single or
// French double), a window's exact unit size, or, for site-built barn doors,
// the rough opening itself. The rough opening comes from the door's frame
// table, the window allowance (rules/products.ts) or that size. Wall
// framing (walls.ts) builds kings, jacks, header, sill and cripples around it.
// ═══════════════════════════════════════════════════════════════════════════

import { WINDOW_ROUGH_OPENING, type RoughOpeningType } from "@/lib/structures/rules/framing";
import { midcoDoor } from "@/lib/structures/rules/products";
import type { Opening, OpeningType } from "@/lib/structures/spec";

/** Coop openings: framed to the size given (the rough opening), bottom at the sill */
export const COOP_OPENING_TYPES = ["pop-door", "cleanout", "egg-door", "vent"] as const;
export type CoopOpeningType = (typeof COOP_OPENING_TYPES)[number];
export const isCoopOpening = (type: OpeningType): type is CoopOpeningType => (COOP_OPENING_TYPES as readonly string[]).includes(type);

/** Opening types the engine frames */
export const FRAMED_OPENING_TYPES: OpeningType[] = ["door-prehung", "door-double", "door-barn-sitebuilt", "window", ...COOP_OPENING_TYPES];

export const isDoor = (type: OpeningType): boolean => type.startsWith("door") || type === "rollup";

export function isFramedType(type: OpeningType): type is RoughOpeningType {
  return (FRAMED_OPENING_TYPES as string[]).includes(type);
}

/**
 * Rough opening in wall coordinates: s from the wall's left end seen from
 * outside, heights above the top of the subfloor. Null for a type that
 * isn't framed yet, or a door that isn't a standard MIDCO size.
 */
export function roughOpening(opening: Opening): { s0: number; s1: number; bottom: number; top: number } | null {
  if (!isFramedType(opening.type)) return null;
  if (opening.type === "window") {
    const allow = WINDOW_ROUGH_OPENING.value;
    const width = opening.width + allow.width;
    return {
      s0: opening.offset - width / 2,
      s1: opening.offset + width / 2,
      bottom: opening.sill - allow.bottom,
      top: opening.sill + opening.height + allow.top,
    };
  }
  // Coop openings are built to fit: the size given is the rough opening
  if (isCoopOpening(opening.type)) return { s0: opening.offset - opening.width / 2, s1: opening.offset + opening.width / 2, bottom: opening.sill, top: opening.sill + opening.height };
  // Site-built doors are made to fit: the buyer picks the opening itself
  if (opening.type === "door-barn-sitebuilt") return { s0: opening.offset - opening.width / 2, s1: opening.offset + opening.width / 2, bottom: 0, top: opening.height };
  const door = midcoDoor(opening.type === "door-double" ? "french" : "single", opening.width, opening.height, opening.swing);
  if (!door) return null;
  return { s0: opening.offset - door.roughWidth / 2, s1: opening.offset + door.roughWidth / 2, bottom: 0, top: door.roughHeight };
}
