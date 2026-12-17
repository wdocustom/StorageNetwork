import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// Assembly Guide — Step Data Structure v2
//
// Drives the interactive step-by-step 3D assembly sequencer.
// Each step defines which part groups are visible, what's ghosted,
// where screws appear, tools needed, and the UI card content.
//
// Steps are conditionally included based on build configuration
// (hasWheels, hasTop).
// ═══════════════════════════════════════════════════════════════════════════

import { toFraction } from "@/lib/utils";
import { layoutBackBraces, type BraceLayout } from "./backBraces";
import {
  MINI,
  MINI_PLY_PANEL,
  miniDepth,
  miniOpening,
  miniPiecesPer,
  miniPiecesPerStrip,
  miniPlateLength,
  miniRailTops,
  miniStripsPer,
  miniUpright,
} from "@/lib/mini-rack";
import {
  RAIL_2X4_CENTERS,
  RAIL_2X4_H,
  RAIL_2X4_MAX_ROWS,
  RAIL_2X4_RIP_FENCE,
  RAIL_2X4_STOCK,
  RAIL_2X4_W,
  RAIL_2X4_BAY,
  RAIL_2X4_DEPTH_UPRIGHT,
  rails2x4Bay,
  rails2x4Depth,
  railTops2x4,
  upright2x4Length,
} from "@/lib/rails2x4";

export type PartGroup =
  | "posts"
  | "rails"
  | "bottomPlates"
  | "topPlates"
  | "casters"
  | "plyTop"
  | "screws"
  | "plateScrews"
  | "casterScrews"
  | "backSupports";

/** Visibility state for each part group during a step */
export type PartVisibility = "visible" | "ghosted" | "hidden";

export interface MaterialItem {
  name: string;
  qty: string; // dynamic — filled at runtime based on cols/rows
  detail: string;
}

export interface ToolItem {
  name: string;
  detail?: string;
}

export interface AssemblyStep {
  id: string;
  title: string;
  instruction: string;
  /** Which part groups are visible/ghosted/hidden */
  partStates: Record<PartGroup, PartVisibility>;
  /** Screw type shown during this step */
  screwType?: {
    label: string;
    length: number; // inches
    description: string;
  };
  /** Material items shown in the step card (static templates — qty computed at runtime) */
  materials: MaterialItem[];
  /** Tools required for this step */
  tools: ToolItem[];
  /** Camera focus hint */
  cameraHint?: "front" | "side" | "bottom" | "overview" | "top-down" | "close-side" | "laid-front" | "laid-bottom";
  /** Whether this step is conditional on configuration */
  condition?: "hasWheels" | "hasTop";
  /** Sub-instruction for pro tips */
  proTip?: string;
  /**
   * The frame lies on its front here and gets checked for square: the guide
   * can show tape measures across the back face's diagonals (Pro Tip).
   */
  squareCheck?: boolean;
}

/** How the totes are carried: 3/4" plywood strips or ripped 2×4 rails */
export type RailStyle = "plywood" | "2x4";

