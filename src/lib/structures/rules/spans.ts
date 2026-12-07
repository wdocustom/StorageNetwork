// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — joist and rafter span tables
//
// SOURCE: Southern Forest Products Association, "Maximum Spans: Southern
// Pine Joists & Rafters", 2013 Edition (design values for visually graded
// Southern Pine effective June 1, 2013; SPIB Standard Grading Rules 2014 as
// modified by the AWC NDS). Spans "were determined on the same basis as
// those in the code-recognized Span Tables for Joists and Rafters ...
// published by the American Wood Council" (SFPA, p. 2).
//
// Transcribed from the owner-supplied PDF by parsing its text and checked
// against rendered images of pages 9, 22 and 23. Values below are the
// visually graded No.1 and No.2 columns, converted from feet-inches to
// inches (the feet-inches as printed are in each row's comment).
//
// ASSUMPTIONS stated by the source (pp. 3–4, and every table footnote):
//   • Maximum allowable HORIZONTAL span, inside to inside of bearings; for
//     sloping rafters, measured on the horizontal projection.
//   • Simple spans, uniformly distributed gravity load; no concentrated or
//     partition loads; wind uplift not considered.
//   • Deflection limit applies to live load only.
//   • Dead loads include the weight of the framing.
//   • Dry service unless the table is labelled wet-service (MC > 19%).
//   • Rafter "snow" live load is the roof snow load from the governing code
//     (not the ground snow load), CD = 1.15; construction (roof live) load
//     tables use CD = 1.25.
//   • A span marked * in the source is capped at 26'-0" by availability.
//
// Tables carried here (the rest of the publication can be added the same way):
//   Table 2   floor joists, 40 psf live, 10 psf dead, L/360, dry
//   Table 12  floor joists, 40 psf live, 10 psf dead, L/360, WET SERVICE
//   Tables 29–32  rafters, roof snow 20/30/40/50 psf, 10 psf dead, L/180
//                 (no ceiling attached), CD = 1.15
//   Table 44  rafters, 20 psf roof live (construction), 10 psf dead, L/180,
//             CD = 1.25
// The L/180 rafter tables in this publication cover 2×4–2×10 only.
//
// DESIGN_BASIS below (live load, wet service for treated floor joists, roof
// dead load, deflection limit and grade) was confirmed by the owner.
//
// Client-safe: no imports beyond types.
// ═══════════════════════════════════════════════════════════════════════════

import type { Nominal } from "@/lib/structures/catalog";

export type Grade = "No.1" | "No.2";
export type SpanSpacing = 12 | 16 | 19.2 | 24;
export const SPAN_SPACINGS: SpanSpacing[] = [12, 16, 19.2, 24];

export interface SpanTable {
  id: string;
  /** Table number in the source */
  table: number;
  title: string;
  source: string;
  /** spans[grade][size][i] for SPAN_SPACINGS[i], inches */
  spans: Record<Grade, Partial<Record<Nominal, number[]>>>;
}

const SFPA_2013 = "SFPA, Maximum Spans: Southern Pine Joists & Rafters, 2013 Edition";

function table(n: number, title: string, spans: SpanTable["spans"]): Omit<SpanTable, "id"> {
  return { table: n, title, source: `${SFPA_2013}, Table ${n}`, spans };
}

