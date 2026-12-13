// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what's wrong with a design
//
// errors    block purchase: the plan set would be wrong, unbuildable, or
//           rest on a number nobody has sourced yet
// warnings  shown, don't block
//
// Sources of both: features the engine doesn't frame yet, what the framing
// engine found while framing (spans, fits, overlaps of openings), and every
// placeholder rule (rules/framing.ts) or unconfirmed design basis the
// design relies on. Anything outside the tables is "requires an engineered
// design": never extrapolated.
// ═══════════════════════════════════════════════════════════════════════════

import { openingName } from "@/lib/structures/opening-name";
import { frameStructure, type FramingIssue, type FramingResult } from "@/lib/structures/framing";
import { isCoopOpening, isDoor, isFramedType } from "@/lib/structures/framing/openings";
import {
  COLLAR_TIE,
  DOUBLE_SILL_OVER,
  GAMBREL_TRUSS,
  LOFT_LEDGER,
  METAL_MIN_SLOPE,
  RAMP,
  RAMP_FASTENING,
  SITE_DOOR,
  SHINGLE_MIN_SLOPE,
  HEADER_SPANS,
  JACKS_PER_SIDE,
  LADDER_SPACING,
  PANEL_SPAN,
  NONBEARING_HEADER,
  PLATE_SPLICE_OFFSET,
  RAFTER_TIE,
  DOOR_ROUGH_OPENING,
  WINDOW_ROUGH_OPENING,
  STUD_HEIGHT_LIMIT,
  type Rule,
} from "@/lib/structures/rules/framing";
import { isMidcoWindow } from "@/lib/structures/rules/products";
import { palletCheck } from "@/lib/structures/haul";
import { CLEAR_PANEL, MESH, COOP_LEGS, COOP_SPACE, DROPPINGS_BOARD, HENS_PER_NEST, NEST_BANK, NEST_HEIGHT, NEST_LIP, NEST_SIZE, POP_DOOR, POP_RAMP, RAMP_CLEATS, ROOST_BAR, ROOST_CLEARANCE, ROOST_FROM_WALL, ROOST_HEIGHT, ROOST_NEST_DISTANCE, ROOST_PER_BIRD, ROOST_SPACING, ROOST_SUPPORT, RUN_FRAME, RUN_MESH, RUN_SPACE, TRACTOR, TRACTOR_UNDER, VENT_PER_BIRD, VENT_SCREEN } from "@/lib/structures/rules/coop";
import { DESIGN_BASIS } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";

export interface ValidationResult {
  errors: FramingIssue[];
  warnings: FramingIssue[];
  /** No errors */
  ok: boolean;
}

const unsupported = (ref: string, message: string): FramingIssue => ({ level: "error", code: "unsupported", ref, message: `${message} isn't available yet.` });

function unsupportedFeatures(spec: StructureSpec): FramingIssue[] {
  const out: FramingIssue[] = [];
  if (spec.kind === "coop" && !spec.coop) out.push({ level: "error", code: "coop-missing", ref: "coop", message: "This coop has no flock set: say how many birds it's for." });
  const coop = spec.kind === "coop" ? spec.coop : undefined;
  if (coop?.style === "tractor") {
    if (!coop.run) out.push({ level: "error", code: "tractor-run", ref: "run", message: "A tractor moves with its run: add the run (Run tab)." });
    if (spec.foundation.type !== "legs") out.push({ level: "error", code: "tractor-legs", ref: "foundation", message: "A tractor's coop stands on legs over its runners." });
  }
  if (spec.roof.framing !== "rafters") out.push(unsupported("roof", "Truss framing"));
  if (spec.walls.corners !== "three-stud") out.push(unsupported("walls", "California corners"));
  const legs = spec.foundation.type === "legs";
  if (legs && coop?.style !== "raised" && coop?.style !== "tractor") out.push(unsupported("foundation", "Legs under anything but a raised coop or a tractor"));
  else if (!legs && spec.foundation.type !== "skids" && spec.foundation.type !== "gravel-skids") out.push(unsupported("foundation", `A ${spec.foundation.type} foundation`));
  if (coop?.style === "raised" && !legs) out.push({ level: "error", code: "coop-style", ref: "foundation", message: "A raised coop stands on legs: set its foundation to legs." });
  if (spec.kind !== "coop" && spec.openings.some((o) => isCoopOpening(o.type))) out.push({ level: "error", code: "coop-opening", ref: "openings", message: "Pop doors, clean-out doors and vents are for coops." });
  if (spec.loft && spec.roof.style !== "gable" && spec.roof.style !== "saltbox") out.push(unsupported("loft", `A loft under a ${spec.roof.style} roof`));
  for (const o of spec.openings) {
    if (!isFramedType(o.type)) out.push(unsupported(o.id, `A ${o.type} opening`));
  }
  return out;
}

