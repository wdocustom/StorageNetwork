// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — where the Inside view stands
//
// The building is centered on the origin, front toward +Z. The camera
// stands just inside the front wall, on the center line, at eye height,
// and looks across to the back wall a little below its own height: the
// back wall, both side walls and the roof framing all in view.
//
//   eye height   62" over the floor, or 62% of the lowest wall for a short
//                coop (a person stooping into a 5 ft coop, not standing
//                in the roof framing)
//   standing     18" in from the inside of the front wall, or 15% of the
//                depth in a small building, at least 4" in
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { StructureSpec } from "@/lib/structures/spec";

export const EYE_HEIGHT = 62;
const STEP_IN = 18;
/** Outside of framing to the inside face of a 2×4 or 2×6 wall */
const WALL_DEPTH = { "2x4": 3.5, "2x6": 5.5 } as const;

export interface InsideCamera {
  /** Inches, world space */
  eye: [number, number, number];
  look: [number, number, number];
}

export function insideCamera(spec: StructureSpec, floorTop: number): InsideCamera {
  const t = WALL_DEPTH[spec.walls.stud];
  const lowWall = spec.wallHeight;
  const eyeY = floorTop + Math.min(EYE_HEIGHT, 0.62 * lowWall);
  const insideDepth = spec.depth - 2 * t;
  const stepIn = Math.max(4, Math.min(STEP_IN, 0.15 * insideDepth));
  const eyeZ = spec.depth / 2 - t - stepIn;
  return {
    eye: [0, eyeY, eyeZ],
    look: [0, floorTop + 0.45 * lowWall, -spec.depth / 2 + t],
  };
}
