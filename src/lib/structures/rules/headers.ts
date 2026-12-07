// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — headers: IRC 2021 R602.7
//
// Transcribed from the owner's screen recordings of the 2021 IRC (ICC
// Digital Codes), Chapter 6:
//
//   Table R602.7(1)  Girder spans and header spans for exterior bearing
//                    walls, "Roof and ceiling" rows only (a shed has no
//                    floor above), 30, 50 and 70 psf ground snow. A site
//                    over 70 psf falls outside the table.
//   R602.7.4         Nonbearing walls: a single flat 2×4 header for openings
//                    up to 8 ft wide when the parallel nailing surface above
//                    is no more than 24 in. away.
//   Table R602.7.5   Minimum full-height studs at each end of headers in
//                    exterior walls.
//
// Footnotes of Table R602.7(1) as applied here:
//   b  No.2 Douglas fir-larch, hem-fir, Southern pine and spruce-pine-fir.
//   c  Building width is measured perpendicular to the ridge; widths between
//      those shown may be interpolated.
//   d  NJ = jack studs required at each end.
//   e  Use the 30 psf column when the ground snow load is under 30 psf and
//      the roof live load is 20 psf or less (it is: SFPA Table 44's 20 psf).
//   f  Spans assume the top of the header is laterally braced by
//      perpendicular framing. Where it isn't (cripple studs bearing on it),
//      2×8, 2×10 and 2×12 header spans are multiplied by 0.70.
//
// "Span" is the header's clear span: the rough opening width.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { Nominal } from "@/lib/structures/catalog";

export const IRC_2021_R602_7 = "2021 IRC Table R602.7(1), Roof and ceiling (ICC Digital Codes, owner's recordings)";
export const IRC_2021_R602_7_4 = "2021 IRC R602.7.4 Nonbearing walls";
export const IRC_2021_R602_7_5 = "2021 IRC Table R602.7.5";

export type HeaderSize = "2x4" | "2x6" | "2x8" | "2x10" | "2x12";
export type HeaderPlies = 1 | 2 | 3 | 4;
/** Ground snow columns transcribed */
export type GroundSnowColumn = 30 | 50 | 70;
export const HEADER_WIDTHS_FT = [12, 24, 36] as const;

/** [span ft, span in, NJ] for building widths 12, 24, 36 ft */
type Cell = [number, number, number];
type Row = [Cell, Cell, Cell];

// Table R602.7(1), Roof and ceiling. Key: `${plies}-${size}`.
const RAW: Record<GroundSnowColumn, Record<string, Row>> = {
  30: {
    "1-2x6": [[4, 0, 1], [3, 1, 2], [2, 7, 2]],
    "1-2x8": [[5, 1, 2], [3, 11, 2], [3, 3, 2]],
    "1-2x10": [[6, 0, 2], [4, 8, 2], [3, 11, 2]],
    "1-2x12": [[7, 1, 2], [5, 5, 2], [4, 7, 3]],
    "2-2x4": [[4, 0, 1], [3, 1, 1], [2, 7, 1]],
    "2-2x6": [[6, 0, 1], [4, 7, 1], [3, 10, 1]],
    "2-2x8": [[7, 7, 1], [5, 9, 1], [4, 10, 2]],
    "2-2x10": [[9, 0, 1], [6, 10, 2], [5, 9, 2]],
    "2-2x12": [[10, 7, 2], [8, 1, 2], [6, 10, 2]],
    "3-2x8": [[9, 5, 1], [7, 3, 1], [6, 1, 1]],
    "3-2x10": [[11, 3, 1], [8, 7, 1], [7, 3, 2]],
    "3-2x12": [[13, 2, 1], [10, 1, 2], [8, 6, 2]],
    "4-2x8": [[10, 11, 1], [8, 4, 1], [7, 0, 1]],
    "4-2x10": [[12, 11, 1], [9, 11, 1], [8, 4, 1]],
    "4-2x12": [[15, 3, 1], [11, 8, 1], [9, 10, 2]],
  },
  50: {
    "1-2x6": [[3, 5, 1], [2, 8, 2], [2, 3, 2]],
    "1-2x8": [[4, 4, 2], [3, 4, 2], [2, 10, 2]],
    "1-2x10": [[5, 2, 2], [4, 0, 2], [3, 4, 3]],
    "1-2x12": [[6, 1, 2], [4, 8, 3], [3, 11, 3]],
    "2-2x4": [[3, 5, 1], [2, 7, 1], [2, 2, 1]],
    "2-2x6": [[5, 1, 1], [3, 11, 1], [3, 3, 2]],
    "2-2x8": [[6, 5, 1], [5, 0, 2], [4, 2, 2]],
    "2-2x10": [[7, 8, 2], [5, 11, 2], [4, 11, 2]],
    "2-2x12": [[9, 0, 2], [6, 11, 2], [5, 10, 2]],
    "3-2x8": [[8, 1, 1], [6, 3, 1], [5, 3, 2]],
    "3-2x10": [[9, 7, 1], [7, 4, 2], [6, 2, 2]],
    "3-2x12": [[11, 3, 2], [8, 8, 2], [7, 4, 2]],
    "4-2x8": [[9, 4, 1], [7, 2, 1], [6, 0, 1]],
    "4-2x10": [[11, 1, 1], [8, 6, 1], [7, 2, 2]],
    "4-2x12": [[13, 0, 1], [10, 0, 2], [8, 5, 2]],
  },
  70: {
    "1-2x6": [[3, 0, 2], [2, 4, 2], [2, 0, 2]],
    "1-2x8": [[3, 10, 2], [3, 0, 2], [2, 6, 3]],
    "1-2x10": [[4, 7, 2], [3, 6, 3], [3, 0, 3]],
    "1-2x12": [[5, 5, 2], [4, 2, 3], [3, 6, 3]],
    "2-2x4": [[3, 0, 1], [2, 4, 1], [2, 0, 1]],
    "2-2x6": [[4, 6, 1], [3, 6, 2], [2, 11, 2]],
    "2-2x8": [[5, 9, 1], [4, 5, 2], [3, 9, 2]],
    "2-2x10": [[6, 9, 2], [5, 3, 2], [4, 5, 2]],
    "2-2x12": [[8, 0, 2], [6, 2, 2], [5, 2, 3]],
    "3-2x8": [[7, 2, 1], [5, 6, 2], [4, 8, 2]],
    "3-2x10": [[8, 6, 1], [6, 7, 2], [5, 6, 2]],
    "3-2x12": [[10, 0, 2], [7, 9, 2], [6, 6, 2]],
    "4-2x8": [[8, 3, 1], [6, 4, 1], [5, 4, 2]],
    "4-2x10": [[9, 10, 1], [7, 7, 2], [6, 4, 2]],
    "4-2x12": [[11, 7, 1], [8, 11, 2], [7, 6, 2]],
  },
};