const RAW = {
  "floor-40-10-dry": table(2, "FLOOR JOISTS - 40 PSF LIVE LOAD, 10 PSF DEAD LOAD, 360 DEFLECTION", {
    "No.1": {
      "2x6": [129, 117, 110, 102], // 10-9 9-9 9-2 8-6
      "2x8": [170, 154, 145, 135], // 14-2 12-10 12-1 11-3
      "2x10": [216, 193, 176, 157], // 18-0 16-1 14-8 13-1
      "2x12": [263, 229, 209, 187], // 21-11 19-1 17-5 15-7
    },
    "No.2": {
      "2x6": [123, 112, 102, 91], // 10-3 9-4 8-6 7-7
      "2x8": [162, 142, 130, 116], // 13-6 11-10 10-10 9-8
      "2x10": [194, 168, 154, 137], // 16-2 14-0 12-10 11-5
      "2x12": [229, 198, 181, 162], // 19-1 16-6 15-1 13-6
    },
  }),
  "floor-40-10-wet": table(12, "WET-SERVICE FLOOR JOISTS - 40 PSF LIVE LOAD, 10 PSF DEAD LOAD, 360 DEFLECTION", {
    "No.1": {
      "2x6": [124, 113, 106, 98], // 10-4 9-5 8-10 8-2
      "2x8": [164, 149, 139, 124], // 13-8 12-5 11-7 10-4
      "2x10": [209, 190, 176, 157], // 17-5 15-10 14-8 13-1
      "2x12": [254, 229, 209, 187], // 21-2 19-1 17-5 15-7
    },
    "No.2": {
      "2x6": [119, 108, 102, 91], // 9-11 9-0 8-6 7-7
      "2x8": [157, 142, 130, 116], // 13-1 11-10 10-10 9-8
      "2x10": [194, 168, 154, 137], // 16-2 14-0 12-10 11-5
      "2x12": [229, 198, 181, 162], // 19-1 16-6 15-1 13-6
    },
  }),
  "rafter-snow20-d10-l180": table(29, "RAFTERS - 20 PSF LIVE LOAD, 10 PSF DEAD LOAD, 180 DEFLECTION, CD = 1.15 (SNOW)", {
    "No.1": {
      "2x4": [130, 118, 110, 99], // 10-10 9-10 9-2 8-3
      "2x6": [204, 180, 164, 147], // 17-0 15-0 13-8 12-3
      "2x8": [264, 228, 208, 186], // 22-0 19-0 17-4 15-6
      "2x10": [308, 267, 244, 218], // 25-8 22-3 20-4 18-2
    },
    "No.2": {
      "2x4": [119, 103, 94, 84], // 9-11 8-7 7-10 7-0
      "2x6": [179, 155, 141, 127], // 14-11 12-11 11-9 10-7
      "2x8": [227, 196, 179, 160], // 18-11 16-4 14-11 13-4
      "2x10": [269, 233, 213, 190], // 22-5 19-5 17-9 15-10
    },
  }),
  "rafter-snow30-d10-l180": table(30, "RAFTERS - 30 PSF LIVE LOAD, 10 PSF DEAD LOAD, 180 DEFLECTION, CD = 1.15 (SNOW)", {
    "No.1": {
      "2x4": [114, 103, 95, 85], // 9-6 8-7 7-11 7-1
      "2x6": [178, 156, 142, 127], // 14-10 13-0 11-10 10-7
      "2x8": [228, 198, 181, 161], // 19-0 16-6 15-1 13-5
      "2x10": [267, 231, 211, 189], // 22-3 19-3 17-7 15-9
    },
    "No.2": {
      "2x4": [103, 90, 82, 73], // 8-7 7-6 6-10 6-1
      "2x6": [155, 134, 122, 110], // 12-11 11-2 10-2 9-2
      "2x8": [196, 170, 155, 139], // 16-4 14-2 12-11 11-7
      "2x10": [233, 202, 184, 165], // 19-5 16-10 15-4 13-9
    },
  }),
  "rafter-snow40-d10-l180": table(31, "RAFTERS - 40 PSF LIVE LOAD, 10 PSF DEAD LOAD, 180 DEFLECTION, CD = 1.15 (SNOW)", {
    "No.1": {
      "2x4": [103, 94, 85, 76], // 8-7 7-10 7-1 6-4
      "2x6": [161, 139, 127, 114], // 13-5 11-7 10-7 9-6
      "2x8": [204, 177, 161, 144], // 17-0 14-9 13-5 12-0
      "2x10": [239, 207, 189, 169], // 19-11 17-3 15-9 14-1
    },
    "No.2": {
      "2x4": [92, 80, 73, 65], // 7-8 6-8 6-1 5-5
      "2x6": [139, 120, 110, 98], // 11-7 10-0 9-2 8-2
      "2x8": [176, 152, 139, 124], // 14-8 12-8 11-7 10-4
      "2x10": [208, 181, 165, 147], // 17-4 15-1 13-9 12-3
    },
  }),
  "rafter-snow50-d10-l180": table(32, "RAFTERS - 50 PSF LIVE LOAD, 10 PSF DEAD LOAD, 180 DEFLECTION, CD = 1.15 (SNOW)", {
    "No.1": {
      "2x4": [96, 85, 78, 70], // 8-0 7-1 6-6 5-10
      "2x6": [147, 127, 116, 104], // 12-3 10-7 9-8 8-8
      "2x8": [186, 161, 147, 132], // 15-6 13-5 12-3 11-0
      "2x10": [218, 189, 172, 154], // 18-2 15-9 14-4 12-10
    },
    "No.2": {
      "2x4": [84, 73, 67, 60], // 7-0 6-1 5-7 5-0
      "2x6": [127, 110, 100, 89], // 10-7 9-2 8-4 7-5
      "2x8": [160, 139, 127, 113], // 13-4 11-7 10-7 9-5
      "2x10": [190, 165, 150, 135], // 15-10 13-9 12-6 11-3
    },
  }),
  "rafter-live20-d10-l180": table(44, "RAFTERS - 20 PSF LIVE LOAD, 10 PSF DEAD LOAD, 180 DEFLECTION, CD = 1.25", {
    "No.1": {
      "2x4": [130, 118, 111, 103], // 10-10 9-10 9-3 8-7
      "2x6": [204, 186, 171, 153], // 17-0 15-6 14-3 12-9
      "2x8": [269, 238, 217, 194], // 22-5 19-10 18-1 16-2
      "2x10": [312, 278, 254, 227], // 26-0 23-2 21-2 18-11
    },
    "No.2": {
      "2x4": [124, 108, 98, 88], // 10-4 9-0 8-2 7-4
      "2x6": [187, 162, 147, 132], // 15-7 13-6 12-3 11-0
      "2x8": [236, 205, 187, 167], // 19-8 17-1 15-7 13-11
      "2x10": [281, 243, 222, 198], // 23-5 20-3 18-6 16-6
    },
  }),
} satisfies Record<string, Omit<SpanTable, "id">>;

