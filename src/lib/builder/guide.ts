// ═══════════════════════════════════════════════════════════════════════════
// CUSTOM BUILDER — what the 3D guide keeps and finds
//
// A custom design has no saved id by the time its plan opens (the
// designer passes the live scene; a bought plan opens by its link), so the
// guide's progress and photos are kept under a key made from the plan's
// own steps: the same design finds them again, and an edited one, whose
// steps differ, starts fresh.
// ═══════════════════════════════════════════════════════════════════════════

import type { CustomPlan, PlanStep } from "@/lib/builder/plan";

/** FNV-1a, 32-bit: short, stable, and enough to tell designs apart on one device */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** The build's key for photos ("custom:<hash>") */
export function planBuildKey(plan: Pick<CustomPlan, "name" | "steps">): string {
  const shape = plan.steps.map((s) => `${s.id}=${s.pieceIds.join(",")}`).join(";");
  return `custom:${hash(`${plan.name}|${shape}`)}`;
}

/** Where the guide's progress is kept */
export const planProgressKey = (plan: Pick<CustomPlan, "name" | "steps">) => `sn-builder-guide:${planBuildKey(plan)}`;

/** The pieces a step adds with a part's letter: a tap on the part shows them */
export function piecesOfPart(step: Pick<PlanStep, "pieceIds">, letter: string, letterOf: Record<string, string>): string[] {
  return step.pieceIds.filter((id) => letterOf[id] === letter);
}