export interface HeaderCell {
  /** Inches */
  span: number;
  nj: number;
}

/** The table cell as printed (inches), or null when the table has no such row. */
export function headerCell(plies: HeaderPlies, size: HeaderSize, snow: GroundSnowColumn, widthIndex: 0 | 1 | 2): HeaderCell | null {
  const row = RAW[snow][`${plies}-${size}`];
  if (!row) return null;
  const [ft, inch, nj] = row[widthIndex];
  return { span: ft * 12 + inch, nj };
}

/** Footnote e: under 30 psf uses the 30 column. Over 70 is outside the table. */
export function groundSnowColumn(groundSnowPsf: number): GroundSnowColumn | null {
  if (groundSnowPsf <= 30) return 30;
  if (groundSnowPsf <= 50) return 50;
  if (groundSnowPsf <= 70) return 70;
  return null;
}

export interface HeaderLookup {
  groundSnowPsf: number;
  /** Building width perpendicular to the ridge, inches */
  buildingWidth: number;
  /** Footnote f: cripple studs bear on the header */
  crippledAbove: boolean;
}

/**
 * Allowable span (inches) and jacks per end for a header, or null outside
 * the table. Widths under 12 ft read the 12 ft column (a narrower building
 * loads the header less); widths between columns interpolate the span
 * (footnote c) and take the larger NJ of the two columns.
 */
export function headerCapacity(plies: HeaderPlies, size: HeaderSize, q: HeaderLookup): HeaderCell | null {
  const snow = groundSnowColumn(q.groundSnowPsf);
  if (snow === null) return null;
  const ft = q.buildingWidth / 12;
  if (ft > HEADER_WIDTHS_FT[2] + 1e-9) return null;
  const cells = [0, 1, 2].map((i) => headerCell(plies, size, snow, i as 0 | 1 | 2));
  if (cells.some((c) => c === null)) return null;
  const [c12, c24, c36] = cells as HeaderCell[];
  let span: number;
  let nj: number;
  if (ft <= 12) {
    span = c12.span;
    nj = c12.nj;
  } else {
    const [a, b, w0] = ft <= 24 ? [c12, c24, 12] : [c24, c36, 24];
    const t = (ft - w0) / 12;
    span = a.span + (b.span - a.span) * t;
    nj = Math.max(a.nj, b.nj);
  }
  if (q.crippledAbove && (size === "2x8" || size === "2x10" || size === "2x12")) span *= 0.7;
  return { span, nj };
}

// ── R602.7.4 ───────────────────────────────────────────────────────────

export const NONBEARING_FLAT_HEADER = {
  /** Single flat 2×4 */
  size: "2x4" as Nominal,
  /** Openings up to 8 ft wide */
  maxWidth: 96,
  /** Vertical distance to the parallel nailing surface above, at most */
  maxGapAbove: 24,
  source: IRC_2021_R602_7_4,
} as const;

// ── Table R602.7.5 ─────────────────────────────────────────────────────

export type WindColumn = "under-140B-130C" | "115B";

/** [max header span ft, full-height studs at each end] */
const FULL_HEIGHT: Record<WindColumn, [number, number][]> = {
  "under-140B-130C": [[4, 1], [6, 2], [8, 2], [10, 3], [12, 3], [14, 3], [16, 4], [18, 4]],
  "115B": [[4, 1], [6, 1], [8, 1], [10, 2], [12, 2], [14, 2], [16, 2], [18, 2]],
};

/**
 * Which column of Table R602.7.5 applies. Null when the wind is beyond the
 * table. An unknown speed or exposure reads the first column, the one that
 * needs more studs; it holds below 140 mph Exposure B / 130 mph Exposure C,
 * a limit the plan set states.
 */
export function windColumn(windMph: number | undefined, exposure: "B" | "C" | undefined): WindColumn | null {
  if (windMph === undefined) return "under-140B-130C";
  if (exposure === "C" ? windMph >= 130 : windMph >= 140) return null;
  if (exposure === "B" && windMph <= 115) return "115B";
  return "under-140B-130C";
}

/**
 * Full-height studs (king studs) at each end of a header of this clear span
 * (inches). Footnote a: between rows, the larger span's row. Null over 18 ft.
 */
export function fullHeightStuds(span: number, column: WindColumn): number | null {
  const ft = span / 12;
  const row = FULL_HEIGHT[column].find(([max]) => ft <= max + 1e-9);
  return row ? row[1] : null;
}
