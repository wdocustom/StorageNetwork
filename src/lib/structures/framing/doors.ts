// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — site-built barn doors
//
// Built in the shed from the wall's siding on a flat 2×4 Z-brace frame,
// hung on strap hinges in the rough opening (walls.ts frames the opening
// like any door: kings, jacks, header). Each leaf is the opening less
// SITE_DOOR.gap all round and between leaves; two leaves when the opening
// is wider than SITE_DOOR.singleLeafMax, hinged at the outside edges.
//
// Per leaf, seen from inside: a rail across the top and bottom, a stile up
// each edge between them, and a diagonal from the hinge side's bottom
// corner to the latch side's top corner, so it's in compression under the
// door's weight. The frame sits behind the skin, inside the wall's depth;
// the skin (render/surfaces.ts) is flush with the wall's siding.
//
// Every number is SITE_DOOR, a placeholder rule: validate.ts reports it.
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH } from "@/lib/structures/catalog";
import { RAD_TO_DEG, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { planarMember, type Member } from "@/lib/structures/members";
import { SITE_DOOR } from "@/lib/structures/rules/framing";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import { roughOpening } from "@/lib/structures/framing/openings";
import { wallFrame } from "@/lib/structures/framing/wall-frame";

const PLY = 1.5;

export interface DoorLeaf {
  /** Along the wall, from its left end seen from outside */
  s0: number;
  s1: number;
  /** Above the top of the subfloor */
  y0: number;
  y1: number;
  hinge: "left" | "right";
}

export interface SiteDoor {
  id: string;
  wall: WallId;
  leaves: DoorLeaf[];
}

/** The leaves for a site-built door's rough opening */
export function doorLeaves(ro: { s0: number; s1: number; bottom: number; top: number }): DoorLeaf[] {
  const { gap, singleLeafMax } = SITE_DOOR.value;
  const n = ro.s1 - ro.s0 > singleLeafMax ? 2 : 1;
  const w = (ro.s1 - ro.s0 - 2 * gap - (n - 1) * gap) / n;
  return Array.from({ length: n }, (_, i) => {
    const s0 = ro.s0 + gap + i * (w + gap);
    return { s0, s1: s0 + w, y0: ro.bottom + gap, y1: ro.top - gap, hinge: n === 2 && i === 1 ? "right" : "left" };
  });
}

/**
 * The diagonal: horizontal ends on the rails, edges `width` apart square to
 * them, from (x0, y0) on the bottom rail to (x1, y1) on the top rail (the
 * hinge side on the left). Returns its outline, or null when it won't fit.
 */
function brace(x0: number, x1: number, y0: number, y1: number, width: number): Vec2[] | null {
  const H = y1 - y0;
  let w = width;
  for (let k = 0; k < 30; k++) {
    const run = x1 - x0 - w;
    if (run <= 0) return null;
    w = (width * Math.hypot(run, H)) / H;
  }
  if (x1 - x0 - w <= 0) return null;
  return [
    [x0, y0],
    [x0 + w, y0],
    [x1, y1],
    [x1 - w, y1],
  ];
}

export function frameSiteDoors(spec: StructureSpec, floorTop: number): { members: Member[]; doors: SiteDoor[] } {
  const members: Member[] = [];
  const doors: SiteDoor[] = [];
  const nominal = SITE_DOOR.value.frame;
  const fw = NOMINAL_DEPTH[nominal];
  for (const o of spec.openings) {
    if (o.type !== "door-barn-sitebuilt") continue;
    const ro = roughOpening(o);
    if (!ro) continue;
    const leaves = doorLeaves(ro);
    doors.push({ id: o.id, wall: o.wall, leaves });
    const f = wallFrame(spec, o.wall);
    const plane = { origin: [f.origin[0], f.origin[1] + floorTop, f.origin[2]] as Vec3, u: f.u, v: f.v };
    // Behind the skin: the frame's outside face on the wall's framing face
    const normal: [number, number] = [-PLY, 0];
    const assembly = `door:${o.id}` as const;
    leaves.forEach((l, i) => {
      const id = `${assembly}/leaf-${i + 1}`;
      const box = (a: number, b: number, c: number, e: number): Vec2[][] => [
        [
          [a, c],
          [b, c],
          [b, e],
          [a, e],
        ],
      ];
      const width = l.s1 - l.s0;
      const height = l.y1 - l.y0;
      members.push(
        planarMember({ id: `${id}/rail-bottom`, stock: nominal, role: "door-rail", assembly, label: "Door rail" }, plane, box(l.s0, l.s1, l.y0, l.y0 + fw), normal),
        planarMember({ id: `${id}/rail-top`, stock: nominal, role: "door-rail", assembly, label: "Door rail" }, plane, box(l.s0, l.s1, l.y1 - fw, l.y1), normal),
        planarMember({ id: `${id}/stile-hinge`, stock: nominal, role: "door-stile", assembly, label: "Door stile" }, plane, l.hinge === "left" ? box(l.s0, l.s0 + fw, l.y0 + fw, l.y1 - fw) : box(l.s1 - fw, l.s1, l.y0 + fw, l.y1 - fw), normal, [0, 1]),
        planarMember({ id: `${id}/stile-latch`, stock: nominal, role: "door-stile", assembly, label: "Door stile" }, plane, l.hinge === "left" ? box(l.s1 - fw, l.s1, l.y0 + fw, l.y1 - fw) : box(l.s0, l.s0 + fw, l.y0 + fw, l.y1 - fw), normal, [0, 1]),
      );
      const outline = brace(l.s0 + fw, l.s1 - fw, l.y0 + fw, l.y1 - fw, fw);
      if (outline && width > 0 && height > 0) {
        const pts = l.hinge === "left" ? outline : outline.map(([x, y]): Vec2 => [l.s0 + l.s1 - x, y]);
        const along: Vec2 = [pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]];
        const degrees = Math.atan2(Math.abs(along[1]), Math.abs(along[0])) * RAD_TO_DEG;
        members.push(
          planarMember(
            { id: `${id}/brace`, stock: nominal, role: "door-brace", assembly, label: "Door brace", cut: { kind: "angle", ends: 2, degrees, longPoint: Math.hypot(...along), shortPoint: Math.hypot(...along) } },
            plane,
            [pts],
            normal,
            along,
          ),
        );
      }
    });
  }
  return { members, doors };
}
