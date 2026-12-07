// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — ramp up to a door
//
// The owner's detail (RAMP): a treated 2×4 ledger on edge across the floor's
// rim under the door, outside the siding; treated wedges butted to it every
// RAMP.wedgeSpacing, each a right triangle falling RAMP.risePer12 per foot
// to grade (two rip from one board along its diagonal); a 23/32" plywood
// top on the wedges and the ledger's edge. The top's line is set so its
// upper face meets the top of the subfloor at the wall: the ramp's finished
// surface matches the floor inside the door.
//
// Wedges are ripped from the shallowest treated 2× that holds the ramp's
// height at the ledger. The ramp is centered on the first door on its wall,
// `width` wide, wedges at both edges and evenly between. Its fastening is
// RAMP_FASTENING, a placeholder rule (validate.ts reports it).
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, lumberStock, type Nominal } from "@/lib/structures/catalog";
import { cross, dot, pitchAngle, RAD_TO_DEG, type Vec2, type Vec3 } from "@/lib/structures/geometry";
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
const TOP_THICKNESS = 23 / 32;
/** Plywood sheet */
const SHEET = { width: 48, length: 96 };
const WEDGE_SIZES: Nominal[] = ["2x4", "2x6", "2x8", "2x10"];
const pad = (n: number) => String(n).padStart(2, "0");

export interface RampInfo {
  wall: WallId;
  /** Along the wall, from its left end seen from outside */
  s0: number;
  s1: number;
  /** Rise from grade to the top of the subfloor */
  rise: number;
  /** Out from the wall's framing face to the wedges' toes */
  run: number;
  /** Wedge centers, along the wall */
  wedges: number[];
  /** Treated stock the wedges are ripped from, and each wedge's height and length */
  wedgeStock: string;
  wedgeHeight: number;
  wedgeLength: number;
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

  const rise = floorTop - grade;
  // Underside of the top at the wall face: the floor less the top's plumb thickness
  const yWall = rise - TOP_THICKNESS / cos;
  const n0 = STANDOFF;
  const n1 = n0 + PLY; // wedges butt the ledger
  const wedgeHeight = yWall - PLY * tan;
  const wedgeLength = wedgeHeight / tan;
  const nToe = n1 + wedgeLength;
  const wedgeNominal = WEDGE_SIZES.find((n) => NOMINAL_DEPTH[n] >= wedgeHeight - EPS);
  if (!wedgeNominal) {
    issues.push({ level: "error", code: "ramp-height", ref: "ramp", message: `The floor is ${rise.toFixed(1)}" up: too high for wedges ripped from a 2×10.` });
    return { members, issues, info: null };
  }
  const wedgeStock = lumberStock(wedgeNominal, true);
  const s0 = door.offset - ramp.width / 2;
  const s1 = door.offset + ramp.width / 2;

  const f = wallFrame(spec, ramp.wall);
  const N = cross(f.u, f.v); // outward
  const Y: Vec3 = [0, 1, 0];
  const at = (s: number, y: number, n: number): Vec3 => [f.origin[0] + f.u[0] * s + N[0] * n, grade + y, f.origin[2] + f.u[2] * s + N[2] * n];
  // Planes spanned by (N, Y) extrude along N × Y: which way that runs along the wall
  const side = dot(cross(N, Y), f.u) > 0 ? 1 : -1;
  const across = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a]);

  // ── Ledger: on edge across the rim, its top level with the wedges' (the top bears on its outer edge) ──
  const ledgerD = NOMINAL_DEPTH[rule.ledger];
  members.push(
    planarMember(
      { id: "ramp/ledger", stock: lumberStock(rule.ledger, true), role: "ramp-ledger", assembly: "ramp", label: "Ramp ledger" },
      { origin: at(s0, 0, 0), u: f.u, v: Y },
      [
        [
          [0, Math.max(0, wedgeHeight - ledgerD)],
          [s1 - s0, Math.max(0, wedgeHeight - ledgerD)],
          [s1 - s0, wedgeHeight],
          [0, wedgeHeight],
        ],
      ],
      dot(cross(f.u, Y), N) > 0 ? [n0, n1] : [-n1, -n0],
    ),
  );

  // ── Wedges ────────────────────────────────────────────────────────────
  const gaps = Math.max(1, Math.ceil((s1 - s0 - PLY) / rule.wedgeSpacing - EPS));
  const wedges = Array.from({ length: gaps + 1 }, (_, i) => s0 + PLY / 2 + ((s1 - s0 - PLY) * i) / gaps);
  const wedge: Vec2[] = [
    [n1, 0],
    [nToe, 0],
    [n1, wedgeHeight],
  ];
  wedges.forEach((c, i) => {
    members.push(
      planarMember(
        {
          id: `ramp/wedge/${pad(i + 1)}`,
          stock: wedgeStock,
          role: "ramp-wedge",
          assembly: "ramp",
          label: "Ramp wedge",
          cut: { kind: "angle", ends: 1, degrees: theta * RAD_TO_DEG, longPoint: wedgeLength, shortPoint: 0 },
        },
        { origin: at(0, 0, 0), u: N, v: Y },
        [wedge],
        across(c - PLY / 2, c + PLY / 2),
      ),
    );
  });

  // ── Top: plywood down the slope from the wall, in whole-sheet pieces ──
  const down: Vec3 = [N[0] * cos, -sin, N[2] * cos];
  const slope = (nToe - n0) / cos;
  const up = dot(cross(f.u, down), Y) > 0 ? 1 : -1;
  let k = 0;
  for (let a = 0; a < s1 - s0 - EPS; a += SHEET.width) {
    for (let b = 0; b < slope - EPS; b += SHEET.length) {
      k += 1;
      members.push(
        planarMember(
          { id: `ramp/top/${pad(k)}`, stock: rule.top, role: "ramp-top", assembly: "ramp", label: "Ramp top" },
          { origin: at(s0, yWall, n0), u: f.u, v: down },
          [
            [
              [a, b],
              [Math.min(a + SHEET.width, s1 - s0), b],
              [Math.min(a + SHEET.width, s1 - s0), Math.min(b + SHEET.length, slope)],
              [a, Math.min(b + SHEET.length, slope)],
            ],
          ],
          up > 0 ? [0, TOP_THICKNESS] : [-TOP_THICKNESS, 0],
        ),
      );
    }
  }

  return { members, issues, info: { wall: ramp.wall, s0, s1, rise, run: nToe, wedges, wedgeStock, wedgeHeight, wedgeLength } };
}
