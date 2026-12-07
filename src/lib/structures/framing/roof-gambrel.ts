// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — gambrel roof: site-built trusses with plywood gussets
//
// Each truss: a bottom chord across the full width sitting on both eave
// walls' plates (it ties the heels together, as rafter ties do on a gable);
// a steep lower chord each side from the heel to the knee; a shallow upper
// chord each side from the knee to the peak. Plywood gussets join the
// chords at the heels, knees and peak, on both faces (the end trusses take
// them on the inside face only, the outside being the end wall).
//
// The roof's outline is the chords' outer edges: the lower chord's outer
// edge starts at the eave wall's outside top corner of the bottom chord and
// rises at the lower pitch to the knee, `kneeRatio` of the half-width in;
// the upper chord's rises from there at the upper pitch to the peak at the
// center. Chords meet at the knee on the line through the outer and inner
// knee points, and at the peak on a plumb cut. The trusses end flush with
// the eave walls: no eave overhang.
//
// Truss chord size and gussets are GAMBREL_TRUSS, a placeholder rule:
// validate.ts reports it, so no gambrel plan set can be sold until it's
// sourced.
//
// End walls (front and back): studs laid flat in line with the end truss,
// standing on its bottom chord, cut to the chords' underside. Rake
// overhang: fly chords outside each end on ladder blocks, plane by plane.
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, type Nominal } from "@/lib/structures/catalog";
import { RAD_TO_DEG, pitchAngle, type Vec2, type Vec3 } from "@/lib/structures/geometry";
import { planarMember, type Member } from "@/lib/structures/members";
import { GAMBREL_TRUSS, LADDER_SPACING } from "@/lib/structures/rules/framing";
import type { StructureSpec } from "@/lib/structures/spec";
import { upSlopeExtrusion } from "@/lib/structures/framing/roof-gable";
import type { FramingIssue, RafterCut, RoofInfo, RoofPlane } from "@/lib/structures/framing/types";

const PLY = 1.5;
const EPS = 1e-6;
const HALF = PLY / 2;
const MIN_END_STUD = 3;
const GUSSET_THICKNESS = 15 / 32;
const pad = (n: number) => String(n).padStart(2, "0");

/** The traditional barn shape: about 67.5° and 22.5° slopes with the knee on a half circle */
export const GAMBREL_DEFAULT = { lowerPitch: 29, upperPitch: 5, kneeRatio: 0.29 };

const add2 = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const mul2 = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
const sub2 = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const mirror = (p: Vec2): Vec2 => [-p[0], p[1]];

/** A chord's outline: outer and inner edges from its start joint (0) to its end joint (1) */
interface Chord {
  id: string;
  o0: Vec2;
  i0: Vec2;
  i1: Vec2;
  o1: Vec2;
  /** Unit direction from start to end */
  dir: Vec2;
  /** Unit normal out of the roof */
  out: Vec2;
  pitch: number;
  theta: number;
}

export interface GambrelShape {
  lowerPitch: number;
  upperPitch: number;
  kneeRatio: number;
  chord: Nominal;
  /** Top of the bottom chord: the lower chords' outer edges start here at the wall faces */
  base: number;
  /** Outer knee and peak, left side */
  knee: Vec2;
  peak: Vec2;
}

export function gambrelShape(spec: StructureSpec, plateTop: number): GambrelShape {
  const g = spec.roof.gambrel ?? GAMBREL_DEFAULT;
  const chord: Nominal = GAMBREL_TRUSS.value.chord;
  const dc = NOMINAL_DEPTH[chord];
  const W = spec.width;
  const base = plateTop + dc;
  const run = g.kneeRatio * (W / 2);
  const knee: Vec2 = [-W / 2 + run, base + run * Math.tan(pitchAngle(g.lowerPitch))];
  const peak: Vec2 = [0, knee[1] + (W / 2 - run) * Math.tan(pitchAngle(g.upperPitch))];
  return { ...g, chord, base, knee, peak };
}

