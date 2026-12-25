// ═══════════════════════════════════════════════════════════════════════════
// Racks stacked on a rack, in an order or a quote
//
// Under a peaked ceiling one rack carries smaller levels that step in toward
// the peak (fitUnderPeak in @/lib/sloped-ceiling). In an order every level is
// its own line, so pricing, cut lists and materials treat it like any rack,
// and `onTop` says it stands on the line before it. The floor-standing rack
// comes first, then its levels from the bottom up.
// ═══════════════════════════════════════════════════════════════════════════

export interface OnTop {
  /** Columns of the floor-standing rack to the left of this level */
  col: number;
  /** Height this level adds to the rack, in inches */
  addsIn: number;
}

interface Line {
  onTop?: OnTop | null;
}

/** An untrusted `onTop` (saved quote, link), or undefined. */
export function parseOnTop(raw: unknown): OnTop | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { col, addsIn } = raw as Record<string, unknown>;
  if (typeof col !== "number" || !Number.isInteger(col) || col < 0 || col > 40) return undefined;
  if (typeof addsIn !== "number" || !(addsIn > 0 && addsIn < 200)) return undefined;
  return { col, addsIn };
}

/** Index of the floor-standing rack that carries the line at `index` (itself when it stands on the floor). */
export function floorIndex(items: readonly Line[], index: number): number {
  let i = index;
  while (i > 0 && items[i]?.onTop) i--;
  return i;
}

/** The levels standing on the floor rack at `index`, bottom to top. */
export function levelsOn<T extends Line>(items: readonly T[], index: number): T[] {
  let end = index + 1;
  while (end < items.length && items[end].onTop) end++;
  return items.slice(index + 1, end);
}

/** Lines that stand on the floor: what a person would count as units. */
export function floorLines<T extends Line>(items: readonly T[]): T[] {
  return items.filter((it) => !it.onTop);
}

/** Position of a line among the floor-standing ones (its levels share its number and letter). */
export function floorNumber(items: readonly Line[], index: number): number {
  return floorLines(items.slice(0, index + 1)).length - 1;
}

/** The order without the line at `index` and whatever stands on it. */
export function withoutLine<T extends Line>(items: readonly T[], index: number): T[] {
  return items.filter((_, i) => i < index || i > index + levelsOn(items, index).length);
}

/** Every rack once per quantity, each with its own levels. */
export function expandQuantities<T extends Line & { quantity?: number }>(items: readonly T[]): T[] {
  return items.flatMap((item, i) =>
    item.onTop ? [] : Array.from({ length: item.quantity || 1 }, () => [item, ...levelsOn(items, i)]).flat(),
  );
}

/** "5×7", or with levels "5×7 with 3×1 + 1×1 on top" */
export function stackSizeLabel(rack: { cols: number; rows: number }, levels: readonly { cols: number; rows: number }[]): string {
  const size = (u: { cols: number; rows: number }) => `${u.cols}×${u.rows}`;
  return levels.length > 0 ? `${size(rack)} with ${levels.map(size).join(" + ")} on top` : size(rack);
}
