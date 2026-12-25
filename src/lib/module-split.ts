// ═══════════════════════════════════════════════════════════════════════════
// How wide one module of a tote rack can be
//
// Every module's front and back plates must come out of one 8' (96") 2×4.
// A standard bay is ~21" (4 wide → 91-1/2" plate). A sideways bay is
// 30-1/4" (HDX-size) or 32" (Greenmade-size) because the tote's long side
// faces out: 2 wide is a 65" / 68-1/2" plate, 3 wide (96-3/4" / 102") would
// no longer fit. Shared by the build engine (cut
// lists), the materials calculator, the job ticket diagram and DIY plans.
// ═══════════════════════════════════════════════════════════════════════════

export const MAX_MODULE_COLS = 4;
export const MAX_MODULE_COLS_SIDEWAYS = 2;

/** Most totes across one module for this orientation. */
export function maxModuleCols(orientation?: string | null): number {
  return orientation === "sideways" ? MAX_MODULE_COLS_SIDEWAYS : MAX_MODULE_COLS;
}

/**
 * Width split: greedy full modules, remainder last. A level stacked on a rack
 * passes the column it starts at, so it splits at the seams of the rack below
 * and its uprights land on uprights.
 */
export function splitModuleWidths(cols: number, orientation?: string | null, startCol = 0): number[] {
  const max = maxModuleCols(orientation);
  const mods: number[] = [];
  let remaining = cols;
  const toSeam = max - (startCol % max);
  if (toSeam < max && remaining > toSeam) {
    mods.push(toSeam);
    remaining -= toSeam;
  }
  while (remaining > max) {
    mods.push(max);
    remaining -= max;
  }
  if (remaining > 0) mods.push(remaining);
  return mods;
}

/**
 * Width the doubled uprights add to a rack: one extra 1-1/2" upright (2×4 or
 * 2×3 on edge) wherever two modules meet. The 2D and 3D views draw single
 * uprights, and tops are priced without it.
 */
export function seamWidthIn(cols: number, orientation?: string | null): number {
  return Math.max(0, splitModuleWidths(cols, orientation).length - 1) * 1.5;
}

/** Outside edges of every column of a rack, from its left end. Modules are
 *  their own frames, so uprights double up where two of them meet. */
export function moduleColumnEdges(
  cols: number,
  orientation: string | null | undefined,
  opening: number,
  postW: number,
): { left: number; right: number }[] {
  const edges: { left: number; right: number }[] = [];
  let x = 0;
  for (const modCols of splitModuleWidths(cols, orientation)) {
    for (let c = 0; c < modCols; c++) {
      const left = x + c * (opening + postW);
      edges.push({ left, right: left + opening + 2 * postW });
    }
    x += modCols * opening + (modCols + 1) * postW;
  }
  return edges;
}
