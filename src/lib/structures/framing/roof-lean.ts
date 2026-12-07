// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — lean-to (single-slope) roof framing
//
// Rafters run across the width (X), down from the right (high) wall to the
// left (low) wall, on the same layout marks as a gable roof's rafter pairs.
// They bear on both walls, so there's no ridge and no thrust to tie: no
// ridge board, rafter ties or collar ties.
//
// One straight rafter line: its bottom line passes through the low wall's
// outside top corner and the high wall's inside top corner, which is how
// tall the high wall is framed (roof-shape.ts). At each wall a birdsmouth
// seat, as long as the wall is thick unless that would notch more than D/4
// (RAFTER_NOTCH): at the low wall it runs in from the outside face, as on
// a gable; at the high wall it runs out from the inside face. A tail runs
// past each wall to a plumb cut, the eave overhang at both ends.
//
// End walls (front and back) are framed like gable ends: their plates at
// the low wall's height, studs on layout above them cut to the rafters'
// underside. Rake overhang: a fly rafter at each end on ladder blocks.
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, type Nominal } from "@/lib/structures/catalog";
import { RAD_TO_DEG, pitchAngle, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { planarMember, type Member } from "@/lib/structures/members";
import { HEEL_MIN_FRACTION, LADDER_SPACING, RAFTER_NOTCH } from "@/lib/structures/rules/framing";
import { RAFTER_TABLE_FOR_SNOW, maxSpan } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";
import { upSlopeExtrusion } from "@/lib/structures/framing/roof-gable";
import type { FramingIssue, RafterCut, RoofInfo } from "@/lib/structures/framing/types";

const PLY = 1.5;
const EPS = 1e-6;
const HALF = PLY / 2;
const RAFTER_SIZES: Nominal[] = ["2x4", "2x6", "2x8", "2x10", "2x12"];
const MIN_GABLE_STUD = 3;
const pad = (n: number) => String(n).padStart(2, "0");

export function frameLeanToRoof(spec: StructureSpec, plateTop: number): { members: Member[]; issues: FramingIssue[]; info: RoofInfo } {
  const issues: FramingIssue[] = [];
  const members: Member[] = [];
  const W = spec.width;
  const D = spec.depth;
  const t = NOMINAL_DEPTH[spec.walls.stud];
  const { pitch, spacing, eaveOverhang: o } = spec.roof;
  const rake = spec.roof.rakeOverhang;
  const theta = pitchAngle(pitch);
  const tan = Math.tan(theta);
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const snowTables = RAFTER_TABLE_FOR_SNOW[spec.site.roofSnowLoadPsf];
  // Horizontal clear span between the walls' inside faces
  const rafterSpan = W - 2 * t;

  // ── Size the rafters ──────────────────────────────────────────────────
  const seatFor = (n: Nominal) => Math.min(t, Math.floor(((RAFTER_NOTCH.value.maxFraction * NOMINAL_DEPTH[n]) / sin) * 16 + 1e-9) / 16);
  const remainingFraction = (n: Nominal) => (NOMINAL_DEPTH[n] - seatFor(n) * sin) / NOMINAL_DEPTH[n];
  const check = (n: Nominal) => {
    const limit = maxSpan(snowTables, n, spacing);
    const heelOk = seatFor(n) >= RAFTER_NOTCH.value.minBearing - EPS && remainingFraction(n) >= HEEL_MIN_FRACTION.value - EPS;
    return { limit, spanOk: limit !== null && rafterSpan <= limit + EPS, heelOk };
  };
  const rafter: Nominal = spec.roof.rafter === "auto" ? (RAFTER_SIZES.find((n) => check(n).spanOk && check(n).heelOk) ?? "2x10") : spec.roof.rafter;
  const rc = check(rafter);
  if (!rc.spanOk) {
    issues.push({
      level: "error",
      code: "rafter-span",
      ref: "roof",
      message:
        rc.limit === null
          ? `No rafter table covers ${rafter} rafters at ${spacing}" on center for a ${spec.site.roofSnowLoadPsf} psf roof snow load: requires an engineered design.`
          : `${rafter} rafters at ${spacing}" on center span ${rc.limit}" at most for ${spec.site.roofSnowLoadPsf} psf snow; this roof needs ${rafterSpan.toFixed(1)}".`,
    });
  }
  if (!rc.heelOk) {
    issues.push({
      level: "error",
      code: "rafter-heel",
      ref: "roof",
      message: `A ${rafter} rafter at ${pitch}/12 can't sit on ${RAFTER_NOTCH.value.minBearing}" of seat without notching more than a quarter of its depth (IRC R802.7.1, R802.6): its seat could be ${seatFor(rafter)}". Use a deeper rafter.`,
    });
  }
  const d = NOMINAL_DEPTH[rafter];
  const plumb = d / cos;
  const seat = seatFor(rafter);

  // ── Lines ─────────────────────────────────────────────────────────────
  const yBot = (x: number) => plateTop + (x + W / 2) * tan;
  const yTop = (x: number) => yBot(x) + plumb;
  const xi = W / 2 - t; // high wall's inside face
  const highPlate = yBot(xi);
  const xl = -W / 2 + seat; // low seat's heel cut
  const xs = xi + seat; // high seat's end
  const x0 = -W / 2 - o;
  const x1 = W / 2 + o;

  const rafterParts = (): Vec2[][] => {
    const parts: Vec2[][] = [];
    if (o > EPS) {
      parts.push([
        [x0, yBot(x0)],
        [-W / 2, plateTop],
        [-W / 2, yTop(-W / 2)],
        [x0, yTop(x0)],
      ]);
    }
    parts.push(
      // low seat
      [
        [-W / 2, plateTop],
        [xl, plateTop],
        [xl, yTop(xl)],
        [-W / 2, yTop(-W / 2)],
      ],
      // between the walls
      [
        [xl, yBot(xl)],
        [xi, yBot(xi)],
        [xi, yTop(xi)],
        [xl, yTop(xl)],
      ],
      // high seat
      [
        [xi, highPlate],
        [xs, highPlate],
        [xs, yTop(xs)],
        [xi, yTop(xi)],
      ],
      // over the high wall and its tail
      [
        [xs, yBot(xs)],
        [x1, yBot(x1)],
        [x1, yTop(x1)],
        [xs, yTop(xs)],
      ],
    );
    return parts;
  };
  const downSlope: Vec2 = [-cos, -sin];
  const inPlaneZ = (z0: number, z1: number) => ({ plane: { origin: [0, 0, 0] as Vec3, u: [1, 0, 0] as Vec3, v: [0, 1, 0] as Vec3 }, normal: [z0, z1] as [number, number] });

  // ── Rafters on layout (as a gable's) ──────────────────────────────────
  const zs = new Set<number>();
  const zEnd = D / 2 - HALF;
  zs.add(-zEnd);
  zs.add(zEnd);
  const backerZ = D / 2 - t - HALF;
  for (let k = 1; ; k++) {
    let z = -D / 2 + k * spacing;
    if (z + HALF > D / 2 - PLY + EPS) break;
    if (z + HALF > D / 2 - t + EPS) z = backerZ;
    zs.add(Math.round(z * 1e6) / 1e6);
  }
  const rafterZ = [...zs].sort((a, b) => a - b);
  rafterZ.forEach((z, i) => {
    const { plane, normal } = inPlaneZ(z - HALF, z + HALF);
    members.push(
      planarMember(
        {
          id: `roof/rafter/${pad(i + 1)}`,
          stock: rafter,
          role: "rafter",
          assembly: "roof",
          label: Math.abs(Math.abs(z) - zEnd) < EPS ? "End rafter" : "Common rafter",
          cut: { kind: "rafter", pattern: "common" },
        },
        plane,
        rafterParts(),
        normal,
        downSlope,
      ),
    );
  });

  // ── End walls: studs to the rafters' underside ────────────────────────
  const gableLumber = spec.walls.stud;
  for (const [wall, zOuter, dir] of [
    ["front", D / 2, -1],
    ["back", -D / 2, 1],
  ] as const) {
    const z0 = Math.min(zOuter, zOuter + dir * t);
    const z1 = Math.max(zOuter, zOuter + dir * t);
    const { plane, normal } = inPlaneZ(z0, z1);
    const assembly = `wall:${wall}` as const;
    let n = 0;
    for (let k = 1; ; k++) {
      const xc = -W / 2 + k * spec.walls.spacing;
      if (xc - HALF > W / 2 - t + EPS) break;
      const a = xc - HALF;
      const b = xc + HALF;
      if (a < -W / 2 + t - EPS || b > xi - PLY + EPS) continue;
      const long = yBot(b) - plateTop;
      const short = yBot(a) - plateTop;
      if (long < MIN_GABLE_STUD) continue;
      n += 1;
      members.push(
        planarMember(
          {
            id: `${assembly}/gable-stud/${pad(n)}`,
            stock: gableLumber,
            role: "gable-stud",
            assembly,
            label: "End wall stud",
            cut: { kind: "angle", ends: 1, degrees: theta * RAD_TO_DEG, longPoint: long, shortPoint: short },
          },
          plane,
          [
            [
              [a, plateTop],
              [b, plateTop],
              [b, yBot(b)],
              [a, yBot(a)],
            ],
          ],
          normal,
          [0, 1],
          "thickness",
        ),
      );
    }
    // Against the high wall's inside face, a stud closes the end wall under the rafters
    members.push(
      planarMember(
        { id: `${assembly}/gable-stud/${pad(n + 1)}`, stock: gableLumber, role: "gable-stud", assembly, label: "End wall stud (at the high wall)", cut: { kind: "angle", ends: 1, degrees: theta * RAD_TO_DEG, longPoint: yBot(xi) - plateTop, shortPoint: yBot(xi - PLY) - plateTop } },
        plane,
        [
          [
            [xi - PLY, plateTop],
            [xi, plateTop],
            [xi, yBot(xi)],
            [xi - PLY, yBot(xi - PLY)],
          ],
        ],
        normal,
        [0, 1],
        "thickness",
      ),
    );
  }

  // ── Rake: fly rafters and ladder blocks ───────────────────────────────
  const hasRake = rake > EPS;
  if (hasRake && rake < 2 * PLY - EPS) {
    issues.push({ level: "error", code: "rake-small", ref: "roof", message: `A rake overhang needs at least ${2 * PLY}" (fly rafter plus a ladder block), or none.` });
  }
  const rakeOk = hasRake && rake >= 2 * PLY - EPS;
  if (rakeOk) {
    const blockLen = rake - PLY;
    const slopeRun = W / cos - PLY;
    const gaps = Math.max(1, Math.ceil(slopeRun / LADDER_SPACING.value - EPS));
    const starts = Array.from({ length: gaps + 1 }, (_, i) => (i * slopeRun) / gaps);
    for (const [end, zSign] of [
      ["front", 1],
      ["back", -1],
    ] as const) {
      const fz0 = zSign === 1 ? D / 2 + rake - PLY : -D / 2 - rake;
      const { plane, normal } = inPlaneZ(fz0, fz0 + PLY);
      members.push(
        planarMember(
          { id: `roof/fly-rafter/${end}`, stock: rafter, role: "fly-rafter", assembly: "roof", label: "Fly rafter", cut: { kind: "rafter", pattern: "fly" } },
          plane,
          [
            [
              [x0, yBot(x0)],
              [x1, yBot(x1)],
              [x1, yTop(x1)],
              [x0, yTop(x0)],
            ],
          ],
          normal,
          downSlope,
        ),
      );
      const bz0 = zSign === 1 ? D / 2 : -D / 2 - blockLen;
      starts.forEach((dist, i) => {
        // Bottom-edge point `dist` up the slope from the low wall line
        const x = -W / 2 + dist * cos;
        const origin: Vec3 = [x, yBot(x), 0];
        const outward: Vec3 = [-sin, cos, 0];
        members.push(
          planarMember(
            { id: `roof/ladder/${end}-${pad(i + 1)}`, stock: rafter, role: "ladder-block", assembly: "roof", label: "Ladder block" },
            { origin, u: [0, 0, 1], v: outward },
            [
              [
                [bz0, 0],
                [bz0 + blockLen, 0],
                [bz0 + blockLen, d],
                [bz0, d],
              ],
            ],
            upSlopeExtrusion(-1),
          ),
        );
      });
    }
  }

  const cut: RafterCut = {
    pitch,
    angleDeg: theta * RAD_TO_DEG,
    nominal: rafter,
    lineLength: W / cos,
    seat,
    heelCut: seat * tan,
    remainingDepth: d - seat * sin,
    remainingFraction: remainingFraction(rafter),
    plumbDepth: plumb,
    overhang: o,
    tailLength: o / cos,
    boardLength: members.find((m) => m.id === "roof/rafter/01")?.length ?? 0,
    count: rafterZ.length,
  };
  const zEdge = D / 2 + (rakeOk ? rake : 0);

  return {
    members,
    issues,
    info: {
      style: "lean-to",
      planes: [{ id: "roof", low: { x: x0, y: yTop(x0), edge: "eave" }, high: { x: x1, y: yTop(x1), edge: "eave" }, pitch, plumb, z0: -zEdge, z1: zEdge }],
      pitch,
      rafter,
      spacing,
      ridge: null,
      rafterSpan,
      maxSpan: rc.limit,
      plateTop,
      ridgeTop: yTop(W / 2),
      rafterZ,
      commonRafter: cut,
      cuts: [cut],
      heelNails: null,
      collarTies: 0,
      ridgeStraps: 0,
    },
  };
}