/** Placeholder rules (and the unconfirmed design basis) this design leans on. */
function unsourced(spec: StructureSpec, framing: FramingResult): FramingIssue[] {
  const used: Rule<unknown>[] = [STUD_HEIGHT_LIMIT];
  const framed = framing.walls.flatMap((w) => w.openings);
  if (framed.length > 0) used.push(JACKS_PER_SIDE);
  if (framed.some((o) => isDoor(o.type) && o.type !== "door-barn-sitebuilt")) used.push(DOOR_ROUGH_OPENING);
  if (framed.some((o) => !isDoor(o.type))) used.push(WINDOW_ROUGH_OPENING);
  if (framed.some((o) => o.header.kind === "bearing")) used.push(HEADER_SPANS);
  if (framed.some((o) => o.header.kind === "flat")) used.push(NONBEARING_HEADER);
  if (framed.some((o) => !isDoor(o.type))) used.push(DOUBLE_SILL_OVER);
  // More than one top or cap plate on a wall means a splice was made
  const plates = new Map<string, number>();
  for (const m of framing.members) {
    if (m.role === "top-plate" || m.role === "cap-plate") plates.set(`${m.assembly}|${m.role}`, (plates.get(`${m.assembly}|${m.role}`) ?? 0) + 1);
  }
  if ([...plates.values()].some((n) => n > 1)) used.push(PLATE_SPLICE_OFFSET);
  if (framing.roof && (framing.roof.style === "gable" || framing.roof.style === "saltbox")) used.push(RAFTER_TIE, COLLAR_TIE);
  if (framing.roof?.style === "gambrel") used.push(GAMBREL_TRUSS);
  if (framing.doors.length > 0) used.push(SITE_DOOR);
  if (framing.ramp) used.push(RAMP, RAMP_FASTENING);
  if (framing.loft?.decks.length) used.push(LOFT_LEDGER);
  if (framing.roof && spec.roof.rakeOverhang > 0) used.push(LADDER_SPACING);
  // Every sheet we list spans 16" as subfloor and 24" as roof sheathing; the table is leaned on only past that
  if ((spec.floor.subfloor !== "none" && framing.floor.spacing > 16) || (framing.roof && framing.roof.spacing > 24)) used.push(PANEL_SPAN);
  const coop = spec.kind === "coop" ? spec.coop : undefined;
  if (coop && framing.coop) {
    used.push(COOP_SPACE[coop.birdSize], HENS_PER_NEST, ROOST_PER_BIRD, ROOST_BAR, ROOST_SPACING, ROOST_FROM_WALL, ROOST_HEIGHT, ROOST_SUPPORT, VENT_PER_BIRD);
    if (framing.coop.nests) used.push(NEST_SIZE[coop.birdSize], NEST_HEIGHT, NEST_LIP, NEST_BANK, ROOST_NEST_DISTANCE);
    if (framing.coop.droppingsBoard) used.push(DROPPINGS_BOARD, ROOST_CLEARANCE);
    if (spec.openings.some((o) => o.type === "vent")) used.push(VENT_SCREEN);
    if (spec.openings.some((o) => o.type === "pop-door")) used.push(POP_DOOR);
    if (framing.coop.popRamp) used.push(POP_RAMP, RAMP_CLEATS);
    if (framing.coop.legs) used.push(COOP_LEGS);
    if (framing.run) used.push(RUN_SPACE[coop.birdSize], RUN_MESH, RUN_FRAME);
    if (framing.run?.tractor) used.push(TRACTOR);
    if (framing.run?.under) used.push(TRACTOR_UNDER);
    if (framing.run || spec.openings.some((o) => o.type === "vent")) used.push(MESH);
    if (coop.run?.roof === "clear") used.push(CLEAR_PANEL);
  }

  const out: FramingIssue[] = [...new Set(used)]
    .filter((r) => r.status === "placeholder")
    .map((r) => ({ level: "error", code: "unsourced-rule", ref: r.id, message: `Not yet sourced: ${sentence(r.source.replace(/^TODO\(source\):\s*/, ""))}` }));
  if (!DESIGN_BASIS.confirmed) {
    out.push({
      level: "error",
      code: "design-basis",
      ref: "design-basis",
      message: `Design basis not yet confirmed by the owner (${DESIGN_BASIS.species} ${DESIGN_BASIS.grade}, ${DESIGN_BASIS.floorLiveLoadPsf} psf floor, ${DESIGN_BASIS.roofDeadLoadPsf} psf roof dead load, L/${DESIGN_BASIS.rafterDeflection} rafters).`,
    });
  }
  return out;
}

