// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — spec → frame
//
// frameStructure(spec) runs the floor, walls and roof in order (each sits on
// the one before) and returns every member with the per-assembly details the
// drawings and validation need. Pure and fast: it runs in the browser for
// the live 3D view and on the server behind the access check.
//
// Sheds on skids with a gable, saltbox, lean-to or gambrel roof, a loft
// (gable and saltbox), a ramp and site-built doors. Trusses and other
// foundations frame floor and walls only; validate.ts says why.
// ═══════════════════════════════════════════════════════════════════════════

import { membersBounds, type Member, type MemberRole } from "@/lib/structures/members";
import type { Vec3 } from "@/lib/structures/geometry";
import type { StructureSpec } from "@/lib/structures/spec";
import { frameFloor } from "@/lib/structures/framing/floor";
import { frameGableRoof } from "@/lib/structures/framing/roof-gable";
import { frameGambrelRoof } from "@/lib/structures/framing/roof-gambrel";
import { frameLeanToRoof } from "@/lib/structures/framing/roof-lean";
import { frameWalls } from "@/lib/structures/framing/walls";
import { frameSiteDoors, type SiteDoor } from "@/lib/structures/framing/doors";
import type { LoftInfo } from "@/lib/structures/framing/loft";
import { frameRamp, type RampInfo } from "@/lib/structures/framing/ramp";
import { coopOpenings, frameCoop, raiseOnLegs, type CoopInfo } from "@/lib/structures/framing/coop";
import { frameRun, runConflictIssues, runConflicts, type RunInfo } from "@/lib/structures/framing/run";
import type { FloorInfo, FramingIssue, RoofInfo, WallFrame } from "@/lib/structures/framing/types";

export type * from "@/lib/structures/framing/types";
export type { LoftInfo, LoftDeck } from "@/lib/structures/framing/loft";
export type { RampInfo } from "@/lib/structures/framing/ramp";
export type { SiteDoor, DoorLeaf } from "@/lib/structures/framing/doors";
export type { CoopInfo } from "@/lib/structures/framing/coop";
export type { RunConflict, RunInfo, RunPanel } from "@/lib/structures/framing/run";

export interface FramingResult {
  members: Member[];
  floor: FloorInfo;
  walls: WallFrame[];
  roof: RoofInfo | null;
  loft: LoftInfo | null;
  ramp: RampInfo | null;
  /** Site-built doors and their leaves */
  doors: SiteDoor[];
  /** Coops: what the fittings came to and the flock needs */
  coop: CoopInfo | null;
  /** Coops: the run beside it */
  run: RunInfo | null;
  issues: FramingIssue[];
  stats: {
    memberCount: number;
    byRole: Partial<Record<MemberRole, number>>;
    /** Footprint, square feet */
    area: number;
  };
}

function frameRoof(spec: StructureSpec, plateTop: number): { members: Member[]; issues: FramingIssue[]; info: RoofInfo; loft?: LoftInfo | null } | null {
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

export function frameStructure(input: StructureSpec): FramingResult {
  // A coop's walls also frame the openings its fittings need (the nest bank)
  const extra = coopOpenings(input);
  const spec = extra.length ? { ...input, openings: [...input.openings, ...extra] } : input;
  const legHeight = spec.foundation.type === "legs" && spec.kind === "coop" && spec.coop ? spec.coop.legHeight : null;
  let floor = frameFloor(legHeight !== null ? { ...spec, foundation: { ...spec.foundation, skid: "4x4" } } : spec);
  let legs: Member[] = [];
  const legIssues: FramingIssue[] = [];
  if (legHeight !== null) {
    const raised = raiseOnLegs(floor, legHeight);
    floor = { ...floor, members: raised.members, info: raised.info };
    legs = raised.legs;
    legIssues.push(...raised.issues);
  }
  const walls = frameWalls(spec, floor.info.floorTop);
  const plateTop = floor.info.floorTop + spec.wallHeight;
  const roof = frameRoof(spec, plateTop);
  const doors = frameSiteDoors(spec, floor.info.floorTop);
  // Grade: the bottom of the floor frame (top of the skids' gravel), or of the legs
  const grade = Math.min(0, ...[...floor.members, ...legs].map((m) => m.position[1] - m.thickness / 2));
  const ramp = frameRamp(spec, floor.info.floorTop, grade);
  const coop = frameCoop(spec, floor.info.floorTop, grade, walls.walls, legs);
  const coopBottom = Math.min(...floor.members.map((m) => m.position[1] - m.thickness / 2));
  const run = frameRun(spec, { grade, coopBottom, plateTop });
  // A tractor's runners bolt to every leg and run post standing against them
  if (run.info?.tractor) {
    const box = (m: Member) => membersBounds([m])!;
    const runners = run.members.filter((m) => m.role === "tractor-runner").map(box);
    const touches = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }) => [0, 1, 2].every((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k]) <= 0.25);
    const against = [...legs, ...run.members.filter((m) => m.role === "run-post")].filter((m) => runners.some((r) => touches(box(m), r)));
    run.info.tractor.bolted = against.length;
  }

  // Doors, lids, windows and the pop door the run would clash with: errors, put right by the designer's edits
  const conflicts = runConflicts(spec, { grade, floorTop: floor.info.floorTop, run: run.info, walls: walls.walls });
  if (run.info) run.info.conflicts = conflicts;
  run.issues.push(...(run.info ? runConflictIssues(conflicts, run.info.side) : []));

  const members = [...legs, ...floor.members, ...walls.members, ...(roof?.members ?? []), ...doors.members, ...ramp.members, ...(coop?.members ?? []), ...run.members];
  const byRole: Partial<Record<MemberRole, number>> = {};
  for (const m of members) byRole[m.role] = (byRole[m.role] ?? 0) + 1;

  return {
    members,
    floor: floor.info,
    walls: walls.walls,
    roof: roof?.info ?? null,
    loft: roof?.loft ?? null,
    ramp: ramp.info,
    doors: doors.doors,
    coop: coop?.info ?? null,
    run: run.info,
    issues: [...floor.issues, ...legIssues, ...walls.issues, ...(roof?.issues ?? []), ...ramp.issues, ...(coop?.issues ?? []), ...run.issues],
    stats: { memberCount: members.length, byRole, area: (spec.width * spec.depth) / 144 },
  };
}
