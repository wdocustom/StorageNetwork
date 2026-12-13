// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — fastening: 2021 IRC Table R602.3(1)
//
// Transcribed as printed from the owner's screenshots (ICC Digital Codes),
// for the steps and drawings phases. Only the items a stick-framed shed
// uses. Each item lists its alternatives ("or" in the table): any one
// satisfies it. Footnotes kept where they change what's printed.
//
// Item 4's heel joint nailing points to Table R802.5.2(1): see
// rules/rafter-ties.ts.
//
// Server-only: steps carry the rows they use, as data.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";

export const IRC_2021_T602_3_1 = "2021 IRC Table R602.3(1) Fastening schedule";

export interface FasteningRow {
  /** Alternatives; any one */
  fasteners: string[];
  /** Spacing and location, as printed */
  where: string;
}

export interface FasteningItem {
  item: number;
  description: string;
  rows: FasteningRow[];
}

const BOX_8D = '8d box (2 1/2" × 0.113")';
const COMMON_8D = '8d common (2 1/2" × 0.131")';
const BOX_10D = '10d box (3" × 0.128")';
const COMMON_10D = '10d common (3" × 0.148")';
const BOX_16D = '16d box (3 1/2" × 0.135")';
const COMMON_16D = '16d common (3 1/2" × 0.162")';
const NAIL_3_131 = '3" × 0.131" nails';

