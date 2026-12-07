// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — rafter ties and heel joints: 2021 IRC R802.5.2
//
// Transcribed from the owner's screenshots (ICC Digital Codes, Chapter 8):
//
//   R802.5.2.2      Wood rafter ties not less than 2 × 4, installed per Table
//                   R802.5.2(1), at most 24 in. on center.
//   Table R802.5.2(1)  Required number of 16d common nails per heel joint
//                   splice, by rafter slope, rafter spacing, ground snow load
//                   and roof span.
//   Table R802.5.2(2)  Adjustment factors where ties sit above the bottom of
//                   the attic.
//
// Footnotes applied:
//   a  10d common (3" × 0.148") may replace 16d common at 1.2 times the
//      count, rounded up to the next full nail.
//   e  The 20 psf column applies to a roof live load of 20 psf or less (the
//      design basis: SFPA Table 44's 20 psf).
//   f  Counts assume ties at the bottom of the attic; higher ties take the
//      Table R802.5.2(2) factor.
//   g  Based on 10 psf roof dead load (the design basis).
//
// Reading between rows and columns, which the table doesn't address: slopes
// read the next flatter row and spans and snow loads the next larger column,
// both of which need more nails.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

export const IRC_2021_R802_5_2 = "2021 IRC R802.5.2.2 and Table R802.5.2(1) (ICC Digital Codes, owner's screenshots)";

export const RAFTER_TIE_MIN = { nominal: "2x4", maxSpacing: 24 } as const;

const SLOPES = [3, 4, 5, 7, 9, 12] as const;
const SPACINGS = [12, 16, 19.2, 24] as const;
const SNOWS = [20, 30, 50, 70] as const;
const SPANS_FT = [12, 24, 36] as const;

// [slope][spacing] → 12 counts: snow 20, 30, 50, 70 × span 12, 24, 36 ft
const HEEL_NAILS: Record<(typeof SLOPES)[number], number[][]> = {
  3: [
    [3, 5, 8, 3, 6, 9, 5, 9, 13, 6, 12, 17],
    [4, 7, 10, 4, 8, 12, 6, 12, 17, 8, 15, 23],
    [4, 8, 12, 5, 10, 14, 7, 14, 21, 9, 18, 27],
    [5, 10, 15, 6, 12, 18, 9, 17, 26, 12, 23, 34],
  ],
  4: [
    [3, 4, 6, 3, 5, 7, 4, 7, 10, 5, 9, 13],
    [3, 5, 8, 3, 6, 9, 5, 9, 13, 6, 12, 17],
    [3, 6, 9, 4, 7, 11, 6, 11, 16, 7, 14, 21],
    [4, 8, 11, 5, 9, 13, 7, 13, 19, 9, 17, 26],
  ],
  5: [
    [3, 3, 5, 3, 4, 6, 3, 6, 8, 4, 7, 11],
    [3, 4, 6, 3, 5, 7, 4, 7, 11, 5, 9, 14],
    [3, 5, 7, 3, 6, 9, 5, 9, 13, 6, 11, 17],
    [3, 6, 9, 4, 7, 11, 6, 11, 16, 7, 14, 21],
  ],
  7: [
    [3, 3, 4, 3, 3, 4, 3, 4, 6, 3, 5, 8],
    [3, 3, 5, 3, 4, 5, 3, 5, 8, 4, 7, 10],
    [3, 4, 5, 3, 4, 6, 3, 6, 9, 4, 8, 12],
    [3, 5, 7, 3, 5, 8, 4, 8, 11, 5, 10, 15],
  ],
  9: [
    [3, 3, 3, 3, 3, 3, 3, 3, 5, 3, 4, 6],
    [3, 3, 4, 3, 3, 4, 3, 4, 6, 3, 5, 8],
    [3, 3, 4, 3, 4, 5, 3, 5, 7, 3, 6, 9],
    [3, 4, 5, 3, 4, 6, 3, 6, 9, 4, 8, 12],
  ],
  12: [
    [3, 3, 3, 3, 3, 3, 3, 3, 4, 3, 3, 5],
    [3, 3, 3, 3, 3, 3, 3, 3, 5, 3, 4, 6],
    [3, 3, 3, 3, 3, 4, 3, 4, 6, 3, 5, 7],
    [3, 3, 4, 3, 3, 5, 3, 5, 7, 3, 6, 9],
  ],
};

/** The cell as printed: slope row, spacing, snow and span columns exactly. */
export function heelNailsCell(slope: (typeof SLOPES)[number], spacing: (typeof SPACINGS)[number], snow: (typeof SNOWS)[number], spanFt: (typeof SPANS_FT)[number]): number {
  return HEEL_NAILS[slope][SPACINGS.indexOf(spacing)][SNOWS.indexOf(snow) * 3 + SPANS_FT.indexOf(spanFt)];
}

export interface HeelQuery {
  /** Rise per 12 */
  pitch: number;
  /** Rafter (and tie) spacing, inches */
  spacing: number;
  groundSnowPsf: number;
  /** Roof span between the bearing walls, inches */
  span: number;
  /** Table R802.5.2(2): tie height / ridge height above the wall top; 0 = at the plates */
  tieHeightRatio?: number;
}

export interface HeelNails {
  common16d: number;
  /** Footnote a */
  common10d: number;
}

/** 16d common nails per heel joint, or null outside the table (flatter than 3/12, over 70 psf, span over 36 ft, ties above 1/3). */
export function heelNails(q: HeelQuery): HeelNails | null {
  const slope = [...SLOPES].reverse().find((s) => q.pitch >= s - 1e-9);
  const spacing = SPACINGS.find((s) => q.spacing <= s + 1e-9);
  const snow = SNOWS.find((s) => q.groundSnowPsf <= s + 1e-9);
  const span = SPANS_FT.find((s) => q.span / 12 <= s + 1e-9);
  if (slope === undefined || spacing === undefined || snow === undefined || span === undefined) return null;
  const factor = tieAdjustment(q.tieHeightRatio ?? 0);
  if (factor === null) return null;
  const common16d = Math.ceil(heelNailsCell(slope, spacing, snow, span) * factor - 1e-9);
  return { common16d, common10d: Math.ceil(common16d * 1.2 - 1e-9) };
}

/**
 * Table R802.5.2(2). Hc/Hr of 0 (ties at the plates) needs none. Between
 * rows, the next larger ratio's factor. Over 1/3: engineered (null).
 */
export function tieAdjustment(ratio: number): number | null {
  if (ratio <= 1e-9) return 1;
  const rows: [number, number][] = [
    [1 / 10, 1.11],
    [1 / 6, 1.2],
    [1 / 5, 1.25],
    [1 / 4, 1.33],
    [1 / 3, 1.5],
  ];
  const row = rows.find(([r]) => ratio <= r + 1e-9);
  return row ? row[1] : null;
}
