// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — gable and saltbox roof framing (stick-framed, ridge board)
//
// A saltbox is a gable with a steeper short slope on the right
// (spec.roof.saltbox.steepPitch) over level walls: the ridge sits where the
// two rafter lines meet, right of center. Everything below holds for each
// side with its own pitch; "right side" formulas run in u = s·x, the
// distance out from the center toward that side's wall.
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
import { heelInTable, type HeelQuery } from "@/lib/structures/rules/rafter-ties-range";
import { RAFTER_TABLE_FOR_SNOW, maxSpan } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";
import type { FramingIssue, RafterCut, RoofInfo, RoofPlane } from "@/lib/structures/framing/types";
import { frameLoft, inLoft, type LoftInfo } from "@/lib/structures/framing/loft";

const PLY = 1.5;
const EPS = 1e-6;
const HALF = PLY / 2;
const RAFTER_SIZES: Nominal[] = ["2x4", "2x6", "2x8", "2x10", "2x12"];
/** Gable studs shorter than this at their long point are left out (nothing to nail) */
const MIN_GABLE_STUD = 3;

const pad = (n: number) => String(n).padStart(2, "0");

interface Side {
  s: 1 | -1;
  pitch: number;
  theta: number;
  tan: number;
  cos: number;
  sin: number;
}

function sideOf(s: 1 | -1, pitch: number): Side {
  const theta = pitchAngle(pitch);
  return { s, pitch, theta, tan: Math.tan(theta), cos: Math.cos(theta), sin: Math.sin(theta) };
}

/** Left and right pitches: equal for a gable; the saltbox's steep pitch on the right */
function pitches(spec: StructureSpec): { L: number; R: number } {
  const p = spec.roof.pitch;
  return spec.roof.style === "saltbox" ? { L: p, R: spec.roof.saltbox?.steepPitch ?? p } : { L: p, R: p };
}

/**
 * Rafter size and ridge position. The ridge's center is where the two
 * rafters' top edges meet (both rafter lines pass through the outside top
 * corner of their wall), so it depends on the rafter depth; each side's
 * span runs from its wall's inside face to the ridge face.
 */
export function pitchedLayout(spec: StructureSpec) {
  const W = spec.width;
  const t = NOMINAL_DEPTH[spec.walls.stud];
  const { spacing } = spec.roof;
  const P = pitches(spec);
  const sides = [sideOf(-1, P.L), sideOf(1, P.R)] as const;
  const snowTables = RAFTER_TABLE_FOR_SNOW[spec.site.roofSnowLoadPsf];
  const ridgeXFor = (n: Nominal) => {
    const [l, r] = sides;
    const d = NOMINAL_DEPTH[n];
    return ((W / 2) * (r.tan - l.tan) + d / r.cos - d / l.cos) / (r.tan + l.tan);
  };
  // Seat: the wall's thickness, cut back (to a 1/16") so the notch, square
  // to the rafter edge, stays within D/4
  const seatFor = (n: Nominal, side: Side) => Math.min(t, Math.floor(((RAFTER_NOTCH.value.maxFraction * NOMINAL_DEPTH[n]) / side.sin) * 16 + 1e-9) / 16);
  const remainingFraction = (n: Nominal, side: Side) => (NOMINAL_DEPTH[n] - seatFor(n, side) * side.sin) / NOMINAL_DEPTH[n];
  const spanFor = (n: Nominal, side: Side) => W / 2 - t - (side.s * ridgeXFor(n) + HALF);
  const check = (n: Nominal) => {
    const limit = maxSpan(snowTables, n, spacing);
    const span = Math.max(...sides.map((sd) => spanFor(n, sd)));
    const heelOk = sides.every((sd) => seatFor(n, sd) >= RAFTER_NOTCH.value.minBearing - EPS && remainingFraction(n, sd) >= HEEL_MIN_FRACTION.value - EPS);
    return { limit, span, spanOk: limit !== null && span <= limit + EPS, heelOk };
  };
  const rafter: Nominal = spec.roof.rafter === "auto" ? (RAFTER_SIZES.find((n) => check(n).spanOk && check(n).heelOk) ?? "2x10") : spec.roof.rafter;
  return { sides, rafter, ridgeX: ridgeXFor(rafter), check, seatFor, remainingFraction, spanFor };
}