export type SpanTableId = keyof typeof RAW;

export const SPAN_TABLES: Record<SpanTableId, SpanTable> = Object.fromEntries(
  Object.entries(RAW).map(([id, t]) => [id, { id, ...t }]),
) as Record<SpanTableId, SpanTable>;

/**
 * The design basis the engine sizes against, confirmed by the owner; the
 * plan set prints it.
 */
export const DESIGN_BASIS = {
  species: "Southern Pine",
  grade: "No.2" as Grade,
  floorLiveLoadPsf: 40,
  floorDeadLoadPsf: 10,
  /** Treated floor framing near grade: wet-service table (the more conservative of the two) */
  floorTable: "floor-40-10-wet" as SpanTableId,
  /** Loft joists: the same loads, indoors and untreated, so the dry-service table */
  loftTable: "floor-40-10-dry" as SpanTableId,
  roofDeadLoadPsf: 10,
  /** No ceiling attached to the rafters: L/180 */
  rafterDeflection: 180,
  source: SFPA_2013,
  confirmed: true,
} as const;

/** Rafter table for a roof snow load tier. 0 means no snow: the 20 psf roof live (construction) table governs. */
export const RAFTER_TABLE_FOR_SNOW: Record<0 | 20 | 30 | 40 | 50, SpanTableId[]> = {
  // A no-snow roof still carries 20 psf roof live load. Checked against
  // both the construction-load table and the 20 psf snow table, taking the
  // shorter span, until the owner picks one.
  0: ["rafter-live20-d10-l180", "rafter-snow20-d10-l180"],
  20: ["rafter-snow20-d10-l180"],
  30: ["rafter-snow30-d10-l180"],
  40: ["rafter-snow40-d10-l180"],
  50: ["rafter-snow50-d10-l180"],
};

/**
 * Maximum horizontal span (inches) for a member, or null when no table
 * covers the size/spacing: never interpolated or extrapolated. Several
 * tables → the smallest span.
 */
export function maxSpan(tables: SpanTableId[], size: Nominal, spacing: number, grade: Grade = DESIGN_BASIS.grade): number | null {
  const i = SPAN_SPACINGS.indexOf(spacing as SpanSpacing);
  if (i < 0 || tables.length === 0) return null;
  let best: number | null = null;
  for (const id of tables) {
    const row = SPAN_TABLES[id].spans[grade][size];
    if (!row) return null;
    best = best === null ? row[i] : Math.min(best, row[i]);
  }
  return best;
}
