// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — ramp up to a door
//
// Treated 2×6 stringers run straight out from the wall, from the floor's
// rim down to grade (the bottom of the floor frame), at RAMP.risePer12. Treated
// 2×6 deck boards lie across them, RAMP.deckGap apart, so the deck's top
// meets the top of the subfloor at the wall. The ramp is centered on the
// first door on its wall, `width` wide; stringers at both edges and evenly
// between, no further apart than RAMP.maxStringerSpacing.
//
// The stringers start 3/4" out from the wall's framing face, outside the
// siding. Every number is RAMP, a placeholder rule: validate.ts reports it.
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, lumberStock } from "@/lib/structures/catalog";
import { cross, dot, pitchAngle, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { planarMember, type Member } from "@/lib/structures/members";
import { RAMP } from "@/lib/structures/rules/framing";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import { isDoor } from "@/lib/structures/framing/openings";
import type { FramingIssue } from "@/lib/structures/framing/types";
import { wallFrame } from "@/lib/structures/framing/wall-frame";

const PLY = 1.5;
const EPS = 1e-6;
/** Out from the wall's framing face, past the siding */
const STANDOFF = 0.75;
const pad = (n: number) => String(n).padStart(2, "0");

export interface RampInfo {
  wall: WallId;
  /** Along the wall, from its left end seen from outside */
  s0: number;
  s1: number;
  /** Rise from grade to the top of the subfloor, and the run out from the wall */
  rise: number;
  run: number;
  /** Stringer centers, along the wall */
  stringers: number[];
  deckBoards: number;
}

export function frameRamp(spec: StructureSpec, floorTop: number, grade: number): { members: Member[]; issues: FramingIssue[]; info: RampInfo | null } {
  const members: Member[] = [];
  const issues: FramingIssue[] = [];
  const ramp = spec.ramp;
  if (!ramp) return { members, issues, info: null };
  const door = spec.openings.find((o) => o.wall === ramp.wall && isDoor(o.type));
  if (!door) {
    issues.push({ level: "error", code: "ramp-door", ref: "ramp", message: `The ramp is on the ${ramp.wall} wall, which has no door.` });
    return { members, issues, info: null };
  }
  const rule = RAMP.value;
  const theta = pitchAngle(rule.risePer12);
  const tan = Math.tan(theta);
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const d = NOMINAL_DEPTH[rule.stringer];
  const deckW = NOMINAL_DEPTH[rule.deck];
  const stringerStock = lumberStock(rule.stringer, true);
  const deckStock = lumberStock(rule.deck, true);

  const rise = floorTop - grade;
  // Stringer top at the wall: the deck board's thickness (plumb) below the floor
  const top = rise - PLY / cos;
  const run = top / tan;
  const s0 = door.offset - ramp.width / 2;
  const s1 = door.offset + ramp.width / 2;

  const f = wallFrame(spec, ramp.wall);
  const N = cross(f.u, f.v); // outward
  const Y: Vec3 = [0, 1, 0];
  const at = (s: number, y: number, n: number): Vec3 => [f.origin[0] + f.u[0] * s + N[0] * n, grade + y, f.origin[2] + f.u[2] * s + N[2] * n];

  // ── Stringers: in the vertical plane out from the wall ────────────────
  const gaps = Math.max(1, Math.ceil((s1 - s0 - PLY) / rule.maxStringerSpacing - EPS));
  const stringers = Array.from({ length: gaps + 1 }, (_, i) => s0 + PLY / 2 + ((s1 - s0 - PLY) * i) / gaps);
  // Outline in (n, y): top line down to grade, bottom line parallel, cut level on the ground and plumb at the wall
  const n0 = STANDOFF;
  const bottomAtWall = top - d / cos;
  const outline: Vec2[] =
    bottomAtWall > EPS
      ? [
          [n0, top],
          [n0 + run, 0],
          [n0 + bottomAtWall / tan, 0],
          [n0, bottomAtWall],
        ]
      : [
          [n0, top],
          [n0 + run, 0],
          [n0, 0],
        ];
  // The plane (u = N, v = Y) extrudes along N × Y; find which way that runs along the wall
  const side = dot(cross(N, Y), f.u) > 0 ? 1 : -1;
  stringers.forEach((c, i) => {
    const a = c - PLY / 2;
    const b = c + PLY / 2;
    members.push(
      planarMember(
        {
          id: `ramp/stringer/${pad(i + 1)}`,
          stock: stringerStock,
          role: "ramp-stringer",
          assembly: "ramp",
          label: "Ramp stringer",
          cut: { kind: "angle", ends: 2, degrees: theta * (180 / Math.PI), longPoint: Math.hypot(run, top), shortPoint: Math.hypot(run, top) - d / sin },
        },
        { origin: at(0, 0, 0), u: N, v: Y },
        [outline],
        side > 0 ? [a, b] : [-b, -a],
        [cos, -sin],
      ),
    );
  });

  // ── Deck boards across the stringers, down the slope from the wall ────
  const slope = Math.hypot(run, top);
  const down: Vec3 = [N[0] * cos, -sin, N[2] * cos];
  // Board k covers [k(w + gap), k(w + gap) + w] down the slope from the stringers' top at the wall
  const count = Math.floor((slope + rule.deckGap) / (deckW + rule.deckGap) + EPS);
  const up = dot(cross(f.u, down), Y) > 0 ? 1 : -1;
  for (let k = 0; k < count; k++) {
    const p0 = k * (deckW + rule.deckGap);
    members.push(
      planarMember(
        { id: `ramp/deck/${pad(k + 1)}`, stock: deckStock, role: "ramp-deck", assembly: "ramp", label: "Ramp deck board" },
        { origin: at(0, top, n0), u: f.u, v: down },
        [
          [
            [s0, p0],
            [s1, p0],
            [s1, p0 + deckW],
            [s0, p0 + deckW],
          ],
        ],
        up > 0 ? [0, PLY] : [-PLY, 0],
      ),
    );
  }

  return { members, issues, info: { wall: ramp.wall, s0, s1, rise, run: run + n0, stringers, deckBoards: count } };
}
