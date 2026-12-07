// A wall's outside plane in world space, shared by the frame (site-built
// doors, the ramp) and the skin (render/surfaces.ts).

import type { Vec3 } from "@/lib/structures/geometry";
import type { StructureSpec, WallId } from "@/lib/structures/spec";

/** A wall's outside plane: s along the wall from its left end seen from outside, y up, n outward */
export function wallFrame(spec: StructureSpec, wall: WallId): { origin: Vec3; u: Vec3; v: Vec3 } {
  const W = spec.width / 2;
  const D = spec.depth / 2;
  switch (wall) {
    case "front":
      return { origin: [-W, 0, D], u: [1, 0, 0], v: [0, 1, 0] };
    case "back":
      return { origin: [W, 0, -D], u: [-1, 0, 0], v: [0, 1, 0] };
    case "left":
      return { origin: [-W, 0, -D], u: [0, 0, 1], v: [0, 1, 0] };
    case "right":
      return { origin: [W, 0, D], u: [0, 0, -1], v: [0, 1, 0] };
  }
}