/** Smallest shed, inches: the designer's shed sizes start at 4 ft */
export const SHED_MIN_SIZE = 48;

export function validateStructure(spec: StructureSpec, framing: FramingResult = frameStructure(spec)): ValidationResult {
  const issues: FramingIssue[] = [...unsupportedFeatures(spec), ...framing.issues];
  if (spec.kind === "shed" && Math.min(spec.width, spec.depth) < SHED_MIN_SIZE) {
    issues.push({ level: "error", code: "size-small", ref: "size", message: `A shed is at least ${SHED_MIN_SIZE / 12} ft each way; smaller sizes are for coops.` });
  }

  // Stud height and spacing: IRC Table R602.3(5). Measured conservatively
  // from the top of the subfloor to the top of the plates; a gable wall's
  // limit covers the wall and its tallest gable stud together, since the
  // gable wall's plate isn't tied back by ceiling framing.
  const studRule = STUD_HEIGHT_LIMIT.value[spec.walls.stud];
  // Top of the tallest end-wall stud above the subfloor (gable studs stand on the plates, a gambrel's on the end truss)
  const gableTop = Math.max(spec.wallHeight, ...framing.members.filter((m) => m.role === "gable-stud").map((m) => m.position[1] + m.length / 2 - framing.floor.floorTop));
  // A lean-to's high wall is the tallest eave wall
  const eaveHeight = Math.max(...framing.walls.filter((w) => w.id === "left" || w.id === "right").map((w) => w.height));
  const heights: [string, number, { height: number; spacing: number }][] = [
    ["bearing (eave) walls", eaveHeight, studRule.bearing],
    ["gable-end walls", gableTop, studRule.nonbearing],
  ];
  for (const [what, height, limit] of heights) {
    if (height > limit.height + 1e-6) {
      issues.push({
        level: "error",
        code: "wall-height",
        ref: "walls",
        message: `The ${what} are ${Math.round(height * 100) / 100}" tall, over the ${limit.height / 12} ft ${spec.walls.stud} stud limit in IRC Table R602.3(5).`,
      });
    }
    if (spec.walls.spacing > limit.spacing) {
      issues.push({ level: "error", code: "stud-spacing", ref: "walls", message: `${spec.walls.spacing}" stud spacing is over IRC Table R602.3(5)'s ${limit.spacing}" for ${what}.` });
    }
  }
  // Sheet spans: the subfloor over the joists, the roof sheathing over the rafters (IRC Table R503.2.1.1(1))
  if (spec.floor.subfloor !== "none") {
    const p = PANEL_SPAN.value[spec.floor.subfloor];
    if (framing.floor.spacing > p.floor) {
      issues.push({
        level: "error",
        code: "subfloor-span",
        ref: "floor",
        message: `${framing.floor.spacing}" joist spacing is wider than a ${p.rating} subfloor sheet spans (${p.floor}"): use 3/4" tongue-and-groove or close up the joists.`,
      });
    }
  }
  if (framing.roof) {
    const p = PANEL_SPAN.value[spec.roof.sheathing];
    if (framing.roof.spacing > p.roof) {
      issues.push({ level: "error", code: "sheathing-span", ref: "roof", message: `${framing.roof.spacing}" rafter spacing is wider than a ${p.rating} roof sheet spans (${p.roof}").` });
    }
  }
  for (const o of spec.openings) {
    if (o.type === "window" && !isMidcoWindow(o.width, o.height)) {
      issues.push({
        level: "warning",
        code: "window-size",
        ref: o.id,
        message: `${openingName(spec.openings, o.id, true)} (${o.width}" × ${o.height}") isn't a MIDCO aluminum stock size; its rough opening assumes an exact-size unit (+1/2").`,
      });
    }
    if (isDoor(o.type) && o.sill !== 0) {
      issues.push({ level: "warning", code: "door-sill", ref: o.id, message: `${openingName(spec.openings, o.id, true)} is a door; its sill height is ignored (doors start at the floor).` });
    }
  }

  if (spec.kind === "coop" && spec.coop?.style === "portable") {
    if (spec.foundation.type === "legs") issues.push({ level: "error", code: "coop-style", ref: "foundation", message: "A portable coop sits on runners, not legs." });
    else {
      const pallet = palletCheck(spec, framing);
      if (pallet.message) issues.push({ level: "warning", code: "pallet-jack", ref: "foundation", message: pallet.message });
    }
  }
  if (spec.foundation.type === "legs" && spec.coop && spec.coop.legHeight > COOP_LEGS.value.maxHeight + 1e-6) {
    issues.push({ level: "error", code: "leg-height", ref: "foundation", message: `Legs ${spec.coop.legHeight}" tall are over the ${COOP_LEGS.value.maxHeight}" the leg detail covers.` });
  }

  if (spec.site.windMph === undefined && framing.walls.some((w) => w.openings.length > 0)) {
    issues.push({
      level: "warning",
      code: "wind-assumed",
      ref: "site",
      message: "No design wind speed given: king studs are counted for under 140 mph Exposure B / 130 mph Exposure C (IRC Table R602.7.5).",
    });
  }

  // Roof covering slope, plane by plane
  for (const p of framing.roof?.planes ?? []) {
    const where = framing.roof!.planes.length > 1 ? ` (the ${p.pitch}/12 slope)` : "";
    if (spec.roof.covering === "asphalt" && p.pitch < SHINGLE_MIN_SLOPE.value.min - 1e-9) {
      issues.push({ level: "error", code: "roof-slope", ref: "roof", message: `Asphalt shingles need a slope of at least ${SHINGLE_MIN_SLOPE.value.min}/12 (IRC R905.2.2)${where}.` });
    } else if (spec.roof.covering === "asphalt" && p.pitch < SHINGLE_MIN_SLOPE.value.doubleUnderlaymentBelow - 1e-9) {
      issues.push({ level: "warning", code: "roof-slope-underlayment", ref: "roof", message: `Below ${SHINGLE_MIN_SLOPE.value.doubleUnderlaymentBelow}/12, shingles go over two layers of underlayment (IRC R905.1.1)${where}; the materials list counts it.` });
    }
    if (spec.roof.covering === "metal" && p.pitch < METAL_MIN_SLOPE.value - 1e-9) {
      issues.push({ level: "error", code: "roof-slope", ref: "roof", message: `Lapped metal panels without lap sealant need a slope of at least ${METAL_MIN_SLOPE.value}/12 (IRC R905.10.2)${where}.` });
    }
  }

  issues.push(...unsourced(spec, framing));

  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  return { errors, warnings, ok: errors.length === 0 };
}

/** A rule's note as a sentence: capital first letter, one closing period */
function sentence(text: string): string {
  const t = text.trim().replace(/\.+$/, "");
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
}
