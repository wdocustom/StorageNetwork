// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what the walls need to know about the roof before it's framed
//
//   wallHeights   top of subfloor to top of plates, per wall. A lean-to's
//                 right (high) wall is taller by the rise of its rafters
//                 from the low wall's outside corner to the high wall's
//                 inside face, so one straight rafter line sits on both
//                 plates (roof-lean.ts). Every other wall is spec.wallHeight.
//   ridgeCenter   x of the ridge for roofs with a ridge post in the end walls
//                 (gable, saltbox); null otherwise.
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH } from "@/lib/structures/catalog";
import { pitchAngle } from "@/lib/structures/geometry";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import { pitchedLayout } from "@/lib/structures/framing/roof-gable";

export function wallHeights(spec: StructureSpec): Record<WallId, number> {
  const h = spec.wallHeight;
  const out: Record<WallId, number> = { front: h, back: h, left: h, right: h };
  if (spec.roof.style === "lean-to") {
    const t = NOMINAL_DEPTH[spec.walls.stud];
    out.right = h + (spec.width - t) * Math.tan(pitchAngle(spec.roof.pitch));
  }
  return out;
}

export function ridgeCenter(spec: StructureSpec): number | null {
  if (spec.roof.framing !== "rafters") return null;
  if (spec.roof.style === "gable") return 0;
  if (spec.roof.style === "saltbox") return pitchedLayout(spec).ridgeX;
  return null;
}
