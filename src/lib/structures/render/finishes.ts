// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — finish colours
//
// The swatches the designer offers for siding, roofing and trim. The spec
// stores the id (spec.finishes.*Color); an id this list doesn't know draws
// in the first swatch's colour.
//
// Each wall can take its own siding and colour (finishes.perWall); doors,
// window frames and corner boards can take their own colour, or follow the
// trim.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { StructureSpec, WallId } from "@/lib/structures/spec";

export interface Swatch {
  id: string;
  label: string;
  hex: string;
}

export const SIDING_COLORS: Swatch[] = [
  { id: "barn-red", label: "Barn red", hex: "#8c2f25" },
  { id: "sage", label: "Sage", hex: "#8a9a7b" },
  { id: "slate-blue", label: "Slate blue", hex: "#566a7d" },
  { id: "cedar", label: "Cedar", hex: "#a8744a" },
  { id: "charcoal", label: "Charcoal", hex: "#3a3d40" },
  { id: "linen-white", label: "Linen white", hex: "#ebe6da" },
];

export const ROOF_COLORS: Swatch[] = [
  { id: "charcoal", label: "Charcoal", hex: "#4a4c4f" },
  { id: "weathered-gray", label: "Weathered gray", hex: "#6a6d70" },
  { id: "onyx-black", label: "Onyx black", hex: "#2a2b2d" },
  { id: "driftwood-brown", label: "Driftwood brown", hex: "#5d4a38" },
  { id: "forest-green", label: "Forest green", hex: "#3d5243" },
];

export const TRIM_COLORS: Swatch[] = [
  { id: "white", label: "White", hex: "#f4f2ec" },
  { id: "black", label: "Black", hex: "#26262a" },
  { id: "natural", label: "Natural", hex: "#c89f6b" },
];

export const swatchHex = (list: Swatch[], id: string): string => (list.find((s) => s.id === id) ?? list[0]).hex;

/** Doors: the trim colours, then paint colours */
export const DOOR_COLORS: Swatch[] = [
  ...TRIM_COLORS,
  { id: "barn-red", label: "Barn red", hex: "#8c2f25" },
  { id: "sage", label: "Sage", hex: "#8a9a7b" },
  { id: "slate-blue", label: "Slate blue", hex: "#566a7d" },
  { id: "charcoal", label: "Charcoal", hex: "#3a3d40" },
];

/** Window frames */
export const WINDOW_COLORS: Swatch[] = [
  { id: "white", label: "White", hex: "#f4f2ec" },
  { id: "black", label: "Black", hex: "#26262a" },
  { id: "bronze", label: "Bronze", hex: "#5a4632" },
];

export type Siding = StructureSpec["walls"]["siding"];

export const SIDING_LABELS: Record<Siding, string> = { "t1-11": "T1-11 panel", "lp-lap": "LP lap", "board-batten": "Board and batten" };

/** The siding on one wall: its own, or the building's */
export const wallSiding = (spec: StructureSpec, wall: WallId): Siding => spec.finishes.perWall?.[wall]?.siding ?? spec.walls.siding;

/** The siding colour id on one wall */
export const wallColor = (spec: StructureSpec, wall: WallId): string => spec.finishes.perWall?.[wall]?.color ?? spec.finishes.sidingColor;

/** Whether a wall looks different from the rest */
export const isAccentWall = (spec: StructureSpec, wall: WallId): boolean => wallSiding(spec, wall) !== spec.walls.siding || wallColor(spec, wall) !== spec.finishes.sidingColor;

/** Corner board face width (inches): 1×4 or 1×6 */
export const cornerBoardWidth = (spec: StructureSpec): number => (spec.finishes.cornerBoard === "1x6" ? 5.5 : 3.5);
