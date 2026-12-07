// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — finish colours
//
// The swatches the designer offers for siding, roofing and trim. The spec
// stores the id (spec.finishes.*Color); an id this list doesn't know draws
// in the first swatch's colour.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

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