/** Configuration for the assembly guide */
export interface BuildConfig {
  hasWheels: boolean;
  hasTop: boolean;
  /** "MINI": the Mini Tote Rack (HDX 6.5 qt, 2×3 frame, 1-1/4" plywood rails — @/lib/mini-rack) */
  toteType?: "HDX" | "GM" | "MINI";
  /** Defaults to "plywood" (the installer standard); DIY plans use "2x4" */
  rails?: RailStyle;
  /** 2×4 rails only: totes turned 90° — wider bays, shallower rack */
  sideways?: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════
// 2×4-rail construction — must mirror buildEngine.ts / Rack3D.tsx
// ═══════════════════════════════════════════════════════════════════════════

export const RAILS_2X4 = {
  /** Universal upright bay between uprights — fits HDX and Greenmade totes */
  opening: RAIL_2X4_BAY,
  /** Rail CENTER heights, measured up from the bottom end of the upright (@/lib/rails2x4) */
  positions: RAIL_2X4_CENTERS,
  /** At 6 high the upright is a full, uncut 8' stud */
  stock: RAIL_2X4_STOCK,
  maxRows: RAIL_2X4_MAX_ROWS,
  /** Ripped rail: 1-1/2" thick (screwed face) × 1-9/16" tall */
  railW: RAIL_2X4_W,
  railH: RAIL_2X4_H,
  /** Rip width: half a 2×4 less the blade kerf */
  ripWidth: RAIL_2X4_RIP_FENCE,
  /** Rails per 2×4×8': 2 strips × 3 rails at 30" */
  railsPerBoard: 6,
} as const;

/** Standard 2×4-rail rack depth = rail length */
export const RAILS_2X4_DEPTH = RAIL_2X4_DEPTH_UPRIGHT;

export interface Rails2x4Geometry {
  /** Clear bay between uprights */
  opening: number;
  /** Rack depth front to back = rail length */
  depth: number;
  /** Rails crosscut from one ripped half of a 2×4×8' */
  railsPerStrip: number;
  /** Rails per 2×4×8' (2 ripped halves) */
  railsPerBoard: number;
}

/**
 * Bay, depth and rail yield for a 2×4-rail module, standard or sideways.
 * Sideways racks turn the tote 90° (long side out, 20" deep) and their bay
 * depends on the tote brand — see rails2x4Bay in @/lib/rails2x4.
 */
export function rails2x4Geometry(sideways = false, toteType?: string | null): Rails2x4Geometry {
  const opening = rails2x4Bay(sideways, toteType);
  const depth = rails2x4Depth(sideways);
  const railsPerStrip = Math.floor(96 / (depth + 0.125));
  return { opening, depth, railsPerStrip, railsPerBoard: railsPerStrip * 2 };
}

/** Upright length for a 2×4-rail module of `rows` tiers (rows <= 6). */
export function upright2x4(rows: number): number {
  return upright2x4Length(rows);
}

/** Installer plywood-rail upright: 16" per tier */
const INSTALLER_TIER = 16;
/** Installer back brace: a 1-7/8" plywood strip, a rail piece long */
const INSTALLER_BRACE_FACE = 1.875;

/**
 * Back braces for an installer (plywood-rail) module — the same layout rules
 * as the 2×4 and Mini racks (see layoutBackBraces). `opening` is the clear bay.
 */
export function installerBraceLayout(cols: number, rows: number, opening = 19.75, depth = 30): BraceLayout {
  return layoutBackBraces({
    pitch: opening + 1.5,
    cols: Math.max(1, cols),
    span: Math.max(1, rows) * INSTALLER_TIER + 1.5,
    maxLength: depth,
    face: INSTALLER_BRACE_FACE,
    member: 1.5,
  });
}

/** Back braces per module, whichever rail style — what cut lists and quotes count. */
export function backSupportsFor(
  cols: number,
  rows: number,
  opts: { mini?: boolean; is2x4?: boolean; sideways?: boolean; toteType?: string | null; opening?: number; depth?: number } = {},
): number {
  if (opts.mini || opts.is2x4) return braceLayout2x4(cols, rows, opts.sideways === true, opts.mini === true, opts.toteType).segments.length;
  return installerBraceLayout(cols, rows, opts.opening, opts.depth).segments.length;
}

export type { BraceSegment, BracePoint, BraceStyle } from "./backBraces";
export type BraceLayout2x4 = BraceLayout;

/**
 * Back braces for a 2×4-rail (or Mini) module: uncut rail pieces with square
 * ends, laid at a shallow angle so each one lands on three members where it
 * can — see layoutBackBraces. Never 45° knee braces.
 */
export function braceLayout2x4(cols: number, rows: number, sideways = false, mini = false, toteType?: string | null): BraceLayout2x4 {
  const opening = mini ? miniOpening(sideways) : rails2x4Geometry(sideways, toteType).opening;
  const upright = mini ? miniUpright(rows) : upright2x4(Math.min(rows, RAILS_2X4.maxRows));
  return layoutBackBraces({
    pitch: opening + 1.5,
    cols: Math.max(1, cols),
    span: upright + 1.5, // plate center to plate center
    maxLength: mini ? miniDepth(sideways) : rails2x4Geometry(sideways).depth, // one rail piece
    face: mini ? MINI.railH : RAILS_2X4.railH,
    member: 1.5,
  });
}

const q = (n: number) => toFraction(Math.round(n * 4) / 4);

/** "1 into the plate, 2 into the upright it crosses and 1 into the end upright" */
export function braceScrewText(layout: BraceLayout2x4): string {
  const name = { plate: "the plate", crossed: "the upright it crosses", end: "the end upright", top: "the top plate" } as const;
  const parts = layout.screwPlan.map((p) => `${p.count} into ${layout.style === "diagonal" && p.member === "plate" ? "the bottom plate" : name[p.member]}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
}

/** Where the braces go, for the step text. `piece` = "ripped" / "plywood". */
export function braceLayoutText(layout: BraceLayout2x4, cols: number, depth: number, piece: string): string {
  const n = layout.segments.length;
  const cut =
    layout.length >= depth
      ? `Use ${n} of your ${toFraction(depth)}" ${piece} pieces as-is — square ends, no angle cuts.`
      : `Cut ${n} of your ${toFraction(depth)}" ${piece} pieces to ${toFraction(layout.length)}" (square ends, no angle cuts).`;
  const angle = `about ${layout.angle}°`;
  const extra = cols > 4; // the middle-upright braces
  if (layout.style === "crossing") {
    const where =
      cols === 2
        ? "Lay one flat at the bottom-left corner and one at the top-right corner"
        : "Lay one flat at each of the four corners";
    return `${cut} ${where}, ${angle} off the plate: one end sits flush with the outside edge of the end upright, its corner ${q(layout.marks.uprightRise ?? 0)}" from the plate; the brace crosses the next upright just off the plate, and the other end rests on the plate in the next bay, about ${q(layout.marks.pastUpright ?? 0)}" past that upright.${
      extra ? " This module is wider than 4 bays, so add 2 more the same way from the middle upright — one at the bottom, one at the top." : ""
    }`;
  }
  if (layout.style === "diagonal") {
    return `${cut} ${cols === 2 ? "Lay one flat" : "At each end, lay one flat"} from the bottom plate in the end bay, across the next upright at mid-height, up to the top plate in the next bay (${angle}) — ends resting on the plates${cols > 2 ? ", the second one turned end for end at the far end" : ""}.${
      extra ? " This module is wider than 4 bays, so add one more the same way from the middle upright." : ""
    }`;
  }
  return `${cut} ${cols === 1 ? "Lay one flat at the bottom-left corner and one at the top-right corner" : "Lay one flat at each of the four corners"}, ${angle} off the plate: one end flush with the outside edge of the end upright, its corner ${q(layout.marks.uprightRise ?? 0)}" from the plate, the other end resting on the plate inside the end bay.${
    extra ? " This module is wider than 4 bays, so add 2 more the same way from the middle upright." : ""
  }`;
}

/** Height of each rail's TOP edge above the bottom of the upright — what the builder marks. */
export function railTopMarks2x4(rows: number): number[] {
  return railTops2x4(rows);
}

// Default hidden state for all groups
const ALL_HIDDEN: Record<PartGroup, PartVisibility> = {
  posts: "hidden",
  rails: "hidden",
  bottomPlates: "hidden",
  topPlates: "hidden",
  casters: "hidden",
  plyTop: "hidden",
  screws: "hidden",
  plateScrews: "hidden",
  casterScrews: "hidden",
  backSupports: "hidden",
};

// ═══════════════════════════════════════════════════════════════════════════
// All Possible Steps (filtered at runtime by configuration)
// ═══════════════════════════════════════════════════════════════════════════

const ALL_STEPS: AssemblyStep[] = [
  // ── STEP 1: Cut uprights ────────────────────────────────────────────────
  {
    id: "cut-uprights",
    title: "Cut the Uprights",
    instruction:
      'Cut all 2×4×8\' studs to upright height. Use a speed square to mark a clean line around the board, then make your cut. Stack finished pieces to verify equal length.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
    },
    tools: [
      { name: "Miter Saw", detail: "or Circular Saw" },
      { name: "Speed Square" },
      { name: "Tape Measure" },
      { name: "Pencil" },
    ],
    materials: [
      { name: "2×4 × 8' Studs", qty: "POSTS_QTY", detail: "Cut to UPRIGHT_HEIGHT" },
    ],
    proTip: "Cut one upright first and use it as a template to mark the rest. This ensures all uprights are identical.",
    cameraHint: "overview",
  },

  // ── STEP 2: Cut plates ──────────────────────────────────────────────────
  {
    id: "cut-plates",
    title: "Cut the Plates",
    instruction:
      'Cut 4 plates (2 top, 2 bottom) from 2×4 stock to the full unit width (PLATE_LENGTH). These tie the ladder frames together across the front and back.',
    partStates: {
      ...ALL_HIDDEN,
      bottomPlates: "visible",
      topPlates: "visible",
    },
    tools: [
      { name: "Miter Saw", detail: "or Circular Saw" },
      { name: "Tape Measure" },
    ],
    materials: [
      { name: "2×4 Bottom Plates", qty: "2", detail: "Cut to PLATE_LENGTH" },
      { name: "2×4 Top Plates", qty: "2", detail: "Cut to PLATE_LENGTH" },
    ],
    proTip: "If your unit is wider than 8', you'll need to join plates end-to-end over a post location.",
    cameraHint: "front",
  },

  // ── STEP 3: Rip plywood rails ───────────────────────────────────────────
  {
    id: "rip-rails",
    title: "Rip the Plywood Rails",
    instruction:
      'From a 4\'×8\' sheet of 3/4" plywood, rip a 30" wide offcut along the 96" side (set fence to 30"). Then crosscut that 30"×96" offcut into (3) 30"×30" squares. Finally, rip each square into 1-7/8" wide strips on the table saw — each square yields (16) strips at 1-7/8"×30". These strips support the totes between the uprights.',
    partStates: {
      ...ALL_HIDDEN,
      rails: "visible",
    },
    tools: [
      { name: "Table Saw", detail: 'fence at 30" then 1-7/8"' },
      { name: "Miter Saw", detail: 'crosscut to 30" squares' },
      { name: "Safety Glasses" },
      { name: "Push Stick" },
    ],
    materials: [
      { name: '3/4" Plywood Strips', qty: "RAILS_QTY", detail: 'Rip to 1-7/8" × RAIL_LENGTH' },
    ],
    proTip: 'Rip the 30" offcut first, then crosscut into squares, then rip strips. This sequence minimizes waste and keeps cuts manageable on the table saw.',
    cameraHint: "close-side",
  },

  // ── STEP 4: Mark rail positions ─────────────────────────────────────────
  {
    id: "mark-posts",
    title: "Mark Rail Positions",
    instruction:
      'On each upright, mark the TOP of the first rail at 13" from the bottom. Then mark every 16" up for the top of each subsequent rail. Use a combination square to carry the line across the face. The 16" measurement is to the top of the rail, not center-to-center.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "ghosted",
    },
    tools: [
      { name: "Tape Measure" },
      { name: "Combination Square" },
      { name: "Pencil" },
    ],
    materials: [
      { name: "Cut Uprights", qty: "POSTS_QTY", detail: "Mark rail top positions on face" },
    ],
    proTip: "Clamp two uprights together and mark both at once to guarantee matching rail heights.",
    cameraHint: "side",
  },