export const FASTENING: Record<string, FasteningItem> = {
  // ── Roof ──────────────────────────────────────────────────────────────
  "blocking-to-plate": {
    item: 1,
    description: "Blocking between ceiling joists, rafters or trusses to top plate or other framing below",
    rows: [{ fasteners: [`4-${BOX_8D}`, `3-${COMMON_8D}`, `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "Toe nail" }],
  },
  "blocking-between-rafters": {
    item: 1,
    description: "Blocking between rafters or truss not at the wall top plates, to rafter or truss",
    rows: [
      { fasteners: [`2-${COMMON_8D}`, `2-${NAIL_3_131}`], where: "Each end toe nail" },
      { fasteners: [`2-${COMMON_16D}`, `3-${NAIL_3_131}`], where: "End nail" },
    ],
  },
  "ceiling-joist-to-plate": {
    item: 2,
    description: "Ceiling joists to top plate",
    rows: [{ fasteners: [`4-${BOX_8D}`, `3-${COMMON_8D}`, `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "Per joist, toe nail" }],
  },
  "collar-tie-to-rafter": {
    item: 5,
    description: "Collar tie to rafter, face nail",
    rows: [{ fasteners: [`4-${BOX_10D}`, `3-${COMMON_10D}`, `4-${NAIL_3_131}`], where: "Face nail each rafter" }],
  },
  "rafter-to-plate": {
    item: 6,
    description: "Rafter or roof truss to plate",
    rows: [
      {
        fasteners: [`3-${BOX_16D}`, `3-${COMMON_10D}`, `4-${BOX_10D}`, `4-${NAIL_3_131}`],
        // Footnote i: where the rafter is fastened to an adjacent parallel
        // ceiling joist, two toe nails on one side of the rafter and toe nails
        // from the ceiling joist to the top plate; no toe nail on the opposite side.
        where: "2 toe nails on one side and 1 toe nail on opposite side of each rafter or truss",
      },
    ],
  },
  "rafter-to-ridge": {
    item: 7,
    description: 'Roof rafters to ridge, valley or hip rafters or roof rafter to minimum 2" ridge beam',
    rows: [
      { fasteners: [`4-${BOX_16D}`, `3-${COMMON_10D}`, `4-${BOX_10D}`, `4-${NAIL_3_131}`], where: "Toe nail" },
      { fasteners: [`3-${BOX_16D}`, `2-${COMMON_16D}`, `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "End nail" },
    ],
  },

  // ── Wall ──────────────────────────────────────────────────────────────
  "stud-to-stud": {
    item: 8,
    description: "Stud to stud (not at braced wall panels)",
    rows: [
      { fasteners: [COMMON_16D], where: '24" o.c. face nail' },
      { fasteners: [BOX_10D, NAIL_3_131], where: '16" o.c. face nail' },
    ],
  },
  "corner-studs": {
    item: 9,
    description: "Stud to stud and abutting studs at intersecting wall corners (at braced wall panels)",
    rows: [
      { fasteners: [BOX_16D, NAIL_3_131], where: '12" o.c. face nail' },
      { fasteners: [COMMON_16D], where: '16" o.c. face nail' },
    ],
  },
  "built-up-header": {
    item: 10,
    description: 'Built-up header (2" to 2" header with 1/2" spacer)',
    rows: [
      { fasteners: [COMMON_16D], where: '16" o.c. each edge face nail' },
      { fasteners: [BOX_16D], where: '12" o.c. each edge face nail' },
    ],
  },
  "header-to-stud": {
    item: 11,
    description: "Continuous header to stud",
    rows: [{ fasteners: [`5-${BOX_8D}`, `4-${COMMON_8D}`, `4-${BOX_10D}`], where: "Toe nail" }],
  },
  "king-to-header": {
    item: 12,
    description: "Adjacent full-height stud to end of header",
    rows: [{ fasteners: [`4-${BOX_16D}`, `3-${COMMON_16D}`, `4-${BOX_10D}`, `4-${NAIL_3_131}`], where: "End nail" }],
  },
  "top-plate-to-top-plate": {
    item: 13,
    description: "Top plate to top plate",
    rows: [
      { fasteners: [COMMON_16D], where: '16" o.c. face nail' },
      { fasteners: [BOX_10D, NAIL_3_131], where: '12" o.c. face nail' },
    ],
  },
  "top-plate-splice": {
    item: 14,
    description: "Double top plate splice",
    rows: [
      {
        fasteners: [`8-${COMMON_16D}`, `12-${BOX_16D}`, `12-${BOX_10D}`, `12-3" × 0.131" nails`],
        where: 'Face nail on each side of end joint (minimum 24" lap splice length each side of end joint)',
      },
    ],
  },
  "bottom-plate-to-floor": {
    item: 15,
    description: "Bottom plate to joist, rim joist, band joist or blocking (not at braced wall panels)",
    rows: [
      { fasteners: [COMMON_16D], where: '16" o.c. face nail' },
      { fasteners: [BOX_16D, NAIL_3_131], where: '12" o.c. face nail' },
    ],
  },
  "bottom-plate-to-floor-braced": {
    item: 16,
    description: "Bottom plate to joist, rim joist, band joist or blocking (at braced wall panel)",
    rows: [{ fasteners: [`3-${BOX_16D}`, `2-${COMMON_16D}`, `4-${NAIL_3_131}`], where: '16" o.c. face nail' }],
  },
  "plate-to-stud": {
    item: 17,
    description: "Top or bottom plate to stud",
    rows: [
      { fasteners: [`4-${BOX_8D}`, `3-${BOX_16D}`, `4-${COMMON_8D}`, `4-${BOX_10D}`, `4-${NAIL_3_131}`], where: "Toe nail" },
      { fasteners: [`3-${BOX_16D}`, `2-${COMMON_16D}`, `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "End nail" },
    ],
  },
  "top-plate-laps": {
    item: 18,
    description: "Top plates, laps at corners and intersections",
    rows: [{ fasteners: [`3-${BOX_10D}`, `2-${COMMON_16D}`, `3-${NAIL_3_131}`], where: "Face nail" }],
  },

  // ── Floor ─────────────────────────────────────────────────────────────
  "joist-to-sill": {
    item: 22,
    description: "Joist to sill, top plate or girder",
    rows: [{ fasteners: [`4-${BOX_8D}`, `3-${COMMON_8D}`, `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "Toe nail" }],
  },
  "rim-to-sill": {
    item: 23,
    description: "Rim joist, band joist or blocking to sill or top plate (roof applications also)",
    rows: [
      { fasteners: [BOX_8D], where: '4" o.c. toe nail' },
      { fasteners: [COMMON_8D, BOX_10D, NAIL_3_131], where: '6" o.c. toe nail' },
    ],
  },
  "band-to-joist": {
    item: 27,
    description: "Band or rim joist to joist",
    rows: [{ fasteners: [`3-${COMMON_16D}`, `4-${BOX_10D}`, `4-${NAIL_3_131}`, '4-3" × 14 ga. staples, 7/16" crown'], where: "End nail" }],
  },
  "built-up-beam": {
    item: 28,
    description: "Built-up girders and beams, 2-inch lumber layers",
    rows: [
      { fasteners: ['20d common (4" × 0.192")'], where: '32" o.c. at top and bottom and staggered (nail each layer)' },
      { fasteners: [BOX_10D, NAIL_3_131], where: '24" o.c. face nail at top and bottom staggered on opposite sides' },
      { fasteners: ['2-20d common (4" × 0.192")', `3-${BOX_10D}`, `3-${NAIL_3_131}`], where: "Face nail at ends and at each splice" },
    ],
  },
  "blocking-to-joist": {
    item: 30,
    description: "Bridging or blocking to joist, rafter or truss",
    rows: [{ fasteners: [`2-${BOX_10D}`, `2-${COMMON_8D}`, NAIL_3_131], where: "Each end, toe nail" }],
  },

  // ── Sheathing (edges / intermediate supports, inches) ─────────────────
  "panel-3/8-1/2": {
    item: 31,
    description: 'Wood structural panels 3/8" – 1/2"',
    rows: [
      { fasteners: ['6d common or deformed (2" × 0.113" × 0.266" head)', '2 3/8" × 0.113" × 0.266" head nail'], where: "(subfloor, wall) 6 edges, 6 intermediate (footnote f)" },
      { fasteners: [`${COMMON_8D} nail`, 'RSRS-01 (2 3/8" × 0.113") nail'], where: "(roof) 6 edges, 6 intermediate (footnote f)" },
    ],
  },
  "panel-19/32-3/4": {
    item: 32,
    description: 'Wood structural panels 19/32" – 3/4"',
    rows: [
      { fasteners: ['8d common (2-2 1/2" × 0.131") nail'], where: "(subfloor, wall) 6 edges, 12 intermediate" },
      { fasteners: [`${COMMON_8D} nail`, 'RSRS-01 (2 3/8" × 0.113") nail'], where: "(roof) 6 edges, 6 intermediate (footnote f)" },
      { fasteners: ['Deformed 2 3/8" × 0.113" × 0.266" head'], where: "(wall or subfloor) 6 edges, 12 intermediate" },
    ],
  },
};

/** Footnotes that change sheathing nailing, as printed. */
export const FASTENING_NOTES = {
  c: "Nails shall be spaced at not more than 6 inches on center at all supports where spans are 48 inches or greater.",
  f: "For wood structural panel roof sheathing attached to gable end roof framing and to intermediate supports within 48 inches of roof edges and ridges, nails shall be spaced at 4 inches on center where the ultimate design wind speed is greater than 130 mph in Exposure B or greater than 110 mph in Exposure C.",
  i: "Where a rafter is fastened to an adjacent parallel ceiling joist in accordance with this schedule, provide two toe nails on one side of the rafter and toe nails from the ceiling joist to top plate in accordance with this schedule. The toe nail on the opposite side of the rafter shall not be required.",
} as const;

// ═══════════════════════════════════════════════════════════════════════════
// Fasteners for a build step
// ═══════════════════════════════════════════════════════════════════════════

/** One joint in a step and what holds it */
export interface StepFastening {
  /** What's being joined: "Studs to plates" */
  joint: string;
  /** The fastener to use, with its count: "2-16d common (3 1/2" × 0.162")" */
  use: string;
  /** Anything else the table allows instead */
  alternatives: string[];
  /** How and where it goes, as printed: "End nail", '16" o.c. face nail' */
  where: string;
  /** "code": from the IRC table; "default": our pick where no table covers the joint */
  source: "code" | "default";
  /** The table item, for a code row */
  item?: number;
}

/**
 * A joint from the IRC table: the row's fastener that mentions `prefer`
 * (so a build can stay on common nails), else its first, with the rest as
 * alternatives. `where` replaces the printed spacing when it needs saying
 * plainer.
 */
export function codeFastening(joint: string, key: string, opts: { row?: number; prefer?: string; where?: string } = {}): StepFastening {
  const item = FASTENING[key];
  if (!item) throw new Error(`No fastening item ${key}`);
  const r = item.rows[opts.row ?? 0];
  const use = (opts.prefer && r.fasteners.find((f) => f.includes(opts.prefer!))) || r.fasteners[0];
  return { joint, use, alternatives: r.fasteners.filter((f) => f !== use), where: opts.where ?? r.where, source: "code", item: item.item };
}

/**
 * Preservative-treated lumber eats plain steel: its fasteners and
 * connectors are hot-dip galvanized or stainless.
 */
export const TREATED_FASTENERS = {
  text: "Treated lumber: use hot-dip galvanized or stainless steel nails, screws, bolts and connectors.",
  source: "2021 IRC R317.3.1 (fasteners for preservative-treated wood)",
} as const;

/**
 * Nailing for the placeholder rules in rules/framing.ts (SITE_DOOR,
 * GAMBREL_TRUSS, RAMP_FASTENING, LOFT_LEDGER), kept here so the counts stay
 * server-side. Each is still a placeholder: its rule's source says what's missing.
 */
export const PLACEHOLDER_NAILING = {
  /** Site-built door frame: at each end of each stile and the brace */
  siteDoor: { nailsPerJoint: 4, nail: "8d" },
  /** Gambrel truss gussets: per chord per face */
  gambrelGusset: { nailsPerChord: 6, nail: "8d" },
  /** Ramp: ledger to the rim, wedges to the ledger, top to the wedges */
  ramp: { ledgerNailsPerFoot: 2, wedgeNails: 2, topNailSpacing: 6, nail: "16d" },
  /** Loft ledger to each gable stud it crosses */
  loftLedger: { nailsPerStud: 2 },
} as const;
