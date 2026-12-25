// ═══════════════════════════════════════════════════════════════════════════
// The plywood-top step for a peaked rack (TotePlanUnit.stack). The upper
// levels stand on the frame itself, so the plywood goes on in pieces: one for
// each ledge they leave open, and one for the very top. Used by the 27-gal
// and mini plan generators.
// ═══════════════════════════════════════════════════════════════════════════

import type { PlanAssemblyStep } from "@/app/actions/generate-plan";
import { unitTopPieces, unitUprightXs, type TotePlanUnit } from "@/lib/tote-plans";
import { toFraction } from "@/lib/utils";

export function ledgeTopStep(
  unit: TotePlanUnit,
  /** Pieces a surface this wide is cut into */
  piecesFor: (widthIn: number) => number,
  depth: string,
  lumber: "2×4" | "2×3",
): Omit<PlanAssemblyStep, "stepNumber"> {
  const pieces = unitTopPieces(unit, piecesFor);
  const last = Math.max(...pieces.map((p) => p.level));
  const uprights = unitUprightXs(unit);
  // An upright, front and back; a piece narrower than a bay still gets both its ends screwed
  const screws = pieces.reduce((s, p) => s + Math.max(2, uprights.filter((x) => x > p.x && x < p.x + p.w).length) * 2, 0);
  const levels = [...new Set(pieces.map((p) => p.level))].sort((a, b) => a - b);
  const list = levels
    .map((level) => {
      const widths = pieces.filter((p) => p.level === level).map((p) => `${toFraction(p.w)}"`);
      const where = level === last ? "the very top" : `beside the ${unit.stack![level].cols}-wide level`;
      return `${where}: ${widths.join(" and ")}`;
    })
    .join("; ");
  return {
    id: "attach-unit-top",
    title: "Attach the Plywood Tops",
    instruction:
      `The upper levels stand on the frame, so the plywood goes around them. Cut ${pieces.length} pieces of 3/4" plywood, each ${depth} deep, to these widths, left to right: ${list}. ` +
      "Set each one flush with the front and the outside end, butted against the level above it. " +
      'Drive #9 × 1-5/8" screws down through the plywood into the top plates at every upright location, front and back.',
    materials: [
      { name: '3/4" Plywood', qty: String(pieces.length), detail: `cut to ${depth} deep` },
      { name: '#9 × 1-5/8" Screws', qty: String(screws), detail: "every upright, front and back" },
    ],
    tools: [
      { name: "Circular Saw", detail: "or Table Saw" },
      { name: "Tape Measure" },
      { name: "Step Ladder" },
      { name: "Drill/Driver" },
      { name: "T-25 Star Bit" },
    ],
    screwType: { label: '#9 × 1-5/8" Star Drive', length: 1.625, description: `Through the plywood top into the ${lumber} top plate.` },
    proTip: "Measure each ledge after the upper levels are screwed down, then cut its piece to fit.",
  };
}
