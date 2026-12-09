// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the site: which way it faces, the gravel pad, the critter skirt
//
// Pure geometry and quantities from the spec, shared by the 3D view, the
// materials list and the inspector. Plan coordinates as everywhere else:
// centered on the origin, front toward +Z, width along X.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { lumberStock, requireStock } from "@/lib/structures/catalog";
import { CRITTER_SKIRT, GRAVEL_PAD } from "@/lib/structures/rules/site";
import type { StructureSpec } from "@/lib/structures/spec";

export type Facing = NonNullable<StructureSpec["site"]["facing"]>;

/** Compass points, clockwise from north, with their bearings (degrees) */
export const FACINGS: { id: Facing; label: string; bearing: number }[] = [
  { id: "N", label: "North", bearing: 0 },
  { id: "NE", label: "Northeast", bearing: 45 },
  { id: "E", label: "East", bearing: 90 },
  { id: "SE", label: "Southeast", bearing: 135 },
  { id: "S", label: "South", bearing: 180 },
  { id: "SW", label: "Southwest", bearing: 225 },
  { id: "W", label: "West", bearing: 270 },
  { id: "NW", label: "Northwest", bearing: 315 },
];

const facingBearing = (f: Facing) => FACINGS.find((x) => x.id === f)!.bearing;

/**
 * The plan direction [x, z] (unit vector) of a compass bearing, when the
 * front wall (+Z) faces `facing`. Seen from above with −Z at the top, a
 * bearing turns clockwise, as on a map.
 */
export function bearingDirection(facing: Facing, bearing: number): [number, number] {
  const a = ((bearing - facingBearing(facing)) * Math.PI) / 180;
  const x = -Math.sin(a);
  const z = Math.cos(a);
  return [Math.abs(x) < 1e-12 ? 0 : x, Math.abs(z) < 1e-12 ? 0 : z];
}

/** Which way each wall faces, for labels: front, back, left, right → compass point */
export function wallFacings(facing: Facing): Record<"front" | "back" | "left" | "right", Facing> {
  const at = (deg: number) => FACINGS[(((Math.round((facingBearing(facing) + deg) / 45) % 8) + 8) % 8)].id;
  // Seen from above, the right wall (+X) is 90° counterclockwise of the front (+Z)
  return { front: at(0), back: at(180), right: at(-90), left: at(90) };
}

// ── Gravel pad ──────────────────────────────────────────────────────────

export interface GravelPad {
  /** Pad size, inches: along X, along Z */
  x: number;
  z: number;
  /** Compacted depth, inches */
  depth: number;
  cubicYards: number;
  fabricSqFt: number;
  /** Treated 4×4 frame cuts, inches: two along X, two between them along Z */
  frameCuts: number[];
}

/** The pad a skids-on-gravel foundation stands on, unless it's already built */
export function gravelPad(spec: StructureSpec): GravelPad | null {
  if (spec.foundation.type !== "gravel-skids" || spec.foundation.existing) return null;
  const { past, depth, frame } = GRAVEL_PAD.value;
  const x = spec.width + 2 * past;
  const z = spec.depth + 2 * past;
  const timber = requireStock(lumberStock(frame, true)).width;
  return {
    x,
    z,
    depth,
    cubicYards: (x * z * depth) / 46656,
    fabricSqFt: (x * z) / 144,
    frameCuts: [x, x, z - 2 * timber, z - 2 * timber],
  };
}

// ── Critter skirt ───────────────────────────────────────────────────────

export interface CritterSkirt {
  /** Around the floor frame, inches */
  perimeter: number;
  /** Grade to the bottom of the floor frame, inches */
  drop: number;
  /** Width of the cloth: lap + drop + apron, inches */
  width: number;
  apron: number;
  /** Cloth, including a square patch at each corner where the aprons meet */
  sqFt: number;
}

/** The skirt, on a building that sits on skids (a raised coop on legs has none) */
export function critterSkirt(spec: StructureSpec): CritterSkirt | null {
  if (!spec.foundation.critterSkirt) return null;
  if (spec.foundation.type !== "skids" && spec.foundation.type !== "gravel-skids") return null;
  const { apron, lap } = CRITTER_SKIRT.value;
  const drop = requireStock(lumberStock(spec.foundation.skid, true)).thickness;
  const perimeter = 2 * (spec.width + spec.depth);
  const width = lap + drop + apron;
  return { perimeter, drop, width, apron, sqFt: (perimeter * width + 4 * apron * apron) / 144 };
}
