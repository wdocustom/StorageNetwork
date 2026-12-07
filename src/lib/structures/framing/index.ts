// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — spec → frame
//
// frameStructure(spec) runs the floor, walls and roof in order (each sits on
// the one before) and returns every member with the per-assembly details the
// drawings and validation need. Pure and fast: it runs in the browser for
// the live 3D view and on the server behind the access check.
//
// Sheds on skids with a gable, saltbox, lean-to or gambrel roof. Trusses
// and other foundations frame floor and walls only; validate.ts says why.
// ═══════════════════════════════════════════════════════════════════════════

import type { Member, MemberRole } from "@/lib/structures/members";
import type { StructureSpec } from "@/lib/structures/spec";
import { frameFloor } from "@/lib/structures/framing/floor";
import { frameGableRoof } from "@/lib/structures/framing/roof-gable";
import { frameGambrelRoof } from "@/lib/structures/framing/roof-gambrel";
import { frameLeanToRoof } from "@/lib/structures/framing/roof-lean";
import { frameWalls } from "@/lib/structures/framing/walls";
import type { FloorInfo, FramingIssue, RoofInfo, WallFrame } from "@/lib/structures/framing/types";

export type * from "@/lib/structures/framing/types";

export interface FramingResult {
  members: Member[];
  floor: FloorInfo;
  walls: WallFrame[];
  roof: RoofInfo | null;
  issues: FramingIssue[];
  stats: {
    memberCount: number;
    byRole: Partial<Record<MemberRole, number>>;
    /** Footprint, square feet */
    area: number;
  };
}

function frameRoof(spec: StructureSpec, plateTop: number) {
  if (spec.roof.framing !== "rafters") return null;
  switch (spec.roof.style) {
    case "gable":
    case "saltbox":
      return frameGableRoof(spec, plateTop);
    case "lean-to":
      return frameLeanToRoof(spec, plateTop);
    case "gambrel":
      return frameGambrelRoof(spec, plateTop);
  }
}

export function frameStructure(spec: StructureSpec): FramingResult {
  const floor = frameFloor(spec);
  const walls = frameWalls(spec, floor.info.floorTop);
  const plateTop = floor.info.floorTop + spec.wallHeight;
  const roof = frameRoof(spec, plateTop);

  const members = [...floor.members, ...walls.members, ...(roof?.members ?? [])];
  const byRole: Partial<Record<MemberRole, number>> = {};
  for (const m of members) byRole[m.role] = (byRole[m.role] ?? 0) + 1;

  return {
    members,
    floor: floor.info,
    walls: walls.walls,
    roof: roof?.info ?? null,
    issues: [...floor.issues, ...walls.issues, ...(roof?.issues ?? [])],
    stats: { memberCount: members.length, byRole, area: (spec.width * spec.depth) / 144 },
  };
}
