// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — members grouped for instanced drawing
//
// A 12×16 shed is ~400 members but only a few dozen distinct shapes: every
// common stud, every common rafter is the same solid in a different place.
// The 3D view draws one InstancedMesh per shape, so the frame costs a few
// dozen draw calls, not one (plus one outline) per member.
//
// Two members share a shape when their stock, size and profile are equal;
// where they sit and how they're turned is per instance.
//
// Client-safe: no three.js.
// ═══════════════════════════════════════════════════════════════════════════

import { getStructureStock } from "@/lib/structures/catalog";
import type { Member } from "@/lib/structures/members";
import type { Vec3 } from "@/lib/structures/geometry";

/** Which material a member is drawn in */
export type MemberLook = "lumber" | "treated" | "plywood";

export interface MemberInstance {
  id: string;
  position: Vec3;
  /** XYZ Euler, degrees (builder convention) */
  rotation: Vec3;
}

export interface MemberGroup {
  /** Shape key: equal keys draw from the same geometry */
  key: string;
  look: MemberLook;
  /** One member of the group, for its shape (length, width, thickness, profile) */
  shape: Pick<Member, "length" | "width" | "thickness" | "profile" | "profilePlane">;
  instances: MemberInstance[];
}

const r = (v: number) => Math.round(v * 1000) / 1000;

export function lookOf(stock: string): MemberLook {
  const def = getStructureStock(stock);
  if (def?.kind === "sheet") return "plywood";
  return def?.treated ? "treated" : "lumber";
}

export function shapeKey(m: Member): string {
  const profile = m.profile ? m.profile.map((part) => part.map(([x, z]) => `${r(x)},${r(z)}`).join(" ")).join("|") : "";
  return [m.stock, r(m.length), r(m.width), r(m.thickness), m.profilePlane ?? "xz", profile].join("/");
}

/** Members by shape, in first-seen order */
export function groupMembers(members: Member[]): MemberGroup[] {
  const groups = new Map<string, MemberGroup>();
  for (const m of members) {
    const key = shapeKey(m);
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        look: lookOf(m.stock),
        shape: { length: m.length, width: m.width, thickness: m.thickness, profile: m.profile, profilePlane: m.profilePlane },
        instances: [],
      };
      groups.set(key, g);
    }
    g.instances.push({ id: m.id, position: m.position, rotation: m.rotation });
  }
  return [...groups.values()];
}
