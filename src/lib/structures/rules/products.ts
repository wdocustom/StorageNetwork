// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — door and window products the plans assume, and their rough
// openings
//
// Doors: MIDCO Building Products, 2026/2027 Product Catalog, p. 19
// ("Standard Door" and "French Door" frame tables). A door is named by its
// standard size (the slab: 35-3/4 × 79-1/4 is a 3/0 × 6/8); the catalog gives
// the actual frame, inswing and outswing, and the rough opening:
//   "For Rough Opening height add 1/2"" and "For Rough Opening width add 1"".
//
// Windows: MIDCO aluminum shed windows (catalog pp. 13, 16, 35–39) are sold
// by their exact unit size; the rough opening is the unit plus 1/2" in width
// and height (1/4" a side). The catalog doesn't say this; the owner relayed
// it from a MIDCO sales rep, so its status is `owner`.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

export const MIDCO_2026 = "MIDCO Building Products 2026/2027 Product Catalog";

export type Swing = "in" | "out";

/** Standard door height (slab) → actual frame height [inswing, outswing] */
const FRAME_HEIGHT: [number, number, number][] = [
  [79.25, 82, 81.25],
  [78, 80.75, 80],
  [77, 79.75, 79],
  [74, 76.75, 76],
  [73, 75.75, 75],
  [72, 74.75, 74],
  [70, 72.75, 72],
];

/** Standard (single) door width → actual frame width */
const SINGLE_FRAME_WIDTH: [number, number][] = [
  [41.75, 43.5],
  [35.75, 37.5],
  [33.75, 35.5],
  [31.75, 33.5],
  [30.5, 32.25],
  [29.75, 31.5],
];

/** French (double) door standard width → actual frame width */
const FRENCH_FRAME_WIDTH: [number, number][] = [
  [72, 74],
  [68, 70],
  [64, 66],
  [60, 62],
];

/** Stock notes printed beside each size; the catalog stocks not every width at every height. */
export const DOOR_STOCK_NOTES: Record<number, string> = {
  79.25: "6/8: stock in all widths",
  78: "6/6: stock in all widths except 2/6 and fiberglass 2/10",
  77: "6/5: stock in 2/10 width only",
  74: "6/2: stock in 2/6 and 3/0 widths only (French: 3/0)",
  73: "6/1: stock in 2/8 width only",
  72: "6/0: stock in 2/6 and 3/0 widths only (French: 3/0)",
  70: "5/10: stock in 2/6 and 3/0 widths only",
};

export const DOOR_ROUGH_OPENING_ADD = { width: 1, height: 0.5 } as const;
export const WINDOW_ROUGH_OPENING_ADD = { width: 0.5, height: 0.5 } as const;

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export interface DoorFrame {
  frameWidth: number;
  frameHeight: number;
  roughWidth: number;
  roughHeight: number;
}

/** Frame and rough opening for a standard MIDCO door size, or null when it isn't one. */
export function midcoDoor(kind: "single" | "french", width: number, height: number, swing: Swing): DoorFrame | null {
  const w = (kind === "single" ? SINGLE_FRAME_WIDTH : FRENCH_FRAME_WIDTH).find(([s]) => near(s, width));
  const h = FRAME_HEIGHT.find(([s]) => near(s, height));
  if (!w || !h) return null;
  const frameWidth = w[1];
  const frameHeight = swing === "in" ? h[1] : h[2];
  return { frameWidth, frameHeight, roughWidth: frameWidth + DOOR_ROUGH_OPENING_ADD.width, roughHeight: frameHeight + DOOR_ROUGH_OPENING_ADD.height };
}

export const MIDCO_DOOR_SIZES = {
  widths: { single: SINGLE_FRAME_WIDTH.map(([s]) => s), french: FRENCH_FRAME_WIDTH.map(([s]) => s) },
  heights: FRAME_HEIGHT.map(([s]) => s),
};

/**
 * MIDCO aluminum windows, width × height as listed (single pane, playhouse,
 * double pane, Florida approved, chicken coop and black vertical slider).
 * Vinyl lines are left out: the +1/2" rule is for the exact-size aluminum units.
 */
export const MIDCO_WINDOW_SIZES: [number, number][] = [
  [14, 21],
  [14, 27],
  [18, 23],
  [18, 27],
  [22, 27],
  [22, 36],
  [24, 27],
  [24, 36],
  [30, 36],
  [36, 36],
];

export const isMidcoWindow = (width: number, height: number) => MIDCO_WINDOW_SIZES.some(([w, h]) => near(w, width) && near(h, height));
