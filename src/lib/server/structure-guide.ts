import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the build guide and plans, worked out on the server
//
// The build steps, their wording, the nailing schedule, the cut list, the
// marked-out angled boards and the construction drawings are what a paid
// shed or coop design buys. They're worked out here, from a design the
// caller has already been checked for (a paid design, an installer's own
// project), and handed to the browser as data for that one design
// (lib/structures/guide-data.ts). The modules that work them out are
// server-only: none of it is in the page's JavaScript.
// ═══════════════════════════════════════════════════════════════════════════

import { boardCut, type BoardCut } from "@/lib/structures/board-cut";
import { buildSteps, cutHow, materialText, type BuildStep } from "@/lib/structures/build-steps";
import { CUT_GROUPS, cutList, cutText, floorFramingPlan, roofSection, sheetCodes, stepSheet, threeQuarter, wallElevation, WALL_SHEET_ORDER, type WallElevation } from "@/lib/structures/drawings";
import { frameStructure, type FramingResult } from "@/lib/structures/framing";
import type { ProgressStep } from "@/lib/structures/build-progress";
import type { GuideNotes, GuideStep, StructureGuideData, StructurePlansData } from "@/lib/structures/guide-data";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { TREATED_FASTENERS } from "@/lib/structures/rules/fastening";
import type { StructureSpec } from "@/lib/structures/spec";

const NOTES: GuideNotes = {
  treated: TREATED_FASTENERS.text,
  code: "Nailing from the 2021 IRC fastening schedule (Table R602.3(1)).",
};

/**
 * Plain JSON, with the drawings' outlines (most of the numbers) to a
 * thousandth of an inch. Every other number is kept exact: dimensions are
 * rounded to the 1/16" where they're printed, and a value on a 1/32" tie
 * must round the same way it does in the engine.
 */
const round = (v: unknown): unknown => (typeof v === "number" ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(round) : v);
function compact<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (k, v) => (k === "polys" ? round(v) : v)));
}

interface Worked {
  framing: FramingResult;
  steps: BuildStep[];
  codes: ReturnType<typeof sheetCodes>;
}

function work(spec: StructureSpec): Worked {
  const framing = frameStructure(spec);
  const lines = takeoff(spec, framing, buildSurfaces(spec, framing)).lines;
  return { framing, steps: buildSteps(spec, framing, lines), codes: sheetCodes(framing) };
}

function guideSteps({ steps, codes }: Worked): GuideStep[] {
  return steps.map((s) => ({
    id: s.id,
    phase: s.phase,
    title: s.title,
    instructions: s.instructions,
    checks: s.checks,
    adds: s.adds,
    parts: s.parts.map((p) => ({ mark: p.mark, label: p.label, qty: p.qty, length: p.length, stock: p.stock, ends: cutHow(p.cut), angle: p.cut.kind === "angle" ? cutText(p.cut) : null })),
    fastenings: s.fastenings,
    treated: s.treated,
    materials: s.materials.map(materialText),
    sheet: stepSheet(s.sheet, codes),
  }));
}

/** The 3D build guide's steps, cut list and marked boards for one design */
export function structureGuideData(spec: StructureSpec): StructureGuideData {
  const w = work(spec);
  const rows = cutList(w.framing.members);
  const byId = new Map(w.framing.members.map((m) => [m.id, m]));
  const cuts: Record<string, BoardCut> = {};
  for (const r of rows) {
    const m = byId.get(r.ids[0]);
    const c = m && boardCut(m);
    if (c) cuts[r.mark] = c;
  }
  return compact({
    v: 1,
    steps: guideSteps(w),
    rows: rows.map((r) => ({ mark: r.mark, label: r.label, stock: r.stock, length: r.length, qty: r.qty, ends: cutHow(r.cut), ids: r.ids })),
    cuts,
    notes: NOTES,
  });
}

/** What the building plans draw for one design, beyond its materials */
export function structurePlansData(spec: StructureSpec): StructurePlansData {
  const w = work(spec);
  const { framing, codes } = w;
  const walls = WALL_SHEET_ORDER.map((id) => wallElevation(spec, framing, id))
    .filter((e): e is WallElevation => e !== null)
    .map((e) => ({ ...e, code: codes.walls.get(e.wall)! }));
  const section = roofSection(framing);
  return compact({
    v: 1,
    spec,
    steps: guideSteps(w),
    rows: cutList(framing.members).map((r) => ({
      mark: r.mark,
      group: CUT_GROUPS.find((g) => g.id === r.group)?.label ?? r.group,
      label: r.label,
      stock: r.stock,
      length: r.length,
      qty: r.qty,
      cut: cutText(r.cut),
    })),
    floor: floorFramingPlan(framing),
    walls,
    roof: section && framing.roof && codes.roof ? { ...section, code: codes.roof } : null,
    whole: threeQuarter(framing.members),
    notes: NOTES,
    materials: takeoff(spec, framing, buildSurfaces(spec, framing)).lines,
  });
}

/** The guide's steps for a design, as a build's progress names them */
export function progressSteps(spec: StructureSpec): ProgressStep[] {
  return work(spec).steps.map((s) => ({ id: s.id, title: s.title, phase: s.phase }));
}