  // ── STEP 5: Build ladder frames ─────────────────────────────────────────
  {
    id: "build-ladders",
    title: "Build the Ladder Frames",
    instruction:
      'Pair up front and back uprights. Attach plywood rail strips flush to the inside face of each post using #9 × 1-5/8" star drive screws. Drive 2 screws per rail end, staggered diagonally across the upright behind it — one high about 1\" in from the rail end, one low about 2-1/2\" in — so both land solidly in the upright. On a middle upright, flip the stagger on the second face so the screws don\'t meet. No pilot holes needed — plywood won\'t split. Each completed pair of posts with rails forms a "ladder frame."',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      screws: "visible",
    },
    screwType: {
      label: '#9 × 1-5/8" Star Drive',
      length: 1.625,
      description: "Construction screw — through plywood rail into post face. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: 'T-25 Star Bit', detail: "for #9 screws" },
      { name: "Clamps", detail: "to hold rail flush while driving" },
    ],
    materials: [
      { name: "Plywood Rails", qty: "RAILS_QTY", detail: 'Attach with 2 screws per end' },
      { name: '#9 × 1-5/8" Screws', qty: "RAIL_SCREWS_QTY", detail: "2 per rail end" },
    ],
    proTip: "Work on a flat surface to keep the ladder square. Clamp rails flush before driving screws.",
    cameraHint: "side",
  },

  // ── STEP 6: Attach bottom plates ────────────────────────────────────────
  {
    id: "attach-bottom-plates",
    title: "Attach Bottom Plates",
    instruction:
      'Lay the completed ladder frames on their sides so the rail faces point up. Space them at OPENING_SPAN apart (inside face to inside face — do not measure on center). Position the 2 bottom plates across the bottom ends of all uprights (front and back). Drive #9 × 3" screws down through the bottom plate into the end grain of each upright — 2 screws per connection. The unit stays laid on its front for this step.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      screws: "visible",
      plateScrews: "visible",
    },
    screwType: {
      label: '#9 × 3" Star Drive',
      length: 3.0,
      description: "Construction screw — through plate into upright end grain. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: 'T-25 Star Bit', detail: "for #9 screws" },
      { name: "Tape Measure", detail: "verify OPENING_SPAN between posts" },
    ],
    materials: [
      { name: "2×4 Bottom Plates", qty: "2", detail: "Front and back" },
      { name: '#9 × 3" Screws', qty: "BOTTOM_PLATE_SCREWS_QTY", detail: "2 per post-plate joint" },
    ],
    proTip: "Lay the ladder frames on their sides with the rail faces pointing up. This makes it easy to align and connect them with the bottom plates. No helper needed.",
    cameraHint: "laid-front",
  },

  // ── STEP 7: Attach top plates ───────────────────────────────────────────
  {
    id: "attach-top-plates",
    title: "Attach Top Plates",
    instruction:
      'With the ladder frames still on their sides, position the 2 top plates across the top ends of all uprights (front and back). Verify the same OPENING_SPAN spacing between posts as the bottom. Drive #9 × 3" screws down through the top plate into the top end grain of each upright — 2 screws per connection. The unit stays laid on its front until the wheels are attached.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      topPlates: "visible",
      screws: "visible",
      plateScrews: "visible",
    },
    screwType: {
      label: '#9 × 3" Star Drive',
      length: 3.0,
      description: "Construction screw — through plate into upright top end grain. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: 'T-25 Star Bit' },
      { name: "Tape Measure", detail: "check diagonals for square" },
    ],
    materials: [
      { name: "2×4 Top Plates", qty: "2", detail: "Front and back" },
      { name: '#9 × 3" Screws', qty: "TOP_PLATE_SCREWS_QTY", detail: "2 per post-plate joint" },
    ],
    squareCheck: true,
    proTip: "Measure corner-to-corner diagonals. If they match within 1/8\", you're square. If not, rack the frame by pushing the long-diagonal corner before driving the last screws.",
    cameraHint: "laid-front",
  },

  // ── STEP 8: Install back supports (always) ─────────────────────────────
  {
    id: "install-back-supports",
    title: "Install Back Supports",
    instruction:
      'With the unit still laying on its front, square it up: measure both corner-to-corner diagonals of the back face (the face pointing up) and push the long corner until they match within 1/8". The plywood back supports lock it there. BACK_BRACE_LAYOUT Drive 4 #9 × 1-5/8" screws through each support, every one into wood beneath: BRACE_SCREWS.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      topPlates: "visible",
      backSupports: "visible",
    },
    screwType: {
      label: '#9 × 1-5/8" Star Drive',
      length: 1.625,
      description: "Through plywood back support into plate/post beneath. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: 'T-25 Star Bit', detail: "for #9 screws" },
      { name: "Tape Measure", detail: "corner-to-corner diagonals" },
    ],
    materials: [
      { name: "Plywood Back Supports", qty: "BACK_SUPPORTS_QTY", detail: "BRACE_LENGTH, square ends" },
      { name: '#9 × 1-5/8" Screws', qty: "BACK_SUPPORT_SCREWS_QTY", detail: "4 per brace" },
    ],
    squareCheck: true,
    proTip: "Measure corner-to-corner diagonals before fastening. If they match within 1/8\", you're square. The braces lock the frame and prevent racking — keep every screw on a plate or post, not the gap between them.",
    cameraHint: "laid-bottom",
  },

  // ── STEP 9: Attach casters (conditional: hasWheels) ───────────────────
  {
    id: "attach-casters",
    title: "Attach Casters",
    instruction:
      'With the unit still on its front, attach a heavy-duty swivel caster at each corner of the bottom plate. Drive 4 lag screws per caster through the mounting plate into the 2×4 bottom plate. No pilot holes required.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      topPlates: "visible",
      casters: "visible",
      backSupports: "visible",
    },
    screwType: {
      label: '1/4" × 1-1/2" Lag Screw',
      length: 1.5,
      description: "Lag screw — through caster mounting plate into bottom 2×4 plate. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: '7/16" Socket', detail: "or wrench for lag heads" },
    ],
    materials: [
      { name: '5" Swivel Casters', qty: "4", detail: "Heavy-duty, industrial" },
      { name: '1/4" × 1-1/2" Lag Screws', qty: "16", detail: "4 per caster plate" },
    ],
    proTip: "Position each caster so the swivel pivot sits directly over a post for maximum strength.",
    cameraHint: "laid-bottom",
    condition: "hasWheels",
  },

  // ── STEP 10: Plywood top (conditional: hasTop) ──────────────────────────
  {
    id: "attach-top",
    title: "Attach Plywood Top",
    instruction:
      'Cut a 3/4" plywood sheet to the unit footprint (PLATE_LENGTH × UNIT_DEPTH). Set it flush on the top plates and secure with #9 × 1-5/8" screws — one at each post location, driven down through the plywood into the top plate. Only the front and back top plates are under the plywood, so snap a line TOP_SCREW_LINE in from the front and back edges first and keep every screw on it. That\'s TOP_SCREWS_QTY screws total.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      topPlates: "visible",
      casters: "visible",
      plyTop: "visible",
      backSupports: "visible",
    },
    screwType: {
      label: '#9 × 1-5/8" Star Drive',
      length: 1.625,
      description: "Through plywood top into 2×4 top plate at each post location.",
    },
    tools: [
      { name: "Circular Saw", detail: "or Table Saw for rip" },
      { name: "Drill/Driver" },
      { name: 'T-25 Star Bit' },
    ],
    materials: [
      { name: '3/4" Plywood Sheet', qty: "TOP_SHEETS_QTY", detail: "Cut to PLATE_LENGTH × UNIT_DEPTH" },
      { name: '#9 × 1-5/8" Screws', qty: "TOP_SCREWS_QTY", detail: "1 per post location × 2 plates" },
    ],
    proTip: "Sand the edges and corners of the plywood top to prevent splinters, especially if this is a work surface.",
    cameraHint: "laid-front",
    condition: "hasTop",
  },

  // ── STEP 11: Final – Stand Up & Load ────────────────────────────────────
  {
    id: "final",
    title: "Stand Up & Verify",
    instruction:
      'Flip the unit upright (get a helper for large units). Roll it into position and verify it sits level. Test that totes slide in and out of each bay smoothly. Rock the unit gently to confirm structural rigidity.',
    partStates: {
      ...ALL_HIDDEN,
      posts: "visible",
      rails: "visible",
      bottomPlates: "visible",
      topPlates: "visible",
      casters: "visible",
      plyTop: "visible",
      backSupports: "visible",
    },
    tools: [
      { name: "Level", detail: "check side-to-side" },
    ],
    materials: [
      { name: "27-Gallon Totes", qty: "TOTES_QTY", detail: "Test-fit in each bay" },
    ],
    proTip: "If a tote drags on a rail, check that the rail strip is seated flat and the screws aren't proud. A quick pass with a sanding block fixes minor issues.",
    cameraHint: "overview",
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// 2×4-rail versions of the rail steps (ids match so the 3D guide animates
// them the same way). Back braces are the same ripped 2×4 rail piece
// (calculate-materials.ts counts them that way), screwed on with 3" screws.
// ═══════════════════════════════════════════════════════════════════════════

const RAILS_2X4_STEPS: Partial<Record<string, Partial<AssemblyStep>>> = {
  "cut-uprights": {
    instruction: "UPRIGHT_CUT",
    materials: [{ name: "2×4 × 8' Studs", qty: "POSTS_QTY", detail: "UPRIGHT_DETAIL" }],
    proTip:
      "Pick the straightest studs in the pile for uprights — sight down each edge. Cut one, then use it as the template to mark the rest so every upright is identical.",
  },
  "rip-rails": {
    title: "Rip the 2×4 Rails",
    instruction:
      "Each tote hangs by its rim on two rails, one on each side. Make them from straight 2×4×8' boards: set the table saw fence to 1-9/16\" and rip each board down the middle into two strips. Then crosscut each strip into (RAILS_PER_STRIP) rails at RAIL_LENGTH. Every 2×4 gives you RAILS_PER_BOARD rails — you need RAILS_QTY rails plus BACK_SUPPORTS_QTY back braces from RAIL_BOARDS_QTY boards. Set the brace pieces aside — they go on in the back-brace step (BRACE_LENGTH).",
    tools: [
      { name: "Table Saw", detail: 'fence at 1-9/16"' },
      { name: "Miter Saw", detail: "crosscut rails to RAIL_LENGTH" },
      { name: "Safety Glasses" },
      { name: "Push Stick" },
    ],
    materials: [
      { name: "2×4 × 8' Boards", qty: "RAIL_BOARDS_QTY", detail: "Rip in half, then RAILS_PER_STRIP rails per half" },
      { name: "2×4 Rails", qty: "RAILS_QTY", detail: '1-1/2" × 1-9/16" × RAIL_LENGTH' },
      { name: "2×4 Back Braces", qty: "BACK_SUPPORTS_QTY", detail: "Same ripped piece as a rail — BRACE_LENGTH" },
    ],
    proTip:
      "Knock the sharp top edges off each rail with a sanding block — tote rims glide in and out without catching.",
  },
  "mark-posts": {
    instruction:
      "Measuring up from the BOTTOM end of each upright, mark the top edge of every rail at RAIL_MARKS — 16\" between rail tops. Square each mark across the inside face with a combination square and put an X just below the line so you know which side the rail goes.",
    materials: [{ name: "Cut Uprights", qty: "POSTS_QTY", detail: "Mark rail top edges on the inside face" }],
    proTip:
      "Clamp all the uprights together side by side with their bottom ends flush and mark them in one pass — every rail lands at exactly the same height.",
  },
  "build-ladders": {
    instruction:
      "Pair a front and a back upright, inside faces up. Lay each rail with its top edge on its mark and its ends flush with the outside faces of both uprights (RAIL_LENGTH overall). Drive #9 × 3\" screws through the rail into each upright — 2 per end, 4 per rail. End uprights get rails on one face; middle uprights carry rails on both faces. Each finished pair is a \"ladder frame.\"",
    screwType: {
      label: '#9 × 3" Star Drive',
      length: 3.0,
      description: "Construction screw — through the 2×4 rail into the upright. No pilot hole required. Stagger each pair diagonally over the upright — one high about 1\" in from the rail end, one low about 2-1/2\" in — and flip the stagger on the second face of a middle upright.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit", detail: "for #9 screws" },
      { name: "Clamps", detail: "hold each rail on its line while driving" },
      { name: "Speed Square", detail: "keep rails square to the uprights" },
    ],
    materials: [
      { name: "2×4 Rails", qty: "RAILS_QTY", detail: "4 screws each" },
      { name: '#9 × 3" Screws', qty: "RAIL_SCREWS_QTY", detail: "2 per rail end" },
    ],
    proTip:
      "On middle uprights, shift the second side's screws about 1/2\" up or down from the first side's so they don't meet inside the upright.",
  },
  "attach-casters": {
    instruction:
      'With the unit still on its front, center a 5" swivel caster under each end upright on the front and back bottom plates — 4 casters, one at each corner — so each swivel pivot sits right over an upright. Fasten every caster plate with 4 1/4" × 1" structural screws into the 2×4 bottom plate.',
    screwType: {
      label: '1/4" × 1" Structural Screw',
      length: 1.0,
      description: "Star-drive structural screw — through the caster plate into the 2×4 bottom plate. No pilot hole required.",
    },
    tools: [{ name: "Drill/Driver" }, { name: "Tape Measure" }],
    materials: [
      { name: '5" Swivel Casters', qty: "4", detail: "One at each corner" },
      { name: '1/4" × 1" Structural Screws', qty: "16", detail: "4 per caster plate" },
    ],
    proTip: "Lock all four casters before you stand the unit up, and keep them locked whenever you load it.",
  },
  "attach-top-plates": {
    proTip:
      "Measure corner-to-corner diagonals — when they match within 1/8\", you're square. If not, push the long-diagonal corner before driving the last screws. The back braces in the next step lock it there.",
  },
  "install-back-supports": {
    title: "Install Back Braces",
    instruction:
      'With the unit still laying on its front, square it up: measure both corner-to-corner diagonals of the back face (the face pointing up) and push the long corner until they match within 1/8". BACK_BRACE_LAYOUT Drive 4 #9 × 3" screws through each brace, every one into wood beneath: BRACE_SCREWS.',
    screwType: {
      label: '#9 × 3" Star Drive',
      length: 3.0,
      description: "Through the 2×4 brace into the plate or upright beneath — check each spot lands on the wood, not the gap between members. No pilot hole required; keep screws 3/4\" in from the brace ends.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit", detail: "for #9 screws" },
      { name: "Tape Measure", detail: "corner-to-corner diagonals" },
      { name: "Pencil", detail: "mark where each brace lands" },
    ],
    materials: [
      { name: "2×4 Back Braces", qty: "BACK_SUPPORTS_QTY", detail: "Ripped 2×4, BRACE_LENGTH" },
      { name: '#9 × 3" Screws', qty: "BACK_SUPPORT_SCREWS_QTY", detail: "4 per brace" },
    ],
    proTip:
      "Square first, brace second — once the braces are screwed on, the frame holds whatever shape it's in. Braces on the back stay clear of the totes, which load from the front.",
  },
  final: {
    proTip:
      "If a tote drags, check that its two rails sit level on their marks and the screw heads are flush. A quick pass with a sanding block on the rail's top edge fixes minor catches.",
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// Mini Tote Rack versions (@/lib/mini-rack): 2×3 frame, 3/4" plywood rails
// ripped to 1-1/4", 1-1/4" rail screws, no casters. Same step ids, so the
// 3D guide animates them the same way.
// ═══════════════════════════════════════════════════════════════════════════

const MINI_RAIL_SCREW = '#8 × 1-1/4" Screws';

const MINI_STEPS: Partial<Record<string, Partial<AssemblyStep>>> = {
  "cut-uprights": {
    instruction:
      "Cut the 2×3×8' boards to UPRIGHT_HEIGHT for the uprights. Use a speed square to mark a clean line around the board, then make your cut. Stack the finished pieces to check they're all the same length.",
    materials: [{ name: "2×3 Uprights", qty: "POSTS_QTY", detail: "Cut to UPRIGHT_HEIGHT" }],
    proTip:
      "Pick the straightest 2×3s in the pile for uprights — sight down each edge. Cut one, then use it as the template to mark the rest so every upright is identical.",
  },
  "cut-plates": {
    instruction:
      "Cut 4 plates (2 top, 2 bottom) from 2×3 stock to the full unit width (PLATE_LENGTH). These tie the ladder frames together across the front and back.",
    materials: [
      { name: "2×3 Bottom Plates", qty: "2", detail: "Cut to PLATE_LENGTH" },
      { name: "2×3 Top Plates", qty: "2", detail: "Cut to PLATE_LENGTH" },
    ],
    proTip: "Cut all four plates with the same stop block on the saw so the front and back match exactly.",
  },
  "rip-rails": {
    title: "Rip the Plywood Rails",
    instruction:
      'Each tote hangs by its lid lip on two rails, one on each side. If you\'re building the plywood top, cut it out of your 3/4" plywood first (see the cut list). Then set the table saw fence to 1-1/4" and rip the rest into strips along its long side, and crosscut the strips into rails at RAIL_LENGTH. You need RAILS_QTY rails plus BACK_SUPPORTS_QTY back braces. Set the brace pieces aside — they go on in the back-brace step (BRACE_LENGTH).',
    tools: [
      { name: "Table Saw", detail: 'fence at 1-1/4"' },
      { name: "Miter Saw", detail: "crosscut rails to RAIL_LENGTH" },
      { name: "Safety Glasses" },
      { name: "Push Stick" },
    ],
    materials: [
      { name: "Plywood Rails", qty: "RAILS_QTY", detail: '3/4" × 1-1/4" × RAIL_LENGTH' },
      { name: "Plywood Back Braces", qty: "BACK_SUPPORTS_QTY", detail: "Same strip as a rail — BRACE_LENGTH" },
    ],
    proTip: "Use a push stick for every rip this narrow, and sand the top edge of each rail lightly so tote lids slide without catching.",
  },
  "mark-posts": {
    instruction:
      'Measuring up from the BOTTOM end of each upright, mark the top edge of every rail at RAIL_MARKS — 6-1/2" between rail tops. Square each mark across the inside face with a combination square and put an X just below the line so you know which side the rail goes.',
    materials: [{ name: "Cut Uprights", qty: "POSTS_QTY", detail: "Mark rail top edges on the inside face" }],
    proTip:
      "Clamp all the uprights together side by side with their bottom ends flush and mark them in one pass — every rail lands at exactly the same height.",
  },
  "build-ladders": {
    instruction:
      'Pair a front and a back upright, inside faces up. Lay each rail with its top edge on its mark and its ends flush with the outside faces of both uprights (RAIL_LENGTH overall). Drive #8 × 1-1/4" screws through the rail into each upright — 2 per end, 4 per rail (8 per tote slot). End uprights get rails on one face; middle uprights carry rails on both faces. Each finished pair is a "ladder frame."',
    screwType: {
      label: '#8 × 1-1/4" Star Drive',
      length: MINI.railScrewLength,
      description: "Through the 3/4\" plywood rail into the 2×3 upright. No pilot hole required. Stagger each pair diagonally over the upright — one high about 3/4\" in from the rail end, one low about 1-3/4\" in — and flip the stagger on the second face of a middle upright.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit" },
      { name: "Clamps", detail: "hold each rail on its line while driving" },
      { name: "Speed Square", detail: "keep rails square to the uprights" },
    ],
    materials: [
      { name: "Plywood Rails", qty: "RAILS_QTY", detail: "4 screws each" },
      { name: MINI_RAIL_SCREW, qty: "RAIL_SCREWS_QTY", detail: "2 per rail end" },
    ],
    proTip:
      "On middle uprights, shift the second side's screws about 1/4\" up or down from the first side's so they don't meet inside the 2×3.",
  },
  "attach-bottom-plates": {
    materials: [
      { name: "2×3 Bottom Plates", qty: "2", detail: "Front and back" },
      { name: '#9 × 3" Screws', qty: "BOTTOM_PLATE_SCREWS_QTY", detail: "2 per post-plate joint" },
    ],
  },
  "attach-top-plates": {
    instruction:
      'With the ladder frames still on their sides, position the 2 top plates across the top ends of all uprights (front and back). Verify the same OPENING_SPAN spacing between uprights as the bottom. Drive #9 × 3" screws down through the top plate into the top end grain of each upright — 2 screws per connection. The unit stays laid on its front for the back braces.',
    materials: [
      { name: "2×3 Top Plates", qty: "2", detail: "Front and back" },
      { name: '#9 × 3" Screws', qty: "TOP_PLATE_SCREWS_QTY", detail: "2 per post-plate joint" },
    ],
    proTip:
      "Measure corner-to-corner diagonals — when they match within 1/8\", you're square. If not, push the long-diagonal corner before driving the last screws. The back braces in the next step lock it there.",
  },
  "install-back-supports": {
    title: "Install Back Braces",
    instruction:
      'With the unit still laying on its front, square it up: measure both corner-to-corner diagonals of the back face (the face pointing up) and push the long corner until they match within 1/8". BACK_BRACE_LAYOUT Drive 4 #8 × 1-1/4" screws through each brace, every one into wood beneath: BRACE_SCREWS.',
    screwType: {
      label: '#8 × 1-1/4" Star Drive',
      length: MINI.railScrewLength,
      description: "Through the plywood brace into the 2×3 plate or upright beneath — check each spot lands on the wood, not the gap between members. No pilot hole required.",
    },
    tools: [
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit" },
      { name: "Tape Measure", detail: "corner-to-corner diagonals" },
      { name: "Pencil", detail: "mark where each brace lands" },
    ],
    materials: [
      { name: "Plywood Back Braces", qty: "BACK_SUPPORTS_QTY", detail: '1-1/4" strip, BRACE_LENGTH' },
      { name: MINI_RAIL_SCREW, qty: "BACK_SUPPORT_SCREWS_QTY", detail: "4 per brace" },
    ],
    proTip:
      "Square first, brace second — once the braces are screwed on, the frame holds whatever shape it's in. Braces on the back stay clear of the totes, which load from the front.",
  },
  "attach-top": {
    instruction:
      'Cut 3/4" plywood to the unit footprint (PLATE_LENGTH × UNIT_DEPTH). Set it flush on the top plates and secure it with #9 × 1-5/8" screws — one at each upright location, driven down through the plywood into the top plate. Only the front and back top plates are under the plywood, so snap a line TOP_SCREW_LINE in from the front and back edges first and keep every screw on it. That\'s TOP_SCREWS_QTY screws total.',
    materials: [
      { name: '3/4" Plywood', qty: "1", detail: "Cut to PLATE_LENGTH × UNIT_DEPTH" },
      { name: '#9 × 1-5/8" Screws', qty: "TOP_SCREWS_QTY", detail: "1 per upright location × 2 plates" },
    ],
    screwType: {
      label: '#9 × 1-5/8" Star Drive',
      length: 1.625,
      description: "Through the plywood top into the 2×3 top plate at each upright location.",
    },
  },
  final: {
    instruction:
      "Stand the unit upright and set it in place. Check that it sits level and rock it gently to confirm it's rigid. Slide a tote into every bay — the lid lip rides on the two rails.",
    materials: [{ name: `${MINI.tote.name} Totes`, qty: "TOTES_QTY", detail: "Test-fit in each bay" }],
    proTip:
      "If a tote drags, check that its two rails sit level on their marks and the screw heads are flush. A quick pass with a sanding block on the rail's top edge fixes minor catches.",
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// Runtime: filter steps by build configuration
// ═══════════════════════════════════════════════════════════════════════════

export function getStepsForConfig(config: BuildConfig): AssemblyStep[] {
  const mini = config.toteType === "MINI";
  const is2x4 = config.rails === "2x4" && !mini;
  return ALL_STEPS.filter((step) => {
    if (!step.condition) return true;
    if (step.condition === "hasWheels") return config.hasWheels && !mini;
    if (step.condition === "hasTop") return config.hasTop;
    return true;
  }).map((base) => {
    const step: AssemblyStep = mini
      ? { ...base, ...MINI_STEPS[base.id] }
      : is2x4
        ? { ...base, ...RAILS_2X4_STEPS[base.id] }
        : base;
    // For the final step, adjust caster/plyTop visibility based on config
    if (step.id === "final") {
      return {
        ...step,
        partStates: {
          ...step.partStates,
          casters: config.hasWheels && !mini ? "visible" as const : "hidden" as const,
          plyTop: config.hasTop ? "visible" as const : "hidden" as const,
        },
      };
    }
    // For steps before casters are attached, keep them hidden
    if ((!config.hasWheels || mini) && step.partStates.casters === "visible") {
      return {
        ...step,
        partStates: { ...step.partStates, casters: "hidden" as const },
      };
    }
    return step;
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Token values — every quantity / dimension a step's text can reference
// ═══════════════════════════════════════════════════════════════════════════

const STOCK = 96;
const KERF = 0.125;

/** Boards needed for uprights + plates (first-fit decreasing, like the engine). */
function packBoards(parts: number[]): number {
  const bins: number[] = [];
  for (const len of [...parts].sort((a, b) => b - a)) {
    const i = bins.findIndex((rem) => rem >= len + KERF);
    if (i >= 0) bins[i] -= len + KERF;
    else bins.push(STOCK - len);
  }
  return bins.length;
}

function joinMarks(marks: number[]): string {
  const s = marks.map((m) => `${toFraction(m)}"`);
  return s.length <= 1 ? (s[0] ?? "") : `${s.slice(0, -1).join(", ")} and ${s[s.length - 1]}`;
}

/** Token values for a Mini Tote Rack module (@/lib/mini-rack). */
function miniTokenValues(cols: number, rows: number, config: BuildConfig): Record<string, string> {
  const sideways = config.sideways === true;
  const opening = miniOpening(sideways);
  const depth = miniDepth(sideways);
  const depthStr = `${toFraction(depth)}"`;
  const uprightH = miniUpright(rows);
  const plateLen = miniPlateLength(cols, sideways);
  const plateLenStr = `${toFraction(plateLen)}"`;
  const numPosts = (cols + 1) * 2;
  const numRails = cols * rows * 2;
  const perPlateScrews = (cols + 1) * 2 * 2;
  const braces = braceLayout2x4(cols, rows, sideways, true);
  const backSupports = braces.segments.length;
  const perPanel = miniPiecesPer(MINI_PLY_PANEL, depth);
  const braceLen = braces.length >= depth ? `${depthStr} (no cut)` : `cut to ${toFraction(braces.length)}"`;
  const braceLayout = braceLayoutText(braces, cols, depth, "plywood");
  return {
    POSTS_QTY: String(numPosts),
    RAILS_QTY: String(numRails),
    RAIL_SCREWS_QTY: String(numRails * MINI.railScrewsPerEnd * 2),
    PLATE_SCREWS_QTY: String(perPlateScrews),
    BOTTOM_PLATE_SCREWS_QTY: String(perPlateScrews),
    TOP_PLATE_SCREWS_QTY: String(perPlateScrews),
    TOTES_QTY: String(cols * rows),
    BOARDS_QTY: String(packBoards([...Array(numPosts).fill(uprightH), ...Array(4).fill(plateLen)])),
    RAIL_BOARDS_QTY: String(Math.ceil((numRails + backSupports) / perPanel)),
    RAIL_PANELS_QTY: String(Math.ceil((numRails + backSupports) / perPanel)),
    RAIL_STRIPS_PER_PANEL: String(miniStripsPer(MINI_PLY_PANEL)),
    RAILS_PER_STRIP: String(miniPiecesPerStrip(MINI_PLY_PANEL, depth)),
    RAILS_PER_BOARD: String(perPanel),
    RAILS_PER_PANEL: String(perPanel),
    UNIT_DEPTH: depthStr,
    UPRIGHT_HEIGHT: `${toFraction(uprightH)}"`,
    UPRIGHT_DETAIL: `Cut to ${toFraction(uprightH)}"`,
    UPRIGHT_CUT: `Cut the 2×3s to ${toFraction(uprightH)}".`,
    PLATE_LENGTH: plateLenStr,
    RAIL_LENGTH: depthStr,
    RAIL_MARKS: joinMarks(miniRailTops(rows)),
    UNIT_WIDTH: plateLenStr,
    TOP_SHEETS_QTY: "1",
    TOP_SCREWS_QTY: String((cols + 1) * 2),
    TOP_SCREW_LINE: `${toFraction(MINI.plateD / 2)}"`,
    BACK_SUPPORTS_QTY: String(backSupports),
    BACK_SUPPORT_SCREWS_QTY: String(backSupports * 4),
    BACK_BRACE_LAYOUT: braceLayout,
    BRACE_LENGTH: braceLen,
    BRACE_SCREWS: braceScrewText(braces),
    OPENING_SPAN: `${toFraction(opening)}"`,
  };
}

function tokenValues(cols: number, rows: number, config: BuildConfig): Record<string, string> {
  if (config.toteType === "MINI") return miniTokenValues(cols, rows, config);
  const is2x4 = config.rails === "2x4";
  const geo = rails2x4Geometry(is2x4 && config.sideways === true, config.toteType);
  const opening = is2x4 ? geo.opening : config.toteType === "GM" ? 20.75 : 19.75;
  const depthStr = `${toFraction(is2x4 ? geo.depth : 30)}"`;
  const openingStr = `${toFraction(opening)}"`;
  const uprightH = is2x4 ? upright2x4(rows) : rows * 16; // rows × TIER_SPACING
  const plateLen = cols * opening + (cols + 1) * 1.5;
  const plateLenStr = toFraction(plateLen) + '"';

  const numPosts = (cols + 1) * 2; // front + back
  const numRails = cols * rows * 2; // left + right per bay per tier
  const railScrews = numRails * 4; // 2 screws per rail end × 2 ends
  // 2 screws per connection × 2 plates (front+back) × (cols+1) posts
  const perPlateScrews = (cols + 1) * 2 * 2;
  const braces = is2x4 ? braceLayout2x4(cols, rows, config.sideways === true, false, config.toteType) : installerBraceLayout(cols, rows, opening);
  const backSupports = braces.segments.length;
  const braceLen = braces.length >= geo.depth ? `${depthStr} (no cut)` : `cut to ${toFraction(braces.length)}"`;
  const braceLayout = braceLayoutText(braces, cols, geo.depth, is2x4 ? "ripped" : "plywood");
  const topSheets = plateLen > 192 ? 3 : plateLen > 96 ? 2 : 1;
  // Top screws: 1 per post location × 2 plates (front + back)
  const topScrews = (cols + 1) * 2;

  const uprightCut = is2x4
    ? uprightH >= STOCK
      ? "Use full-length 2×4×8' studs (96\") as uprights — no cut needed. Check that the factory ends are square; trim a hair off any that aren't and keep every upright the same length."
      : `Cut all 2×4×8' studs to ${toFraction(uprightH)}". Use a speed square to mark a clean line around the board, then make your cut. Stack finished pieces to verify equal length.`
    : "";

  return {
    POSTS_QTY: String(numPosts),
    RAILS_QTY: String(numRails),
    RAIL_SCREWS_QTY: String(railScrews),
    PLATE_SCREWS_QTY: String(perPlateScrews),
    BOTTOM_PLATE_SCREWS_QTY: String(perPlateScrews),
    TOP_PLATE_SCREWS_QTY: String(perPlateScrews),
    TOTES_QTY: String(cols * rows),
    BOARDS_QTY: String(packBoards([...Array(numPosts).fill(uprightH), ...Array(4).fill(plateLen)])),
    RAIL_BOARDS_QTY: String(Math.ceil((numRails + backSupports) / geo.railsPerBoard)),
    RAILS_PER_STRIP: String(geo.railsPerStrip),
    RAILS_PER_BOARD: String(geo.railsPerBoard),
    UNIT_DEPTH: depthStr,
    UPRIGHT_HEIGHT: `${toFraction(uprightH)}"`,
    UPRIGHT_DETAIL: is2x4 && uprightH >= STOCK ? 'Full 96" — no cut' : `Cut to ${toFraction(uprightH)}"`,
    UPRIGHT_CUT: uprightCut,
    PLATE_LENGTH: plateLenStr,
    RAIL_LENGTH: depthStr,
    RAIL_MARKS: joinMarks(railTopMarks2x4(rows)),
    UNIT_WIDTH: plateLenStr,
    TOP_SHEETS_QTY: String(topSheets),
    TOP_SCREWS_QTY: String(topScrews),
    TOP_SCREW_LINE: `1-3/4"`, // center of a 3-1/2" plate
    BACK_SUPPORTS_QTY: String(backSupports),
    BACK_SUPPORT_SCREWS_QTY: String(backSupports * 4),
    BACK_BRACE_LAYOUT: braceLayout,
    BRACE_LENGTH: braceLen,
    BRACE_SCREWS: braceScrewText(braces),
    OPENING_SPAN: openingStr,
  };
}

// Longest names first so e.g. UPRIGHT_HEIGHT isn't clipped by a shorter token
const TOKEN_RE = /RAIL_STRIPS_PER_PANEL|RAIL_PANELS_QTY|RAILS_PER_PANEL|UPRIGHT_DETAIL|UPRIGHT_HEIGHT|UPRIGHT_CUT|BOTTOM_PLATE_SCREWS_QTY|TOP_PLATE_SCREWS_QTY|PLATE_SCREWS_QTY|BACK_SUPPORT_SCREWS_QTY|BACK_SUPPORTS_QTY|TOP_SCREW_LINE|BACK_BRACE_LAYOUT|BRACE_LENGTH|BRACE_SCREWS|RAIL_BOARDS_QTY|RAIL_SCREWS_QTY|RAILS_QTY|POSTS_QTY|TOTES_QTY|BOARDS_QTY|TOP_SHEETS_QTY|TOP_SCREWS_QTY|RAILS_PER_STRIP|RAILS_PER_BOARD|PLATE_LENGTH|RAIL_LENGTH|RAIL_MARKS|UNIT_WIDTH|UNIT_DEPTH|OPENING_SPAN/g;

// ═══════════════════════════════════════════════════════════════════════════
// Runtime quantity calculator
// ═══════════════════════════════════════════════════════════════════════════

export function computeMaterials(
  step: AssemblyStep,
  cols: number,
  rows: number,
  config: BuildConfig
): MaterialItem[] {
  const values = tokenValues(cols, rows, config);
  return step.materials.map((m) => ({
    ...m,
    qty: values[m.qty] ?? m.qty,
    detail: m.detail.replace(TOKEN_RE, (t) => values[t] ?? t),
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// Token resolver — replaces PLATE_LENGTH, OPENING_SPAN, etc. in any string
// ═══════════════════════════════════════════════════════════════════════════

export function resolveTokens(
  text: string,
  cols: number,
  rows: number,
  config: BuildConfig
): string {
  const values = tokenValues(cols, rows, config);
  return text.replace(TOKEN_RE, (t) => values[t] ?? t);
}

// Re-export for backward compat
export { ALL_STEPS as ASSEMBLY_STEPS };