/** Where two lines meet: point p + s·u and q + t·v */
function meet(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 {
  const den = u[0] * v[1] - u[1] * v[0];
  const s = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den;
  return add2(p, mul2(u, s));
}

export function frameGambrelRoof(spec: StructureSpec, plateTop: number): { members: Member[]; issues: FramingIssue[]; info: RoofInfo } {
  const issues: FramingIssue[] = [];
  const members: Member[] = [];
  const W = spec.width;
  const D = spec.depth;
  const { spacing } = spec.roof;
  const rake = spec.roof.rakeOverhang;
  const shape = gambrelShape(spec, plateTop);
  const { chord, base, knee, peak, lowerPitch, upperPitch } = shape;
  const dc = NOMINAL_DEPTH[chord];
  const thL = pitchAngle(lowerPitch);
  const thU = pitchAngle(upperPitch);
  const truss = GAMBREL_TRUSS.value;

  if (upperPitch >= lowerPitch) {
    issues.push({ level: "error", code: "gambrel-pitches", ref: "roof", message: `A gambrel's lower slope must be steeper than its upper slope (now ${lowerPitch}/12 below, ${upperPitch}/12 above).` });
  }
  if (spec.roof.eaveOverhang > EPS) {
    issues.push({ level: "warning", code: "gambrel-eave", ref: "roof", message: "Gambrel trusses end flush with the eave walls here; the eave overhang isn't framed." });
  }

  // ── Truss outline (left half; the right mirrors it) ───────────────────
  const dirL: Vec2 = [Math.cos(thL), Math.sin(thL)];
  const dirU: Vec2 = [Math.cos(thU), Math.sin(thU)];
  const outL: Vec2 = [-dirL[1], dirL[0]];
  const outU: Vec2 = [-dirU[1], dirU[0]];
  const heelO: Vec2 = [-W / 2, base];
  const heelI: Vec2 = [-W / 2 + dc / Math.sin(thL), base];
  const kneeI = meet(sub2(knee, mul2(outL, dc)), dirL, sub2(knee, mul2(outU, dc)), dirU);
  const peakI: Vec2 = [0, peak[1] - dc / Math.cos(thU)];
  if (kneeI[1] <= base + EPS || kneeI[0] >= -EPS || peakI[1] <= kneeI[1] + EPS) {
    issues.push({ level: "error", code: "gambrel-shape", ref: "roof", message: `This gambrel is too small for ${chord} chords: move the knee or widen the shed.` });
  }
  const left: Chord[] = [
    { id: "lower-L", o0: heelO, i0: heelI, i1: kneeI, o1: knee, dir: dirL, out: outL, pitch: lowerPitch, theta: thL },
    { id: "upper-L", o0: knee, i0: kneeI, i1: peakI, o1: peak, dir: dirU, out: outU, pitch: upperPitch, theta: thU },
  ];
  const flip = (c: Chord, id: string): Chord => ({
    id,
    o0: mirror(c.o0),
    i0: mirror(c.i0),
    i1: mirror(c.i1),
    o1: mirror(c.o1),
    dir: [-c.dir[0], c.dir[1]],
    out: [-c.out[0], c.out[1]],
    pitch: c.pitch,
    theta: c.theta,
  });
  const chords = [...left, flip(left[0], "lower-R"), flip(left[1], "upper-R")];
  const chordPoly = (c: Chord): Vec2[] => [c.o0, c.i0, c.i1, c.o1];

  /** Underside of the chords (where end-wall studs stop), by x */
  const underside = (x: number): number => {
    const ax = Math.abs(x);
    const p: Vec2 = [-ax, 0];
    if (p[0] <= kneeI[0]) return heelI[1] + (p[0] - heelI[0]) * Math.tan(thL);
    return kneeI[1] + (p[0] - kneeI[0]) * Math.tan(thU);
  };

  const inPlaneZ = (z0: number, z1: number) => ({ plane: { origin: [0, 0, 0] as Vec3, u: [1, 0, 0] as Vec3, v: [0, 1, 0] as Vec3 }, normal: [z0, z1] as [number, number] });

  // ── Trusses on layout ─────────────────────────────────────────────────
  const zs = new Set<number>();
  const zEnd = D / 2 - HALF;
  zs.add(-zEnd);
  zs.add(zEnd);
  const backerZ = D / 2 - NOMINAL_DEPTH[spec.walls.stud] - HALF;
  for (let k = 1; ; k++) {
    let z = -D / 2 + k * spacing;
    if (z + HALF > D / 2 - PLY + EPS) break;
    if (z + HALF > D / 2 - NOMINAL_DEPTH[spec.walls.stud] + EPS) z = backerZ;
    zs.add(Math.round(z * 1e6) / 1e6);
  }
  const trussZ = [...zs].sort((a, b) => a - b);

  // Gussets: two parts per joint, each covering `leg` of one chord from the joint line
  const along = (o: Vec2, i: Vec2, dir: Vec2, leg: number): Vec2[] => [o, i, add2(i, mul2(dir, leg)), add2(o, mul2(dir, leg))];
  const back = (v: Vec2): Vec2 => [-v[0], -v[1]];
  const L = truss.leg;
  const gussets: { name: string; parts: Vec2[][] }[] = [];
  for (const [side, sx] of [
    ["L", 1],
    ["R", -1],
  ] as const) {
    const m = (p: Vec2): Vec2 => (sx === 1 ? p : mirror(p));
    const md = (v: Vec2): Vec2 => (sx === 1 ? v : [-v[0], v[1]]);
    gussets.push({
      name: `heel-${side}`,
      parts: [
        [m([-W / 2, plateTop]), m([-W / 2 + truss.heelLeg, plateTop]), m([-W / 2 + truss.heelLeg, base]), m([-W / 2, base])],
        along(m(heelO), m(heelI), md(dirL), L),
      ],
    });
    gussets.push({ name: `knee-${side}`, parts: [along(m(knee), m(kneeI), md(back(dirL)), L), along(m(knee), m(kneeI), md(dirU), L)] });
  }
  gussets.push({ name: "peak", parts: [along(peak, peakI, back(dirU), L), along(peak, peakI, [dirU[0], -dirU[1]], L)] });

  trussZ.forEach((z, i) => {
    const t = `roof/truss/${pad(i + 1)}`;
    const isEnd = Math.abs(Math.abs(z) - zEnd) < EPS;
    const { plane, normal } = inPlaneZ(z - HALF, z + HALF);
    members.push(
      planarMember(
        { id: `${t}/bottom-chord`, stock: chord, role: "truss-chord", assembly: "roof", label: "Truss bottom chord" },
        plane,
        [
          [
            [-W / 2, plateTop],
            [W / 2, plateTop],
            [W / 2, base],
            [-W / 2, base],
          ],
        ],
        normal,
      ),
    );
    for (const c of chords) {
      members.push(
        planarMember(
          {
            id: `${t}/${c.id}`,
            stock: chord,
            role: "truss-chord",
            assembly: "roof",
            label: c.id.startsWith("lower") ? "Truss lower chord" : "Truss upper chord",
            cut: { kind: "angle", ends: 2, degrees: c.theta * RAD_TO_DEG, longPoint: Math.hypot(...sub2(c.o1, c.o0)), shortPoint: Math.hypot(...sub2(c.i1, c.i0)) },
          },
          plane,
          [chordPoly(c)],
          normal,
          c.dir,
        ),
      );
    }
    // Gussets: both faces; an end truss only on its inside face
    const faces: [string, number, number][] = [];
    if (!isEnd || z > 0) faces.push(["a", z - HALF - GUSSET_THICKNESS, z - HALF]);
    if (!isEnd || z < 0) faces.push(["b", z + HALF, z + HALF + GUSSET_THICKNESS]);
    for (const [face, z0, z1] of faces) {
      const gp = inPlaneZ(z0, z1);
      for (const g of gussets) {
        members.push(planarMember({ id: `${t}/gusset/${g.name}-${face}`, stock: truss.gusset, role: "gusset", assembly: "roof", label: "Truss gusset" }, gp.plane, g.parts, gp.normal));
      }
    }
  });

  // ── End walls: flat studs on the end truss's bottom chord ─────────────
  const endLumber = spec.walls.stud;
  const sw = NOMINAL_DEPTH[endLumber];
  for (const [wall, zOuter, dir] of [
    ["front", D / 2, -1],
    ["back", -D / 2, 1],
  ] as const) {
    const z0 = Math.min(zOuter, zOuter + dir * PLY);
    const z1 = Math.max(zOuter, zOuter + dir * PLY);
    const { plane, normal } = inPlaneZ(z0, z1);
    const assembly = `wall:${wall}` as const;
    let n = 0;
    for (let k = 1; ; k++) {
      const xc = -W / 2 + k * spec.walls.spacing;
      if (xc + sw / 2 > W / 2 - EPS) break;
      const a = xc - sw / 2;
      const b = xc + sw / 2;
      const ya = underside(a);
      const yb = underside(b);
      if (Math.min(ya, yb) - base < MIN_END_STUD) continue;
      // Breaks in the underside (inner knee, peak) inside the stud's width
      const breaks = [kneeI[0], 0, -kneeI[0]].filter((x) => x > a + EPS && x < b - EPS);
      const top: Vec2[] = [[b, yb], ...breaks.reverse().map((x): Vec2 => [x, underside(x)]), [a, ya]];
      const slope = Math.abs(xc) < Math.abs(kneeI[0]) ? thU : thL;
      n += 1;
      members.push(
        planarMember(
          {
            id: `${assembly}/gable-stud/${pad(n)}`,
            stock: endLumber,
            role: "gable-stud",
            assembly,
            label: "End wall stud (flat)",
            cut: { kind: "angle", ends: 1, degrees: slope * RAD_TO_DEG, longPoint: Math.max(ya, yb) - base, shortPoint: Math.min(ya, yb) - base },
          },
          plane,
          [[[a, base], [b, base], ...top]],
          normal,
          [0, 1],
        ),
      );
    }
  }

  // ── Rake: fly chords and ladder blocks, plane by plane ────────────────
  const hasRake = rake > EPS;
  if (hasRake && rake < 2 * PLY - EPS) {
    issues.push({ level: "error", code: "rake-small", ref: "roof", message: `A rake overhang needs at least ${2 * PLY}" (fly rafter plus a ladder block), or none.` });
  }
  const rakeOk = hasRake && rake >= 2 * PLY - EPS;
  if (rakeOk) {
    const blockLen = rake - PLY;
    for (const [end, zSign] of [
      ["front", 1],
      ["back", -1],
    ] as const) {
      const fz0 = zSign === 1 ? D / 2 + rake - PLY : -D / 2 - rake;
      const fly = inPlaneZ(fz0, fz0 + PLY);
      const bz0 = zSign === 1 ? D / 2 : -D / 2 - blockLen;
      for (const c of chords) {
        members.push(
          planarMember(
            { id: `roof/fly-rafter/${end}-${c.id}`, stock: chord, role: "fly-rafter", assembly: "roof", label: "Fly rafter", cut: { kind: "rafter", pattern: "fly" } },
            fly.plane,
            [chordPoly(c)],
            fly.normal,
            c.dir,
          ),
        );
        // Blocks sit square to the chord, within both of its edges
        const inLen = Math.hypot(...sub2(c.i1, c.i0));
        const lo = Math.max(0, dot2(sub2(c.o0, c.i0), c.dir));
        const hi = Math.min(inLen, dot2(sub2(c.o1, c.i0), c.dir)) - PLY;
        if (hi < lo - EPS) continue;
        const gaps = Math.max(1, Math.ceil((hi - lo) / LADDER_SPACING.value - EPS));
        const up = c.dir[0] > 0 ? -1 : 1;
        for (let k = 0; k <= gaps; k++) {
          // Block k's downhill face, measured along the inner edge; it runs PLY uphill from there
          const s = lo + ((hi - lo) * k) / gaps;
          const p = add2(c.i0, mul2(c.dir, s));
          members.push(
            planarMember(
              { id: `roof/ladder/${end}-${c.id}-${pad(k + 1)}`, stock: chord, role: "ladder-block", assembly: "roof", label: "Ladder block" },
              { origin: [p[0], p[1], 0], u: [0, 0, 1], v: [c.out[0], c.out[1], 0] },
              [
                [
                  [bz0, 0],
                  [bz0 + blockLen, 0],
                  [bz0 + blockLen, dc],
                  [bz0, dc],
                ],
              ],
              upSlopeExtrusion(up as 1 | -1),
            ),
          );
        }
      }
    }
  }

  // ── Info ──────────────────────────────────────────────────────────────
  const count = trussZ.length * 2;
  const chordCut = (c: Chord, seat: number): RafterCut => ({
    pitch: c.pitch,
    angleDeg: c.theta * RAD_TO_DEG,
    nominal: chord,
    lineLength: Math.hypot(...sub2(c.o1, c.o0)),
    seat,
    heelCut: 0,
    remainingDepth: dc,
    remainingFraction: 1,
    plumbDepth: dc / Math.cos(c.theta),
    overhang: 0,
    tailLength: 0,
    boardLength: members.find((m) => m.id === `roof/truss/01/${c.id}`)?.length ?? 0,
    count,
  });
  const cuts = [chordCut(chords[0], heelI[0] - heelO[0]), chordCut(chords[1], 0)];
  const zEdge = D / 2 + (rakeOk ? rake : 0);
  const plane = (id: string, low: Vec2, lowEdge: RoofPlane["low"]["edge"], high: Vec2, highEdge: RoofPlane["high"]["edge"], c: Chord): RoofPlane => ({
    id,
    low: { x: low[0], y: low[1], edge: lowEdge },
    high: { x: high[0], y: high[1], edge: highEdge },
    pitch: c.pitch,
    plumb: dc / Math.cos(c.theta),
    z0: -zEdge,
    z1: zEdge,
  });
  const planes: RoofPlane[] = [
    plane("lower-L", heelO, "eave", knee, "knee", chords[0]),
    plane("upper-L", knee, "knee", peak, "ridge", chords[1]),
    plane("upper-R", mirror(knee), "knee", peak, "ridge", chords[3]),
    plane("lower-R", mirror(heelO), "eave", mirror(knee), "knee", chords[2]),
  ];

  return {
    members,
    issues,
    info: {
      style: "gambrel",
      planes,
      pitch: upperPitch,
      rafter: chord,
      spacing,
      ridge: null,
      rafterSpan: W,
      maxSpan: null,
      plateTop,
      ridgeTop: peak[1],
      rafterZ: trussZ,
      commonRafter: cuts[0],
      cuts,
      heelNails: null,
      collarTies: 0,
      ridgeStraps: 0,
    },
  };
}
