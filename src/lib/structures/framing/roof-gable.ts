// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — gable roof framing (stick-framed, ridge board)
//
// Rafters span across the width (X) from the side walls to a ridge board
// running front to back (Z). Rafter pairs sit on the same layout marks as
// the side-wall studs, measured from the back; the end pairs sit flush over
// the gable walls. A layout mark that would put a rafter over a gable wall
// moves to the corner backer stud instead, so spacing never grows.
//
// Each rafter is drawn with its real shape:
//   ridge plumb cut against the ridge face (x = ±3/4")
//   birdsmouth: the seat runs in from the wall's outside face, as long as
//     the wall is thick unless that would notch more than D/4 (RAFTER_NOTCH);
//     never less than 1-1/2" of bearing
//   tail: horizontal overhang to a plumb cut
// The rafter cut sheet (RafterCut) carries the numbers a rafter template
// needs.
//
// Ridge: a ridge board (allowed at 3/12 and up), at least as deep as the
// rafter's plumb cut and one size deeper than the rafter. Its top meets the
// rafters' top edges at the plumb cut.
//
// Ties: a 2×4 rafter tie on every interior pair at plate height (a
// continuous tie between the side walls, at most 24" apart, heel nailing
// from IRC Table R802.5.2(1)), and collar ties just under the ridge on
// interior pairs no further apart than COLLAR_TIE allows. Both are nailed to
// the face of the rafter away from the nearest gable end.
//
// Gable ends: gable studs on the gable wall's layout, cut to the rafter's
// underside (both lengths reported), and a ridge post at the center under
// the ridge board.
//
// Rake overhang: a fly rafter on each side of each gable end, held off the
// end rafter by ladder blocks; the ridge board runs out to the fly rafters.
// ═══════════════════════════════════════════════════════════════════════════

