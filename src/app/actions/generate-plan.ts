import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// GENERATE DIY PLAN — Server module that produces the complete, printable
// build plan for a tote organizer design (one unit or many, any size).
//
// DIY plans are built with 2×4 RAILS: 2×4s ripped in half carry the totes
// in a universal 21" bay, so the whole frame comes from 2×4×8' studs and
// plywood is only needed for worktops.
//
// Combines:
//   • the build engine — shopping list, global 8' board packing, plywood
//     (exactly what installers get for the same build)
//   • the assembly step system — the interactive guide's steps, generated
//     once per MODULE TYPE (identical modules are built the same way)
//   • unit-level steps for what happens after modules exist — joining
//     side-by-side modules, stacking tiers, the full-width worktop, and
//     anchoring tall units
//
// Deliberately NOT a "use server" action: the plan is a paid product, so
// callers (tote-plan-access.ts) check the purchase before generating it.
// ═══════════════════════════════════════════════════════════════════════════

import { generateBuildManifest } from "@/lib/buildEngine";
import type { BuildManifest, QuoteUnit } from "@/lib/buildEngine.types";
import {
  RAILS_2X4,
  braceLayout2x4,
  rails2x4Geometry,
  getStepsForConfig,
  computeMaterials,
  railTopMarks2x4,
  resolveTokens,
  upright2x4,
  type MaterialItem,
  type BuildConfig,
} from "@/components/visualizer/assemblySteps";
import { toFraction } from "@/lib/utils";
import { ledgeTopStep } from "@/lib/plan-ledge-top";
import { productLinkFor, type ProductStore } from "@/lib/plan-product-links";
import { TOTE_27GAL, toteSizeClass } from "@/lib/rails2x4";
import {
  BAY_OPENING_IN,
  bayOpeningSidewaysIn,
  MODULE_MAX_COLS,
  MODULE_MAX_COLS_SIDEWAYS,
  UNIT_DEPTH_IN,
  UNIT_DEPTH_SIDEWAYS_IN,
  casterPositions,
  designModules,
  designOuterSize,
  moduleFrameHeightIn,
  moduleWidthIn,
  moduleTypeTitle,
  tierInsetIn,
  unitTiers,
  unitToteCount,
  unitTopPieces,
  unitUprightXs,
  totePlanName,
  totePlanSummary,
  totePlanUnitLabel,
  unitLetter,
  unitDepthIn,
  unitOuterSize,
  type PlanModule,
  type PlanModuleType,
  type TotePlanDesign,
  type TotePlanLevel,
  type TotePlanToteType,
  isMiniDesign,
} from "@/lib/tote-plans";
import { generateMiniPlan } from "@/app/actions/generate-mini-plan";
import type { GuideScene } from "@/lib/guide-scene";

// ═══════════════════════════════════════════════════════════════════════════
// Output Types
// ═══════════════════════════════════════════════════════════════════════════

export interface PlanAssemblyStep {
  /** Guide step id (module steps match AssemblyStepSnapshots output) */
  id: string;
  stepNumber: number;
  title: string;
  instruction: string;
  materials: MaterialItem[];
  tools: { name: string; detail?: string }[];
  screwType?: { label: string; length: number; description: string };
  proTip?: string;
}

export interface PlanShoppingItem {
  name: string;
  detail: string;
  qty: number | string;
  /** Where to buy it (affiliate link) — hardware only */
  url?: string;
  store?: ProductStore;
}

export interface PlanCutPart {
  name: string;
  qty: number;
  length: string;
  material: string;
}

export interface PlanModuleTypeBuild extends PlanModuleType {
  /** Outside width of one module, inches */
  widthIn: number;
  /** Frame height of one module (without casters), inches */
  frameHeightIn: number;
  /** Parts to cut for ONE module of this type */
  parts: PlanCutPart[];
  /** Build steps for ONE module of this type */
  steps: PlanAssemblyStep[];
  /**
   * The interactive 3D guide for this module type, built on the server
   * (lib/server/guide-scene.ts). Attached only when a buyer opens the plan
   * (openTotePlan), not on every plan generation.
   */
  guide?: GuideScene;
}

export interface PlanUnit {
  index: number;
  /** "A", "B"… */
  letter: string;
  /** Size, e.g. "2×4" */
  label: string;
  cols: number;
  rows: number;
  toteType: TotePlanToteType;
  /** Levels stacked on the cols × rows rack (TotePlanUnit.stack) */
  stack?: TotePlanLevel[];
  /** Totes turned 90°: 30-1/4" bays (32" Greenmade-size), 20" deep */
  sideways: boolean;
  hasWheels: boolean;
  hasTop: boolean;
  widthIn: number;
  heightIn: number;
  /** This unit's modules, bottom tier first, left to right */
  modules: PlanModule[];
  /** Steps after the modules are built (empty for single-module units) */
  assemblySteps: PlanAssemblyStep[];
}