export function frameGableRoof(
  spec: StructureSpec,
  plateTop: number,
): { members: Member[]; issues: FramingIssue[]; info: RoofInfo; loft: LoftInfo | null } {
  const issues: FramingIssue[] = [];
  const members: Member[] = [];
  const W = spec.width;
  const D = spec.depth;
  const t = NOMINAL_DEPTH[spec.walls.stud];
  const { spacing, eaveOverhang: o } = spec.roof;
  const rake = spec.roof.rakeOverhang;
  const layout = pitchedLayout(spec);
  const { sides, rafter, ridgeX: xa, seatFor, remainingFraction } = layout;
  const [left, right] = sides;
  const sideFor = (s: 1 | -1) => (s === 1 ? right : left);
  const flatter = left.pitch <= right.pitch ? left : right;
  const theta = flatter.theta;
  const pitch = flatter.pitch;

  if (Math.min(left.pitch, right.pitch) < RIDGE_BOARD_MIN_PITCH.value - EPS) {
    issues.push({ level: "error", code: "ridge-beam", ref: "roof", message: `Below ${RIDGE_BOARD_MIN_PITCH.value}/12 a ${spec.roof.style} roof needs a structural ridge beam, which these plans don't design.` });
  }
  if (spec.roof.style === "saltbox" && right.pitch <= left.pitch + EPS) {
    issues.push({ level: "warning", code: "saltbox-pitch", ref: "roof", message: "A saltbox's short side should be steeper than its long side; with equal pitches this is a gable." });
  }

  // ── Rafter size ───────────────────────────────────────────────────────
  const rc = layout.check(rafter);
  const rafterSpan = rc.span;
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
    const worst = sides.reduce((a, b) => (seatFor(rafter, a) <= seatFor(rafter, b) ? a : b));
    issues.push({
      level: "error",
      code: "rafter-heel",
      ref: "roof",
      message: `A ${rafter} rafter at ${worst.pitch}/12 can't sit on ${RAFTER_NOTCH.value.minBearing}" of seat without notching more than a quarter of its depth (IRC R802.7.1, R802.6): its seat could be ${seatFor(rafter, worst)}". Use a deeper rafter.`,
    });
  }
  const d = NOMINAL_DEPTH[rafter];
  const plumbOf = (sd: Side) => d / sd.cos;
  const plumb = Math.max(plumbOf(left), plumbOf(right));

  // ── Lines, per side, in u = s·x ───────────────────────────────────────
  // Bottom line through the wall's outside top corner; top edge a plumb depth above
  const yBot = (sd: Side, u: number) => plateTop + (W / 2 - u) * sd.tan;
  const yTop = (sd: Side, u: number) => yBot(sd, u) + plumbOf(sd);
  const uFace = (sd: Side) => sd.s * xa + HALF;
  const ridgeTop = Math.min(...sides.map((sd) => yTop(sd, uFace(sd))));
  // The ridge board covers both plumb cuts from the ridge's top down
  const ridgeNeeds = ridgeTop - Math.min(...sides.map((sd) => yBot(sd, uFace(sd))));

  // ── Ridge ─────────────────────────────────────────────────────────────
  const deeper = deeperSize(rafter);
  const ridge =
    FRAMING_SIZES.find((n) => NOMINAL_DEPTH[n] >= ridgeNeeds - EPS && deeper !== null && NOMINAL_DEPTH[n] >= NOMINAL_DEPTH[deeper] - EPS) ?? null;
  if (!ridge) {
    issues.push({ level: "error", code: "ridge-depth", ref: "roof", message: `No ridge board is deep enough for ${rafter} rafters at ${pitch}/12 (needs ${ridgeNeeds.toFixed(2)}" and one size deeper).` });
  }
  const ridgeNominal: Nominal = ridge ?? "2x12";
  const Dr = NOMINAL_DEPTH[ridgeNominal];

  const hasRake = rake > EPS;
  if (hasRake && rake < 2 * PLY - EPS) {
    issues.push({ level: "error", code: "rake-small", ref: "roof", message: `A rake overhang needs at least ${2 * PLY}" (fly rafter plus a ladder block), or none.` });
  }
  const rakeOk = hasRake && rake >= 2 * PLY - EPS;
  const ridgeHalf = rakeOk ? D / 2 + rake - PLY : D / 2;
  members.push(
    boxMember(
      { id: "roof/ridge/01", stock: ridgeNominal, role: "ridge", assembly: "roof", label: "Ridge board" },
      [xa - HALF, ridgeTop - Dr, -ridgeHalf],
      [xa + HALF, ridgeTop, ridgeHalf],
      "z",
      "y",
    ),
  );
  if (2 * ridgeHalf > longestLength(requireStock(ridgeNominal))) {
    issues.push({ level: "warning", code: "ridge-splice", ref: "roof", message: `The ridge board is ${(2 * ridgeHalf).toFixed(1)}" long; splice it over a rafter pair.` });
  }

  // ── Rafter outline (convex parts in u–y, mapped to x = s·u) ───────────
  const toX = (sd: Side, parts: Vec2[][]): Vec2[][] => parts.map((p) => p.map(([u, y]) => [sd.s * u, y] as Vec2));
  const rafterParts = (sd: Side): Vec2[][] => {
    const uf = uFace(sd);
    const xh = W / 2 - seatFor(rafter, sd);
    const parts: Vec2[][] = [
      // ridge plumb cut → heel
      [
        [uf, yBot(sd, uf)],
        [xh, yBot(sd, xh)],
        [xh, yTop(sd, xh)],
        [uf, yTop(sd, uf)],
      ],
      // seat over the wall
      [
        [xh, plateTop],
        [W / 2, plateTop],
        [W / 2, yTop(sd, W / 2)],
        [xh, yTop(sd, xh)],
      ],
    ];
    if (o > EPS) {
      parts.push([
        [W / 2, plateTop],
        [W / 2 + o, yBot(sd, W / 2 + o)],
        [W / 2 + o, yTop(sd, W / 2 + o)],
        [W / 2, yTop(sd, W / 2)],
      ]);
    }
    return toX(sd, parts);
  };
  // Fly rafters meet over the ridge's center line
  const flyParts = (sd: Side): Vec2[][] => {
    const u0 = sd.s * xa;
    return toX(sd, [
      [
        [u0, yBot(sd, u0)],
        [W / 2 + o, yBot(sd, W / 2 + o)],
        [W / 2 + o, yTop(sd, W / 2 + o)],
        [u0, yTop(sd, u0)],
      ],
    ]);
  };
  const downSlope = (sd: Side): Vec2 => [sd.s * sd.cos, -sd.sin];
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
    for (const sd of [left, right]) {
      const { plane, normal } = inPlaneZ(z - HALF, z + HALF);
      members.push(
        planarMember(
          {
            id: `roof/rafter/${pad(i + 1)}${sd.s === 1 ? "R" : "L"}`,
            stock: rafter,
            role: "rafter",
            assembly: "roof",
            label: Math.abs(Math.abs(z) - zEnd) < EPS ? "End rafter" : "Common rafter",
            cut: { kind: "rafter", pattern: "common" },
          },
          plane,
          rafterParts(sd),
          normal,
          downSlope(sd),
        ),
      );
    }
  });

  // ── Rafter ties and collar ties ───────────────────────────────────────
  const tieSide = (z: number) => (z > 0 ? -1 : 1); // away from the nearest gable end
  const tieNominal = RAFTER_TIE.value.nominal;
  const tieDepth = NOMINAL_DEPTH[tieNominal];
  const tieZ0 = (z: number) => (tieSide(z) === 1 ? z + HALF : z - HALF - PLY);
  interior.forEach((z, i) => {
    // In a loft, the loft joist is this pair's tie (loft.ts)
    if (inLoft(spec, z)) return;
    const z0 = tieZ0(z);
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
  // A saltbox reads the flatter slope's row, which needs more nails.
  const groundSnow = spec.site.groundSnowLoadPsf;
  const heel: HeelQuery = { pitch, spacing, groundSnowPsf: groundSnow ?? 70, span: W };
  const inTable = heelInTable(heel);
  if (groundSnow === undefined) {
    issues.push({ level: "error", code: "ground-snow", ref: "site", message: "The site's ground snow load is needed for the rafter-tie heel nailing (IRC Table R802.5.2(1))." });
  } else if (!inTable) {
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
  // u where a line at height y meets a side's top edge
  const uOnTop = (sd: Side, y: number) => W / 2 - (y - plateTop - plumbOf(sd)) / sd.tan;
  const lb = uOnTop(left, collarBottom);
  const lt = uOnTop(left, collarBottom + collarDepth);
  const rb = uOnTop(right, collarBottom);
  const rt = uOnTop(right, collarBottom + collarDepth);
  if (!collarFits) {
    issues.push({
      level: "warning",
      code: "ridge-straps",
      ref: "roof",
      message: `A collar tie under the ridge would fall below the upper third of this roof's attic, so ridge straps replace them (IRC R802.4.6): ${collarZ.length} pairs.`,
    });
  }
  const collarDeg = 90 - right.theta * RAD_TO_DEG;
  const collarDeg2 = 90 - left.theta * RAD_TO_DEG;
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
          cut: {
            kind: "angle",
            ends: 2,
            degrees: collarDeg,
            longPoint: lb + rb,
            shortPoint: lt + rt,
            ...(Math.abs(collarDeg - collarDeg2) > EPS ? { degrees2: collarDeg2 } : {}),
          },
        },
        plane,
        [
          [
            [-lb, collarBottom],
            [rb, collarBottom],
            [rt, collarBottom + collarDepth],
            [-lt, collarBottom + collarDepth],
          ],
        ],
        normal,
      ),
    );
  });

  // ── Gable ends: gable studs and ridge post ────────────────────────────
  const gableLumber = spec.walls.stud;
  /** Underside of the rafters over x */
  const underside = (x: number) => (x >= xa ? yBot(right, x) : yBot(left, -x));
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
        [xa - HALF, plateTop, z0],
        [xa + HALF, postTop, z1],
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
      if (Math.min(x1, xa + HALF) - Math.max(x0, xa - HALF) > -EPS) continue; // at the ridge post
      const top0 = underside(x0);
      const top1 = underside(x1);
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
            cut: { kind: "angle", ends: 1, degrees: (xc >= xa ? right : left).theta * RAD_TO_DEG, longPoint: long, shortPoint: short },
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
    for (const [end, zSign] of [
      ["front", 1],
      ["back", -1],
    ] as const) {
      const fz0 = zSign === 1 ? D / 2 + rake - PLY : -D / 2 - rake;
      for (const sd of [left, right]) {
        const tag = sd.s === 1 ? "R" : "L";
        // Ladder blocks evenly spaced from the wall line to just under the ridge, no further apart than LADDER_SPACING
        const slopeToRidge = (W / 2 - uFace(sd)) / sd.cos - PLY;
        const gaps = Math.max(1, Math.ceil(slopeToRidge / LADDER_SPACING.value - EPS));
        const starts = Array.from({ length: gaps + 1 }, (_, i) => (i * slopeToRidge) / gaps);
        const { plane, normal } = inPlaneZ(fz0, fz0 + PLY);
        members.push(
          planarMember(
            {
              id: `roof/fly-rafter/${end}-${tag}`,
              stock: rafter,
              role: "fly-rafter",
              assembly: "roof",
              label: "Fly rafter",
              cut: { kind: "rafter", pattern: "fly" },
            },
            plane,
            flyParts(sd),
            normal,
            downSlope(sd),
          ),
        );
        const bz0 = zSign === 1 ? D / 2 : -D / 2 - blockLen;
        starts.forEach((dist, i) => {
          // Bottom-edge point at slope distance `dist` up from the wall line
          const u = W / 2 - dist * sd.cos;
          const origin: Vec3 = [sd.s * u, yBot(sd, u), 0];
          const outward: Vec3 = [sd.s * sd.sin, sd.cos, 0]; // square to the roof, up
          members.push(
            planarMember(
              { id: `roof/ladder/${end}-${tag}-${pad(i + 1)}`, stock: rafter, role: "ladder-block", assembly: "roof", label: "Ladder block" },
              { origin, u: [0, 0, 1], v: outward },
              [
                [
                  [bz0, 0],
                  [bz0 + blockLen, 0],
                  [bz0 + blockLen, d],
                  [bz0, d],
                ],
              ],
              upSlopeExtrusion(sd.s),
            ),
          );
        });
      }
    }
  }

  const cutFor = (sd: Side, count: number): RafterCut => {
    const seat = seatFor(rafter, sd);
    return {
      pitch: sd.pitch,
      angleDeg: sd.theta * RAD_TO_DEG,
      nominal: rafter,
      lineLength: (W / 2 - uFace(sd)) / sd.cos,
      seat,
      heelCut: seat * sd.tan,
      remainingDepth: d - seat * sd.sin,
      remainingFraction: remainingFraction(rafter, sd),
      plumbDepth: plumbOf(sd),
      overhang: o,
      tailLength: o / sd.cos,
      boardLength: members.find((m) => m.id === `roof/rafter/01${sd.s === 1 ? "R" : "L"}`)?.length ?? 0,
      count,
    };
  };
  const symmetric = Math.abs(left.pitch - right.pitch) < EPS;
  const cuts = symmetric ? [cutFor(right, rafterZ.length * 2)] : [cutFor(left, rafterZ.length), cutFor(right, rafterZ.length)];
  const zEdge = D / 2 + (rakeOk ? rake : 0);
  const planeFor = (sd: Side): RoofPlane => ({
    id: sd.s === 1 ? "right" : "left",
    low: { x: sd.s * (W / 2 + o), y: yTop(sd, W / 2 + o), edge: "eave" },
    high: { x: xa, y: yTop(sd, sd.s * xa), edge: "ridge" },
    pitch: sd.pitch,
    plumb: plumbOf(sd),
    z0: -zEdge,
    z1: zEdge,
  });

  const topLine = (x: number) => (x >= xa ? yTop(right, x) : yTop(left, -x));
  const loft = frameLoft(spec, plateTop, interior, tieZ0, underside, topLine);
  members.push(...loft.members);
  issues.push(...loft.issues);

  return {
    members,
    issues,
    loft: loft.info,
    info: {
      style: spec.roof.style === "saltbox" ? "saltbox" : "gable",
      planes: [planeFor(left), planeFor(right)],
      pitch,
      rafter,
      spacing,
      ridge: ridgeNominal,
      rafterSpan,
      maxSpan: rc.limit,
      plateTop,
      ridgeTop,
      rafterZ,
      commonRafter: cuts[0],
      cuts,
      heelJoint: groundSnow !== undefined && inTable ? heel : null,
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
export function upSlopeExtrusion(side: 1 | -1): [number, number] {
  return side === 1 ? [0, PLY] : [-PLY, 0];
}