import { FRAMING_SIZES, NOMINAL_DEPTH, deeperSize, longestLength, requireStock, type Nominal } from "@/lib/structures/catalog";
import { RAD_TO_DEG, pitchAngle, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { boxMember, planarMember, type Member } from "@/lib/structures/members";
import { COLLAR_TIE, HEEL_MIN_FRACTION, LADDER_SPACING, RAFTER_NOTCH, RAFTER_TIE, RIDGE_BOARD_MIN_PITCH } from "@/lib/structures/rules/framing";
import { heelNails } from "@/lib/structures/rules/rafter-ties";
import { RAFTER_TABLE_FOR_SNOW, maxSpan } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";
import type { FramingIssue, RafterCut, RoofInfo } from "@/lib/structures/framing/types";

const PLY = 1.5;
const EPS = 1e-6;
const HALF = PLY / 2;
const RAFTER_SIZES: Nominal[] = ["2x4", "2x6", "2x8", "2x10", "2x12"];
/** Gable studs shorter than this at their long point are left out (nothing to nail) */
const MIN_GABLE_STUD = 3;

const pad = (n: number) => String(n).padStart(2, "0");

export function frameGableRoof(
  spec: StructureSpec,
  plateTop: number,
): { members: Member[]; issues: FramingIssue[]; info: RoofInfo } {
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
  // Horizontal span, inside face of the side wall to the ridge face
  const rafterSpan = W / 2 - t - HALF;

  if (pitch < RIDGE_BOARD_MIN_PITCH.value - EPS) {
    issues.push({ level: "error", code: "ridge-beam", ref: "roof", message: `Below ${RIDGE_BOARD_MIN_PITCH.value}/12 a gable roof needs a structural ridge beam, which these plans don't design.` });
  }

  // ── Size the rafters ──────────────────────────────────────────────────
  // Seat: the wall's thickness, cut back (to a 1/16") so the notch, square
  // to the rafter edge, stays within D/4
  const seatFor = (n: Nominal) => Math.min(t, Math.floor(((RAFTER_NOTCH.value.maxFraction * NOMINAL_DEPTH[n]) / sin) * 16 + 1e-9) / 16);
  const remainingFraction = (n: Nominal) => (NOMINAL_DEPTH[n] - seatFor(n) * sin) / NOMINAL_DEPTH[n];
  const check = (n: Nominal) => {
    const limit = maxSpan(snowTables, n, spacing);
    const heelOk = seatFor(n) >= RAFTER_NOTCH.value.minBearing - EPS && remainingFraction(n) >= HEEL_MIN_FRACTION.value - EPS;
    return { limit, spanOk: limit !== null && rafterSpan <= limit + EPS, heelOk };
  };
  let rafter: Nominal;
  if (spec.roof.rafter === "auto") {
    rafter = RAFTER_SIZES.find((n) => check(n).spanOk && check(n).heelOk) ?? "2x10";
  } else {
    rafter = spec.roof.rafter;
  }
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

  // ── Ridge ─────────────────────────────────────────────────────────────
  const deeper = deeperSize(rafter);
  const ridge =
    FRAMING_SIZES.find((n) => NOMINAL_DEPTH[n] >= plumb - EPS && deeper !== null && NOMINAL_DEPTH[n] >= NOMINAL_DEPTH[deeper] - EPS) ?? null;
  if (!ridge) {
    issues.push({ level: "error", code: "ridge-depth", ref: "roof", message: `No ridge board is deep enough for ${rafter} rafters at ${pitch}/12 (needs ${plumb.toFixed(2)}" and one size deeper).` });
  }
  const ridgeNominal: Nominal = ridge ?? "2x12";
  const Dr = NOMINAL_DEPTH[ridgeNominal];

  // Lines (right-hand side, x ≥ 0); the left side mirrors
  const yBot = (x: number) => plateTop + (W / 2 - x) * tan;
  const yTop = (x: number) => yBot(x) + plumb;
  const ridgeTop = yTop(HALF);
  const seat = seatFor(rafter);
  const xh = W / 2 - seat;

  const hasRake = rake > EPS;
  if (hasRake && rake < 2 * PLY - EPS) {
    issues.push({ level: "error", code: "rake-small", ref: "roof", message: `A rake overhang needs at least ${2 * PLY}" (fly rafter plus a ladder block), or none.` });
  }
  const rakeOk = hasRake && rake >= 2 * PLY - EPS;
  const ridgeHalf = rakeOk ? D / 2 + rake - PLY : D / 2;
  members.push(
    boxMember(
      { id: "roof/ridge/01", stock: ridgeNominal, role: "ridge", assembly: "roof", label: "Ridge board" },
      [-HALF, ridgeTop - Dr, -ridgeHalf],
      [HALF, ridgeTop, ridgeHalf],
      "z",
      "y",
    ),
  );
  if (2 * ridgeHalf > longestLength(requireStock(ridgeNominal))) {
    issues.push({ level: "warning", code: "ridge-splice", ref: "roof", message: `The ridge board is ${(2 * ridgeHalf).toFixed(1)}" long; splice it over a rafter pair.` });
  }

  // ── Rafter outline (convex parts, world x–y, right side) ──────────────
  const rafterParts = (): Vec2[][] => {
    const parts: Vec2[][] = [
      // ridge plumb cut → heel
      [
        [HALF, yBot(HALF)],
        [xh, yBot(xh)],
        [xh, yTop(xh)],
        [HALF, yTop(HALF)],
      ],
      // seat over the wall
      [
        [xh, plateTop],
        [W / 2, plateTop],
        [W / 2, yTop(W / 2)],
        [xh, yTop(xh)],
      ],
    ];
    if (o > EPS) {
      parts.push([
        [W / 2, plateTop],
        [W / 2 + o, yBot(W / 2 + o)],
        [W / 2 + o, yTop(W / 2 + o)],
        [W / 2, yTop(W / 2)],
      ]);
    }
    return parts;
  };
  const flyParts = (): Vec2[][] => [
    [
      [0, yBot(0)],
      [W / 2 + o, yBot(W / 2 + o)],
      [W / 2 + o, yTop(W / 2 + o)],
      [0, yTop(0)],
    ],
  ];
  const mirror = (parts: Vec2[][]): Vec2[][] => parts.map((p) => p.map(([x, y]) => [-x, y] as Vec2));
  const downSlope = (side: 1 | -1): Vec2 => [side * cos, -sin];
  const inPlaneZ = (z0: number, z1: number) => ({ plane: { origin: [0, 0, 0] as Vec3, u: [1, 0, 0] as Vec3, v: [0, 1, 0] as Vec3 }, normal: [z0, z1] as [number, number] });

  // ── Rafter positions ──────────────────────────────────────────────────
  const zs = new Set<number>();
  const zEnd = D / 2 - HALF;
  zs.add(-zEnd);
  zs.add(zEnd);
  const backerZ = D / 2 - t - HALF; // over the side walls' corner backer studs
  for (let k = 1; ; k++) {
    let z = -D / 2 + k * spacing;
    if (z + HALF > D / 2 - PLY + EPS) break;
    if (z + HALF > D / 2 - t + EPS) z = backerZ;
    zs.add(Math.round(z * 1e6) / 1e6);
  }
  const rafterZ = [...zs].sort((a, b) => a - b);
  const interior = rafterZ.filter((z) => Math.abs(Math.abs(z) - zEnd) > EPS);

  rafterZ.forEach((z, i) => {
    for (const side of [-1, 1] as const) {
      const { plane, normal } = inPlaneZ(z - HALF, z + HALF);
      const parts = side === 1 ? rafterParts() : mirror(rafterParts());
      members.push(
        planarMember(
          {
            id: `roof/rafter/${pad(i + 1)}${side === 1 ? "R" : "L"}`,
            stock: rafter,
            role: "rafter",
            assembly: "roof",
            label: Math.abs(Math.abs(z) - zEnd) < EPS ? "End rafter" : "Common rafter",
            cut: { kind: "rafter", pattern: "common" },
          },
          plane,
          parts,
          normal,
          downSlope(side),
        ),
      );
    }
  });

  // ── Rafter ties and collar ties ───────────────────────────────────────
  const tieSide = (z: number) => (z > 0 ? -1 : 1); // away from the nearest gable end
  const tieNominal = RAFTER_TIE.value.nominal;
  const tieDepth = NOMINAL_DEPTH[tieNominal];
  interior.forEach((z, i) => {
    const s = tieSide(z);
    const z0 = s === 1 ? z + HALF : z - HALF - PLY;
    members.push(
      boxMember(
        { id: `roof/rafter-tie/${pad(i + 1)}`, stock: tieNominal, role: "rafter-tie", assembly: "roof", label: "Rafter tie" },
        [-W / 2, plateTop, z0],
        [W / 2, plateTop + tieDepth, z0 + PLY],
        "x",
        "y",
      ),
    );
  });
  // R802.5.2.2: ties at most 24" apart. The gable walls' plates tie the ends.
  const tieLines = [-D / 2, ...interior, D / 2];
  const widestTieGap = Math.max(...tieLines.slice(1).map((z, i) => z - tieLines[i]));
  if (widestTieGap > RAFTER_TIE.value.maxSpacing + EPS) {
    issues.push({ level: "error", code: "rafter-tie-spacing", ref: "roof", message: `Rafter ties end up ${widestTieGap.toFixed(2)}" apart; IRC R802.5.2.2 allows ${RAFTER_TIE.value.maxSpacing}".` });
  }
  // Heel joint: the tie's nailing to the rafter, Table R802.5.2(1). Ties sit on the plates (Hc = 0).
  const groundSnow = spec.site.groundSnowLoadPsf;
  const heel = heelNails({ pitch, spacing, groundSnowPsf: groundSnow ?? 70, span: W });
  if (groundSnow === undefined) {
    issues.push({ level: "error", code: "ground-snow", ref: "site", message: "The site's ground snow load is needed for the rafter-tie heel nailing (IRC Table R802.5.2(1))." });
  } else if (!heel) {
    issues.push({ level: "error", code: "heel-nailing", ref: "roof", message: "The rafter-tie heel joint is outside IRC Table R802.5.2(1) (over 70 psf ground snow, a span over 36 ft, or flatter than 3/12); it needs an engineered design." });
  }
  if (W > longestLength(requireStock(tieNominal))) {
    issues.push({ level: "warning", code: "tie-splice", ref: "roof", message: `Rafter ties are ${W}" long; splice them or use longer stock.` });
  }

  const collarNominal = COLLAR_TIE.value.nominal;
  const collarDepth = NOMINAL_DEPTH[collarNominal];
  const collarBottom = ridgeTop - Dr - collarDepth;
  // R802.4.6: in the upper third of the attic space, H_R measured from the
  // top of the walls to the bottom of the ridge. Where a tie under the ridge
  // can't stay in it, ridge straps (also R802.4.6) take its place.
  const atticHeight = ridgeTop - Dr - plateTop;
  const collarFits = collarBottom >= plateTop + (1 - COLLAR_TIE.value.upperFraction) * atticHeight - EPS;
  // Pick interior pairs so no gap (gable end to tie, tie to tie) exceeds the max spacing
  const collarZ: number[] = [];
  let last = -D / 2;
  interior.forEach((z, i) => {
    const next = i + 1 < interior.length ? interior[i + 1] : D / 2;
    if (next - last > COLLAR_TIE.value.maxSpacing + EPS) {
      collarZ.push(z);
      last = z;
    }
  });
  // x where a line at height y meets the rafter's top edge (right side)
  const xOnTop = (y: number) => W / 2 - (y - plateTop - plumb) / tan;
  const xb = xOnTop(collarBottom);
  const xt = xOnTop(collarBottom + collarDepth);
  if (!collarFits) {
    issues.push({
      level: "warning",
      code: "ridge-straps",
      ref: "roof",
      message: `A collar tie under the ridge would fall below the upper third of this roof's attic, so ridge straps replace them (IRC R802.4.6): ${collarZ.length} pairs.`,
    });
  }
  (collarFits ? collarZ : []).forEach((z, i) => {
    const s = tieSide(z);
    const z0 = s === 1 ? z + HALF : z - HALF - PLY;
    const { plane, normal } = inPlaneZ(z0, z0 + PLY);
    members.push(
      planarMember(
        {
          id: `roof/collar-tie/${pad(i + 1)}`,
          stock: collarNominal,
          role: "collar-tie",
          assembly: "roof",
          label: "Collar tie",
          cut: { kind: "angle", ends: 2, degrees: 90 - theta * RAD_TO_DEG, longPoint: 2 * xb, shortPoint: 2 * xt },
        },
        plane,
        [
          [
            [-xb, collarBottom],
            [xb, collarBottom],
            [xt, collarBottom + collarDepth],
            [-xt, collarBottom + collarDepth],
          ],
        ],
        normal,
      ),
    );
  });

  // ── Gable ends: gable studs and ridge post ────────────────────────────
  const gableLumber = spec.walls.stud;
  for (const [wall, zOuter, dir] of [
    ["front", D / 2, -1],
    ["back", -D / 2, 1],
  ] as const) {
    const z0 = Math.min(zOuter, zOuter + dir * t);
    const z1 = Math.max(zOuter, zOuter + dir * t);
    const { plane, normal } = inPlaneZ(z0, z1);
    const assembly = `wall:${wall}` as const;
    const postTop = ridgeTop - Dr;
    members.push(
      boxMember(
        { id: `${assembly}/ridge-post/01`, stock: gableLumber, role: "ridge-post", assembly, label: "Ridge post" },
        [-HALF, plateTop, z0],
        [HALF, postTop, z1],
        "y",
        "z",
      ),
    );
    // The gable wall's own layout marks (from the left for the front, the right for the back: both from x = −W/2)
    let n = 0;
    for (let k = 1; ; k++) {
      const xc = -W / 2 + k * spec.walls.spacing;
      if (xc - HALF > W / 2 - t + EPS) break;
      const x0 = xc - HALF;
      const x1 = xc + HALF;
      if (x0 < -W / 2 + t - EPS || x1 > W / 2 - t + EPS) continue;
      if (Math.min(x1, HALF) - Math.max(x0, -HALF) > -EPS) continue; // at the ridge post
      const top0 = yBot(Math.abs(x0));
      const top1 = yBot(Math.abs(x1));
      const long = Math.max(top0, top1) - plateTop;
      const short = Math.min(top0, top1) - plateTop;
      if (long < MIN_GABLE_STUD) continue;
      n += 1;
      members.push(
        planarMember(
          {
            id: `${assembly}/gable-stud/${pad(n)}`,
            stock: gableLumber,
            role: "gable-stud",
            assembly,
            label: "Gable stud",
            cut: { kind: "angle", ends: 1, degrees: theta * RAD_TO_DEG, longPoint: long, shortPoint: short },
          },
          plane,
          [
            [
              [x0, plateTop],
              [x1, plateTop],
              [x1, top1],
              [x0, top0],
            ],
          ],
          normal,
          [0, 1],
          "thickness",
        ),
      );
    }
  }

  // ── Rake: fly rafters and ladder blocks ───────────────────────────────
  if (rakeOk) {
    const blockLen = rake - PLY;
    // Ladder blocks evenly spaced from the wall line to just under the ridge, no further apart than LADDER_SPACING
    const slopeToRidge = (W / 2 - HALF) / cos - PLY;
    const gaps = Math.max(1, Math.ceil(slopeToRidge / LADDER_SPACING.value - EPS));
    const starts = Array.from({ length: gaps + 1 }, (_, i) => (i * slopeToRidge) / gaps);
    for (const [end, zSign] of [
      ["front", 1],
      ["back", -1],
    ] as const) {
      const fz0 = zSign === 1 ? D / 2 + rake - PLY : -D / 2 - rake;
      for (const side of [-1, 1] as const) {
        const { plane, normal } = inPlaneZ(fz0, fz0 + PLY);
        members.push(
          planarMember(
            {
              id: `roof/fly-rafter/${end}-${side === 1 ? "R" : "L"}`,
              stock: rafter,
              role: "fly-rafter",
              assembly: "roof",
              label: "Fly rafter",
              cut: { kind: "rafter", pattern: "fly" },
            },
            plane,
            side === 1 ? flyParts() : mirror(flyParts()),
            normal,
            downSlope(side),
          ),
        );
        const bz0 = zSign === 1 ? D / 2 : -D / 2 - blockLen;
        starts.forEach((s, i) => {
          // Bottom-edge point at slope distance s up from the wall line
          const x = W / 2 - s * cos;
          const origin: Vec3 = [side * x, yBot(x), 0];
          const outward: Vec3 = [side * sin, cos, 0]; // square to the roof, up
          members.push(
            planarMember(
              { id: `roof/ladder/${end}-${side === 1 ? "R" : "L"}-${pad(i + 1)}`, stock: rafter, role: "ladder-block", assembly: "roof", label: "Ladder block" },
              { origin, u: [0, 0, 1], v: outward },
              [
                [
                  [bz0, 0],
                  [bz0 + blockLen, 0],
                  [bz0 + blockLen, d],
                  [bz0, d],
                ],
              ],
              upSlopeExtrusion(side),
            ),
          );
        });
      }
    }
  }

  const boardLength = members.find((m) => m.id === "roof/rafter/01R")?.length ?? 0;
  const commonRafter: RafterCut = {
    pitch,
    angleDeg: theta * RAD_TO_DEG,
    nominal: rafter,
    lineLength: (W / 2 - HALF) / cos,
    seat,
    heelCut: seat * tan,
    remainingDepth: d - seat * sin,
    remainingFraction: remainingFraction(rafter),
    plumbDepth: plumb,
    overhang: o,
    tailLength: o / cos,
    boardLength,
    count: rafterZ.length * 2,
  };

  return {
    members,
    issues,
    info: {
      pitch,
      rafter,
      spacing,
      ridge: ridgeNominal,
      rafterSpan,
      maxSpan: rc.limit,
      plateTop,
      ridgeTop,
      rafterZ,
      commonRafter,
      heelNails: groundSnow !== undefined ? heel : null,
      collarTies: collarFits ? collarZ.length : 0,
      ridgeStraps: collarFits ? 0 : collarZ.length,
    },
  };
}

/**
 * Extrusion range for a ladder block. Its plane is u = +Z, v = the roof's
 * outward normal (side·sin, cos), so u × v = (−cos, side·sin): up the slope
 * on the right side, down it on the left. Either way the block runs 1-1/2"
 * up the slope from its origin.
 */
function upSlopeExtrusion(side: 1 | -1): [number, number] {
  return side === 1 ? [0, PLY] : [-PLY, 0];
}