export interface PlanCutBoard {
  cuts: { length: number; label: string }[];
  remainder: number;
}

export interface CompleteDIYPlan {
  /** "mini": Mini Tote Rack (2×3 frame, plywood rails — see miniRails). Absent on 27-gal plans. */
  kind?: "mini";
  /** Frame lumber, for labels: "2×4" (27-gal) or "2×3" (mini) */
  frameLumber?: "2×4" | "2×3";
  /** Mini only: rails and back braces ripped from 3/4" plywood */
  miniRails?: {
    stockName: string;
    pieces: number;
    strips: number;
    piecesPerStrip: number;
    pieceLength: number;
    rails: number;
    braces: number;
  }[];
  name: string;
  summary: string;
  design: TotePlanDesign;
  toteCount: number;
  dimensions: { totalWidth: string; totalHeight: string; depth: string };
  units: PlanUnit[];
  moduleTypes: PlanModuleTypeBuild[];
  moduleCount: number;
  shoppingList: PlanShoppingItem[];
  totals: BuildManifest["totals"];
  /** Every 2×4×8' board for uprights + plates, packed exactly as the build engine packs them */
  cutBoards: PlanCutBoard[];
  /** 2×4×8' boards ripped into rails and back braces (6 pieces per board; 8 for sideways 20" rails) */
  railBoards: {
    boards: number;
    rails: number;
    braces: number;
    /** One entry per rail length in the design (30" standard, 20" sideways) */
    groups?: { boards: number; pieceLength: number; perHalf: number; rails: number; braces: number }[];
  };
  /** Ripping and plywood notes for the cut plan */
  plywoodNotes: string[];
  allTools: string[];
  safetyNotes: string[];
  generalNotes: string[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Constants (must match the build engine)
// ═══════════════════════════════════════════════════════════════════════════

const CASTER_SCREWS_EACH = 4;
const CASTERS_PER_KIT = 4;
const STRUCTURAL_SCREWS_PER_BOX = 95;
const SCREWS_3IN_PER_BOX = 137; // engine box sizes
const SCREWS_1_5_8_PER_BOX = 158;
const SCREW_SPARE = 1.1; // ~10% for strips and misses
const TALL_UNIT_IN = 84; // anchor anything taller than 7'

const BUILD_CONFIG_BASE = { rails: "2x4" } as const;

const inches = (n: number) => `${toFraction(n)}"`;

/**
 * Sideways bays are cut for one tote brand (@/lib/rails2x4): the tote's long
 * side spans the bay, and HDX- and Greenmade-size totes differ there by more
 * than the rails can absorb. Say which brand this plan is cut for, loudly.
 */
function sidewaysBrandNote(toteTypes: string[]): string {
  const classes = [...new Set(toteTypes.map((t) => toteSizeClass(t)))];
  const sized = classes
    .map((c) => `${inches(bayOpeningSidewaysIn(c))} for ${TOTE_27GAL[c].label} totes (${TOTE_27GAL[c].brands})`)
    .join("; ");
  const other = classes.length === 1 ? (classes[0] === "HDX" ? "GM" : "HDX") : null;
  return (
    `IMPORTANT — sideways bays are cut for your tote brand: ${sized}. ` +
    (other
      ? `Use only ${TOTE_27GAL[classes[0]].label} totes in the sideways units: ${
          other === "GM" ? "a Greenmade-size tote's body won't drop between the rails" : "an HDX-size tote's rim won't reach the rails and it will fall through"
        }.`
      : "Keep each brand in the units cut for it.") +
    " Upright units take either brand."
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Module type → parts + steps
// ═══════════════════════════════════════════════════════════════════════════

function moduleParts(t: PlanModuleType): PlanCutPart[] {
  const width = moduleWidthIn(t.cols, t.sideways, false, t.toteType);
  const depth = unitDepthIn(t.sideways);
  const upright = upright2x4(t.rows);
  const braces = braceLayout2x4(t.cols, t.rows, t.sideways, false, t.toteType);
  const parts: PlanCutPart[] = [
    {
      name: "Upright",
      qty: (t.cols + 1) * 2,
      length: upright >= RAILS_2X4.stock ? `${inches(upright)} (full stud, no cut)` : inches(upright),
      material: "2×4",
    },
    { name: "Plate", qty: 4, length: inches(width), material: "2×4" },
    { name: "Rail", qty: t.cols * t.rows * 2, length: inches(depth), material: "2×4 ripped in half" },
    {
      name: "Back Brace",
      qty: braces.segments.length,
      length: braces.length >= depth ? inches(depth) : inches(braces.length),
      material: "2×4 ripped in half",
    },
  ];
  if (t.hasTop) parts.push({ name: "Worktop", qty: 1, length: `${inches(width)} × ${inches(depth)}`, material: '3/4" plywood' });
  return parts;
}

function moduleSteps(t: PlanModuleType): PlanAssemblyStep[] {
  const config: BuildConfig = {
    ...BUILD_CONFIG_BASE,
    hasWheels: t.hasWheels,
    hasTop: t.hasTop,
    toteType: t.toteType,
    sideways: t.sideways,
  };
  return getStepsForConfig(config).map((step, idx) => ({
    id: step.id,
    stepNumber: idx + 1,
    title: resolveTokens(step.title, t.cols, t.rows, config),
    instruction: resolveTokens(step.instruction, t.cols, t.rows, config),
    materials: computeMaterials(step, t.cols, t.rows, config),
    tools: step.tools.map((tool) => ({
      ...tool,
      detail: tool.detail ? resolveTokens(tool.detail, t.cols, t.rows, config) : undefined,
    })),
    screwType: step.screwType,
    proTip: step.proTip ? resolveTokens(step.proTip, t.cols, t.rows, config) : undefined,
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// Unit-level steps — joining, stacking and the full-width worktop for
// multi-module units, plus wall anchoring for any tall stationary unit
// ═══════════════════════════════════════════════════════════════════════════

function topSheetsFor(widthIn: number): number {
  // Same thresholds as the build engine's top sheet count
  return widthIn > 192 ? 3 : widthIn > 96 ? 2 : 1;
}

/** Where an upper level that steps in goes on the level below it. */
function insetText(unit: PlanUnit, tier: number): string {
  const inset = tierInsetIn(unit, tier);
  if (inset === null) return "";
  return inset < 0.01
    ? "It's narrower than the level below: keep the left ends flush. "
    : `It's narrower than the level below: its left end goes ${inches(inset)} in from the left end of that level. `;
}

/** 8' plywood strips needed for top pieces of these widths (first fit, longest first, 1/8" per cut). */
function packStrips(widths: number[]): number {
  const strips: number[] = [];
  for (const w of [...widths].sort((a, b) => b - a)) {
    const i = strips.findIndex((left) => left >= w + 0.125);
    if (i >= 0) strips[i] -= w + 0.125;
    else strips.push(96 - w);
  }
  return strips.length;
}

function unitSteps(unit: PlanUnit): PlanAssemblyStep[] {
  const tiers = unitTiers(unit);
  const singleModule = tiers.length === 1 && tiers[0].modules.length === 1;
  const depth = inches(unitDepthIn(unit.sideways));

  const steps: Omit<PlanAssemblyStep, "stepNumber">[] = [];
  const seamsAt = (tier: number) => tiers[tier].modules.length - 1;
  const seams = seamsAt(0);
  const letters = (tier: number) =>
    unit.modules.filter((m) => m.tierIndex === tier).map((m) => m.name).join(" + ");

  const joinStep = (tier: number, tierLabel: string): Omit<PlanAssemblyStep, "stepNumber"> => ({
    id: `join-tier-${tier + 1}`,
    title: `Join the ${tierLabel} Modules`,
    instruction:
      `Stand the ${tierLabel.toLowerCase()} modules (${letters(tier)}, left to right) in their final spot. ` +
      "Push them together so the touching uprights meet face to face, then line up the fronts and the top plates so they're flush. " +
      "Clamp each pair of touching uprights and drive #9 × 3\" screws through one upright into the other — 3 screws per pair (near the top, middle and bottom), at the front and at the back.",
    materials: [
      { name: '#9 × 3" Screws', qty: String(seamsAt(tier) * 2 * 3), detail: "3 per pair of touching uprights, front and back" },
    ],
    tools: [
      { name: "Clamps", detail: "to pull uprights tight" },
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit" },
      { name: "Level" },
    ],
    screwType: { label: '#9 × 3" Star Drive', length: 3, description: "Construction screw — through one upright into the next. No pilot hole required." },
    proTip: "Check that the fronts are flush and the tops are level before the first screw — shim under a low module rather than forcing it.",
  });

  const bottomLabel = tiers.length > 1 ? "Bottom-Tier" : "";
  if (seams > 0) steps.push(joinStep(0, bottomLabel ? "Bottom-Tier" : "Side-by-Side"));

  // Units wider than one module get their casters once the bottom tier is
  // joined, spaced along the whole length (see casterPositions).
  if (unit.hasWheels && seams > 0) {
    const positions = casterPositions(unit);
    const count = positions.length * 2;
    const marks = positions.map((x) => inches(x));
    const markList = marks.length > 1 ? `${marks.slice(0, -1).join(", ")} and ${marks[marks.length - 1]}` : marks[0];
    steps.push({
      id: "attach-unit-casters",
      title: "Attach the Casters",
      instruction:
        `With a helper, tip the joined ${tiers.length > 1 ? "bottom tier" : "unit"} onto its back on a moving blanket or cardboard. ` +
        `Measuring from the left end, mark caster centerlines on the front and back bottom plates at ${markList} — each mark lands under an upright. ` +
        `Center a 5" swivel caster on every mark, front and back (${count} casters), and fasten each caster plate with 4 1/4" × 1" structural screws. Stand it back up and lock the casters.`,
      materials: [
        { name: '5" Swivel Casters', qty: String(count), detail: `${positions.length} pairs, front and back` },
        { name: '1/4" × 1" Structural Screws', qty: String(count * CASTER_SCREWS_EACH), detail: "4 per caster plate" },
      ],
      tools: [
        { name: "Drill/Driver" },
        { name: "Tape Measure" },
        { name: "Moving Blanket", detail: "or cardboard, to protect the frame" },
      ],
      screwType: { label: '1/4" × 1" Structural Screw', length: 1, description: "Through the caster plate into the 2×4 bottom plate." },
      proTip: "A caster at every mark keeps long units from sagging between ends. Lock them all before you stack, load, or lean anything on the unit.",
    });
  }

  for (let tier = 1; tier < tiers.length; tier++) {
    const perModulePlate = tiers[tier].modules.map((m) => moduleWidthIn(m.cols, unit.sideways, false, unit.toteType));
    const screws = perModulePlate.reduce((s, w) => s + Math.max(2, Math.ceil(w / 12)) * 2, 0);
    steps.push({
      id: `stack-tier-${tier + 1}`,
      title: tiers.length > 2 ? `Stack Tier ${tier + 1}` : "Stack the Upper Tier",
      instruction:
        `With a helper, lift each upper module (${letters(tier)}) onto the module directly below it. ` +
        insetText(unit, tier) +
        "Line the uprights up with the uprights underneath and keep the fronts flush. " +
        "Drive #9 × 3\" screws down through the upper module's bottom plate into the top plate below, about every 12\" along the front and back plates.",
      materials: [{ name: '#9 × 3" Screws', qty: String(screws), detail: "about every 12\" along front and back plates" }],
      tools: [
        { name: "Step Ladder" },
        { name: "Drill/Driver" },
        { name: "T-25 Star Bit" },
        { name: "Clamps", detail: "hold plates together while fastening" },
      ],
      screwType: { label: '#9 × 3" Star Drive', length: 3, description: "Construction screw — through the upper bottom plate into the lower top plate." },
      proTip: unit.hasWheels
        ? "Never lift a module overhead alone. Lock every caster before you stack, and load the bottom tier first so the unit stays bottom-heavy."
        : "Never lift a module overhead alone. Screw the bottom tier to the wall studs first (see the anchoring step) so it can't tip while you stack.",
    });
    if (seamsAt(tier) > 0) steps.push(joinStep(tier, tiers.length > 2 ? `Tier ${tier + 1}` : "Upper-Tier"));
  }

  // A single-module unit's worktop is part of the module's own steps
  if (unit.hasTop && unit.stack) {
    steps.push(ledgeTopStep(unit, topSheetsFor, depth, "2×4"));
  } else if (unit.hasTop && !singleModule) {
    const sheets = topSheetsFor(unit.widthIn);
    const pieceW = unit.widthIn / sheets;
    const postCount = unitUprightXs(unit).length;
    steps.push({
      id: "attach-unit-top",
      title: "Attach the Plywood Top",
      instruction:
        sheets === 1
          ? `Cut one piece of 3/4" plywood to ${inches(unit.widthIn)} × ${depth} and set it on the top plates, flush with the front and both ends. ` +
            "Drive #9 × 1-5/8\" screws down through the plywood into the top plates at every upright location, front and back."
          : `The top spans ${inches(unit.widthIn)}, wider than one sheet. Cut ${sheets} pieces of 3/4" plywood, each about ${inches(pieceW)} × ${depth}, ` +
            "adjusting the cut so every seam lands over a pair of joined uprights. Set them flush with the front and ends, then drive #9 × 1-5/8\" screws through the plywood into the top plates at every upright location, front and back — plus one extra screw on each side of every seam.",
      materials: [
        { name: '3/4" Plywood', qty: String(sheets), detail: `cut to ${depth} deep` },
        { name: '#9 × 1-5/8" Screws', qty: String(postCount * 2 + (sheets - 1) * 4), detail: "every upright, front and back" },
      ],
      tools: [
        { name: "Circular Saw", detail: "or Table Saw" },
        { name: "Tape Measure" },
        { name: "Drill/Driver" },
        { name: "T-25 Star Bit" },
      ],
      screwType: { label: '#9 × 1-5/8" Star Drive', length: 1.625, description: "Through the plywood top into the 2×4 top plate." },
      proTip: "Sand the edges and corners, especially if this will be a work surface.",
    });
  }

  if (!unit.hasWheels && (tiers.length > 1 || unit.heightIn > TALL_UNIT_IN)) {
    steps.push({
      id: "anchor-to-wall",
      title: "Anchor It to the Wall",
      instruction:
        "Tall units must be fastened to the wall so they can't tip. Find the wall studs behind the unit with a stud finder. " +
        "At each stud the unit's back uprights cross, drive a #9 × 3\" screw through the back upright into the stud — one near the top of every tier.",
      materials: [{ name: '#9 × 3" Screws', qty: "1 per stud per tier", detail: "through back uprights into wall studs" }],
      tools: [{ name: "Stud Finder" }, { name: "Drill/Driver" }, { name: "T-25 Star Bit" }, { name: "Level" }],
      screwType: { label: '#9 × 3" Star Drive', length: 3, description: "Through a back upright into a wall stud." },
      proTip: "If a stud doesn't line up with an upright, screw a 2×4 cleat across the studs first and fasten the uprights to the cleat.",
    });
  }

  return steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Generator
// ═══════════════════════════════════════════════════════════════════════════

export async function generateDIYPlan(design: TotePlanDesign): Promise<CompleteDIYPlan> {
  if (isMiniDesign(design)) return generateMiniPlan(design);
  const { modules, types } = designModules(design);
  // Cut labels name the module type by the modules it covers ("A, C"),
  // shortened when long so it fits on the board bar.
  const typeLabel = new Map(types.map((t) => [t.letter, t.label.length > 12 ? `${t.moduleNames[0]}…` : t.label]));
  const letterByKey = new Map(modules.map((m) => [m.key, typeLabel.get(m.type) ?? m.name]));

  // ── Build engine in 2×4-rail mode — what an installer building with 2×4
  //    rails gets. The engine keeps 2×4-rail units to one tier, so each
  //    stacked tier goes in as its own band (casters on the bottom band,
  //    worktop on the top band) and its module keys are mapped back.
  //    The engine splits width the same way the plan does (4 wide, 2
  //    sideways — lib/module-split).
  //    An upper level is split at the seams of the rack below it, not from
  //    its own left end, so each of its modules goes in as a band.
  const bands: { unitIndex: number; tierIndex: number; widthIndex?: number }[] = [];
  const quoteUnits: QuoteUnit[] = [];
  design.units.forEach((u, unitIndex) => {
    const tiers = unitTiers(u);
    const topOfBase = tiers.filter((t) => t.level === 0).length - 1;
    const sideways = u.sideways === true;
    const pieces = tiers.flatMap<{ rows: number; tierIndex: number; cols: number; widthIndex?: number }>(({ rows, level, modules: ms }, tierIndex) =>
      level === 0
        ? [{ rows, tierIndex, cols: u.cols }]
        : ms.map((m, widthIndex) => ({ rows, tierIndex, cols: m.cols, widthIndex })),
    );
    pieces.forEach(({ rows, tierIndex, cols, widthIndex }) => {
      bands.push({ unitIndex, tierIndex, widthIndex });
      quoteUnits.push({
        cols,
        rows,
        toteType: u.toteType === "GM" ? "GM" : "HDX",
        unitType: "standard",
        orientation: sideways ? "sideways" : "standard",
        hasTotes: true,
        hasWheels: u.hasWheels && tierIndex === 0,
        hasTop: u.hasTop && tierIndex === topOfBase,
        price: 0, // not relevant for DIY plans
        totalW: unitOuterSize(u).widthIn,
        totalH: moduleFrameHeightIn(rows),
        depth: unitDepthIn(sideways),
        desc: totePlanUnitLabel(u),
        use2x4Rails: true,
      });
    });
  });
  const manifest = generateBuildManifest(quoteUnits);
  // Engine key "<band>-<widthModIndex>-0" → plan key "<unit>-<widthModIndex>-<tier>"
  const planKey = (engineKey: string) => {
    const [band, width] = engineKey.split("-").map(Number);
    const b = bands[band];
    return b ? `${b.unitIndex}-${b.widthIndex ?? width}-${b.tierIndex}` : engineKey;
  };

  // ── Cut boards — the engine's global packing, labeled by module type ─
  const cutBoards: PlanCutBoard[] = (manifest.stock_boards ?? []).map((b) => ({
    cuts: b.cuts.map((c) => ({
      length: c.len,
      // Engine names parts "Post"/"Plate" (+ " T2" for tiers); plans call posts uprights
      label: `${letterByKey.get(planKey(c.modKey)) ?? ""} ${c.name.replace(/ T\d+$/, "").replace(/^Post$/, "Upright")}`.trim(),
    })),
    remainder: Math.round(b.rem * 100) / 100,
  }));
  // Rails and braces are crosscut to the rack depth: 30" pieces (6 per
  // board) for standard racks, 20" pieces (8 per board) for sideways ones.
  const railGroups = [false, true]
    .map((sideways) => {
      const ms = modules.filter((m) => m.sideways === sideways);
      const geo = rails2x4Geometry(sideways);
      const rails = ms.reduce((s, m) => s + m.cols * m.rows * 2, 0);
      const braces = ms.reduce((s, m) => s + braceLayout2x4(m.cols, m.rows, sideways, false, m.toteType).segments.length, 0);
      return { sideways, geo, rails, braces, boards: Math.ceil((rails + braces) / geo.railsPerBoard) };
    })
    .filter((g) => g.rails > 0);
  const railBoards = {
    boards: railGroups.reduce((s, g) => s + g.boards, 0),
    rails: railGroups.reduce((s, g) => s + g.rails, 0),
    braces: railGroups.reduce((s, g) => s + g.braces, 0),
    groups: railGroups.map((g) => ({
      boards: g.boards,
      pieceLength: g.geo.depth,
      perHalf: g.geo.railsPerStrip,
      rails: g.rails,
      braces: g.braces,
    })),
  };

  // ── Module types ─────────────────────────────────────────────────────
  const moduleTypes: PlanModuleTypeBuild[] = types.map((t) => ({
    ...t,
    widthIn: moduleWidthIn(t.cols, t.sideways, false, t.toteType),
    frameHeightIn: moduleFrameHeightIn(t.rows),
    parts: moduleParts(t),
    steps: moduleSteps(t),
  }));

  // ── Units ────────────────────────────────────────────────────────────
  const units: PlanUnit[] = design.units.map((u, index) => {
    const size = unitOuterSize(u);
    const unit: PlanUnit = {
      index,
      letter: unitLetter(index),
      label: totePlanUnitLabel(u),
      cols: u.cols,
      rows: u.rows,
      ...(u.stack ? { stack: u.stack } : {}),
      toteType: u.toteType,
      sideways: u.sideways === true,
      hasWheels: u.hasWheels,
      hasTop: u.hasTop,
      widthIn: size.widthIn,
      heightIn: size.heightIn,
      modules: modules.filter((m) => m.unitIndex === index),
      assemblySteps: [],
    };
    unit.assemblySteps = unitSteps(unit);
    return unit;
  });

  // ── Shopping list — engine lumber/plywood/totes; casters and screws
  //    counted from the plan's own steps so the list matches the build.
  const casterCount = design.units.reduce((s, u) => s + casterPositions(u).length * 2, 0);
  const screwCount = (label: string) => {
    const fromSteps = (steps: PlanAssemblyStep[], times: number) =>
      steps.reduce(
        (sum, step) =>
          sum +
          step.materials
            .filter((m) => m.name === label)
            .reduce((n, m) => n + (Number.parseInt(m.qty, 10) || 0), 0) * times,
        0,
      );
    return (
      moduleTypes.reduce((s, t) => s + fromSteps(t.steps, t.count), 0) +
      units.reduce((s, u) => s + fromSteps(u.assemblySteps, 1), 0)
    );
  };
  // Plywood: the engine buys a sheet per worktop piece. A sideways top is
  // only 20" deep, so one 4×8 sheet rips into two 20" strips — two pieces.
  //    The short ledge pieces of a peaked rack share 8' strips.
  const topStrips = (sideways: boolean) => {
    const racks = units.filter((u) => u.hasTop && u.sideways === sideways);
    const ledges = racks.filter((u) => u.stack).flatMap((u) => unitTopPieces(u, topSheetsFor).map((p) => p.w));
    return racks.reduce((s, u) => s + (u.stack ? 0 : topSheetsFor(u.widthIn)), 0) + packStrips(ledges);
  };
  const standardTopPieces = topStrips(false);
  const sidewaysTopPieces = topStrips(true);
  const sheetsForTops = standardTopPieces + Math.ceil(sidewaysTopPieces / 2);
  const plywoodSheets = units.some((u) => u.stack) ? sheetsForTops : Math.min(manifest.totals.sheets, sheetsForTops);
  const screws3 = Math.ceil(screwCount('#9 × 3" Screws') * SCREW_SPARE);
  const screws158 = Math.ceil(screwCount('#9 × 1-5/8" Screws') * SCREW_SPARE);
  const shoppingList: PlanShoppingItem[] = [];
  for (const item of manifest.shopping_list) {
    if (item.name === "2x4 Lumber" && /ripped/i.test(item.detail)) {
      shoppingList.push({ ...item, qty: railBoards.boards, detail: `8 ft — rip into ${railBoards.rails} rails + ${railBoards.braces} back braces (${railGroups.map((g) => `${g.geo.railsPerBoard} per board at ${inches(g.geo.depth)}`).join(", ")})` });
    } else if (item.name === "2x4 Lumber") {
      shoppingList.push({ ...item, detail: "8 ft studs — uprights and plates" });
    } else if (item.name === "Plywood") {
      if (plywoodSheets > 0) {
        shoppingList.push({
          ...item,
          qty: plywoodSheets,
          detail: sidewaysTopPieces > 0 ? '3/4" sheets — worktops (each sheet rips into two 20" strips)' : '3/4" sheets — worktops',
        });
      }
    } else if (item.name === "Caster Kits") {
      const kits = Math.ceil(casterCount / CASTERS_PER_KIT);
      shoppingList.push({
        ...item,
        qty: kits,
        detail: `5" swivel casters, 4pk — ${casterCount} casters needed${kits * CASTERS_PER_KIT > casterCount ? ` (${kits * CASTERS_PER_KIT - casterCount} spare)` : ""}`,
      });
      const structural = screwCount('1/4" × 1" Structural Screws');
      shoppingList.push({
        name: '1/4" × 1" Structural Screws',
        detail: `${structural} for caster plates (${STRUCTURAL_SCREWS_PER_BOX}ct box)`,
        qty: `${Math.ceil(structural / STRUCTURAL_SCREWS_PER_BOX)} Box`,
      });
    } else if (/Screws/.test(item.name)) {
      // replaced by step-derived counts below
    } else {
      shoppingList.push(item);
    }
  }
  shoppingList.push({
    name: '#9 × 3" Star-Drive Screws',
    detail: `${screws3} incl. ~10% spare (${SCREWS_3IN_PER_BOX}ct box)`,
    qty: `${Math.ceil(screws3 / SCREWS_3IN_PER_BOX)} Box`,
  });
  if (screws158 > 0) {
    shoppingList.push({
      name: '#9 × 1-5/8" Star-Drive Screws',
      detail: `${screws158} incl. ~10% spare — worktops (${SCREWS_1_5_8_PER_BOX}ct box)`,
      qty: `${Math.ceil(screws158 / SCREWS_1_5_8_PER_BOX)} Box`,
    });
  }
  for (const item of shoppingList) {
    const link = productLinkFor(item.name);
    if (link) Object.assign(item, link);
  }
  const totals = { ...manifest.totals, sheets: plywoodSheets, wheelKits: Math.ceil(casterCount / CASTERS_PER_KIT) };

  // ── Rail + plywood notes ─────────────────────────────────────────────
  const topSheets = units.reduce((s, u) => s + unitTopPieces(u, topSheetsFor).length, 0);
  // One entry per module type: "A1, A2: 4 at 30\" (no cut)" / "B1: 4 cut to 21-1/2\""
  const braceNotes = moduleTypes.map((t) => {
    const b = braceLayout2x4(t.cols, t.rows, t.sideways, false, t.toteType);
    const depth = unitDepthIn(t.sideways);
    const n = b.segments.length * t.count;
    const how = b.length >= depth ? `at ${inches(depth)} (no cut)` : `cut to ${inches(b.length)}`;
    const where =
      b.style === "crossing"
        ? `, about ${b.angle}° from the plate in the next bay across the first upright to the end upright`
        : b.style === "diagonal"
          ? `, about ${b.angle}° plate to plate across the first upright`
          : `, about ${b.angle}° from the plate to the end upright`;
    return `${moduleTypeTitle(t)}: ${n} ${how}${where}`;
  });
  const plywoodNotes = [
    ...railGroups.map(
      (g) =>
        `${railGroups.length > 1 ? (g.sideways ? "Sideways rails: " : "Standard rails: ") : "Rails: "}rip ${g.boards} straight 2×4×8' board${g.boards === 1 ? "" : "s"} down the middle (fence at 1-9/16"), then crosscut each half into ${g.geo.railsPerStrip} rails at ${inches(g.geo.depth)}. That makes ${g.boards * g.geo.railsPerBoard} pieces — you need ${g.rails} rails plus ${g.braces} back braces.`,
    ),
    `Back braces: ${braceNotes.join("; ")}. Square ends, no angle cuts — every brace screw lands on a plate or an upright. A brace that needs a shorter piece comes from the same ripped pieces.`,
    `Rail heights (top edge, measured up from the bottom of each upright): ${railTopMarks2x4(6).map((m) => inches(m)).join(", ")} — 16" apart; use as many as the module is tall. From the floor, add 1-1/2" for the bottom plate${modules.some((m) => m.hasWheels) ? " (plus the casters)" : ""}.`,
  ];
  if (topSheets > 0) {
    plywoodNotes.push(
      `Worktop${topSheets > 1 ? "s" : ""}: ${topSheets} piece${topSheets > 1 ? "s" : ""} of 3/4" plywood, ${[...new Set(units.filter((u) => u.hasTop).map((u) => inches(unitDepthIn(u.sideways))))].join(" or ")} deep — see the top step for exact widths. Plywood to buy: ${plywoodSheets} sheet${plywoodSheets === 1 ? "" : "s"}${sidewaysTopPieces > 1 ? " (rip each sheet lengthwise into two 20\" strips)" : ""}.`,
    );
  } else {
    plywoodNotes.push("No plywood needed — the whole frame is 2×4.");
  }

  // ── Tools ────────────────────────────────────────────────────────────
  const toolSet = new Set<string>();
  for (const t of moduleTypes) for (const step of t.steps) for (const tool of step.tools) toolSet.add(tool.name);
  for (const u of units) for (const step of u.assemblySteps) for (const tool of step.tools) toolSet.add(tool.name);
  const allTools = Array.from(toolSet).sort();

  // ── Notes ────────────────────────────────────────────────────────────
  const size = designOuterSize(design);
  const safetyNotes = [
    "Always wear safety glasses when operating power tools.",
    "Use a push stick when ripping narrow strips on the table saw.",
    "Keep fingers at least 6\" from saw blades at all times.",
    "Work on a flat, stable surface to keep assemblies square.",
    "Get a helper to stand any module upright if it's taller than 5 feet.",
    "Wear hearing protection when using a miter saw or table saw.",
  ];
  if (units.some((u) => u.heightIn > TALL_UNIT_IN)) {
    safetyNotes.push("Units taller than 7 feet must be anchored to wall studs (stationary) or kept with casters locked and loaded bottom-heavy (rolling).");
  }

  const generalNotes = [
    `Every ${design.units.some((u) => u.sideways) ? "standard " : ""}bay is a universal ${inches(BAY_OPENING_IN)} opening between uprights: it should fit most brands of 27-gallon totes (HDX, Greenmade and others), but double-check your totes' measurements before you build. Each tote hangs by its rim on two 2×4 rails.`,
    'Built from standard 2×4s (actual 1-1/2" × 3-1/2"). Rails are 2×4s ripped in half; plywood is only used for worktops.',
    "Screws are #9 star-drive construction screws. No pilot holes needed in 2×4 or plywood.",
    `Finished size: ${inches(size.widthIn)} W × ${inches(size.heightIn)} H × ${inches(size.depthIn)} D${design.units.length > 1 ? " (all units side by side, tallest unit)" : ""}.`,
    "Use the cut plan to cut parts for every module at once — it's packed to waste the fewest boards. Step quantities are for ONE module.",
  ];
  if (design.units.some((u) => u.sideways)) {
    generalNotes.splice(
      1,
      0,
      `${design.units.length > 1 ? "Sideways units turn" : "Sideways turns"} each tote 90° so its long side faces out, and the rack is only ${inches(UNIT_DEPTH_SIDEWAYS_IN)} deep (${inches(UNIT_DEPTH_IN - UNIT_DEPTH_SIDEWAYS_IN)} shallower than standard), for narrow garages and walkways. Sideways modules are at most ${MODULE_MAX_COLS_SIDEWAYS} totes wide so every plate still comes out of an 8' 2×4.`,
      sidewaysBrandNote(design.units.filter((u) => u.sideways).map((u) => u.toteType)),
    );
  }
  if (modules.length > 1) {
    generalNotes.push(
      `Big walls are built from self-contained modules: no more than ${MODULE_MAX_COLS} totes wide (${MODULE_MAX_COLS_SIDEWAYS} sideways) so plates fit an 8' board, and 6 tall so uprights do. Units are lettered A, B, C…; a unit made of several modules numbers them A1, A2… Identical modules are grouped so you build one, then repeat it.`,
    );
  }
  if (casterCount > 0) {
    generalNotes.push(
      `Casters: ${casterCount} 5" swivel casters in all — 4 on units up to 4 totes wide, 6 on units over 8', plus a pair for every further 48" of length. Every caster sits under an upright.`,
    );
  }

  return {
    name: totePlanName(design),
    railBoards,
    summary: totePlanSummary(design),
    design,
    toteCount: design.units.reduce((s, u) => s + unitToteCount(u), 0),
    dimensions: {
      totalWidth: inches(size.widthIn),
      totalHeight: inches(size.heightIn),
      depth: inches(size.depthIn),
    },
    units,
    moduleTypes,
    moduleCount: modules.length,
    shoppingList,
    totals,
    cutBoards,
    plywoodNotes,
    allTools,
    safetyNotes,
    generalNotes,
  };
}
