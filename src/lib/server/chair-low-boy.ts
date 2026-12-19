// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY ADIRONDACK CHAIR — the model (server only)
//
// Every piece comes from the plan's point-to-point cut profiles
// (private/chair-plans.html), and where it sits comes from how the chair
// stands: on the rear chamfer of the two bases and the feet of the legs.
//
//   Base (2×8, 38")     six-sided: top edge peaks 19-1/2" from the rear,
//                       3-1/2" down at both ends, 5" down at the rear,
//                       bottom 6-1/2" in from the rear and 2" in from the
//                       front. Standing, the rear chamfer is flat on the
//                       ground, which tips the base ≈21° and gives the seat
//                       its ≈10° rake.
//   Back support (2×6)  17-1/2", tapered 3" → 4-1/4": the wide end stands
//                       square on the base's rear slope with its straight
//                       (front) edge at the peak, so the back reclines ≈31°.
//   Leg (2×6, 20-1/4")  ends cut parallel, 1-3/8" in: standing, both ends
//                       are level and the leg leans back ≈14°.
//   Armrest (ripped 4") flat on the leg top, 2" past the leg at the front;
//                       its inside edge runs along the back support's outside
//                       face to the support's back edge, tapered to 2-3/8"
//                       from 14-1/2" back, and a lag through its outside edge
//                       holds it to the support. The legs sit under it, so the
//                       bases' front ends run past the legs.
//   Slats (2×6, 23-1/4") three in the back on the supports' front edges,
//                       three in the seat flush with the bases' top edge,
//                       1/4" gaps.
//
// Inches throughout; world axes as lib/chair/types.ts says.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import type {
  BoardLayout,
  ChairCutPlan,
  ChairModel,
  ChairPart,
  ChairScrew,
  ChairStep,
  CutListRow,
  ScrewKind,
  V2,
  V3,
} from "@/lib/chair/types";

// ── Dimensions from the plan ─────────────────────────────────────────────
const T = 1.5; // every board's thickness
const SLAT_LEN = 23.25;
const SLAT_W = 5.5;
const GAP = 0.25; // spacer block
const HALF_IN = SLAT_LEN / 2; // inside faces of the bases and supports
const HALF_OUT = HALF_IN + T; // outside faces of the bases

const BASE_LEN = 38;
const BASE_W = 7.5;
/** Base outline (u from the rear end, v up from the bottom edge) */
const BASE_OUTLINE: V2[] = [
  [0, 2.5],
  [0, 4],
  [19.5, 7.5],
  [38, 4],
  [36, 0],
  [6.5, 0],
];

const LEG_LEN = 20.25;
const LEG_OFF = 1.375; // 1-3/8" in from opposite corners

const SUP_LEN = 17.5;
const SUP_NARROW = 3; // 3" at the top end
const SUP_WIDE = 4.25; // 4-1/4" at the bottom end

const ARM_LEN = 24.25;
const ARM_W = 4;
const ARM_TAPER_AT = 14.5; // from the front
const ARM_REAR_W = 2.375;
const ARM_R = 1; // front corners
const ARM_OVERHANG = 2; // past the leg at the front
const LAG_LEN = 3.5; // through the armrest's outside edge into the support

// ── Small vector helpers (2D is (z, y) in the side view) ─────────────────
const add2 = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]];
const mul2 = (a: V2, k: number): V2 => [a[0] * k, a[1] * k];
const norm2 = (a: V2): V2 => {
  const l = Math.hypot(a[0], a[1]);
  return [a[0] / l, a[1] / l];
};
const norm3 = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const r3 = (a: V3): V3 => [round(a[0]), round(a[1]), round(a[2])];
function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** Column-major matrix from a basis (u, v, w directions) and an origin */
function basis(ex: V3, ey: V3, ez: V3, o: V3): number[] {
  return [ex[0], ex[1], ex[2], 0, ey[0], ey[1], ey[2], 0, ez[0], ez[1], ez[2], 0, o[0], o[1], o[2], 1].map(round);
}

/** Inches as a builder reads them: 17-1/2", 3-1/8" (to the nearest 1/16") */
export function inch(n: number): string {
  const sixteenths = Math.round(n * 16);
  const whole = Math.floor(sixteenths / 16);
  let rem = sixteenths - whole * 16;
  if (rem === 0) return `${whole}"`;
  let den = 16;
  while (rem % 2 === 0) {
    rem /= 2;
    den /= 2;
  }
  return whole === 0 ? `${rem}/${den}"` : `${whole}-${rem}/${den}"`;
}

/** Points along a quarter circle, from angle a0 to a1 (radians), centered at c */
function arc(c: V2, r: number, a0: number, a1: number, n = 6): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([round(c[0] + r * Math.cos(a)), round(c[1] + r * Math.sin(a))]);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// How the chair stands (side view, z forward / y up, before centering)
// ═══════════════════════════════════════════════════════════════════════════

/** The bases tip until the rear chamfer (6-1/2" × 2-1/2") lies on the floor */
const TILT = Math.atan2(2.5, 6.5);
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);
/** Base (u, v) → side view (z, y), floor at y = 0 */
function baseToSide([u, v]: V2): V2 {
  return [u * COS - v * SIN, u * SIN + v * COS - 2.5 * COS];
}

const PEAK = baseToSide([19.5, 7.5]);
const REAR_TOP = baseToSide([0, 4]);
const FRONT_TOP = baseToSide([38, 4]);
/** Up the rear slope, toward the peak */
const REAR_SLOPE = norm2([PEAK[0] - REAR_TOP[0], PEAK[1] - REAR_TOP[1]]);
/** Up the back support (perpendicular to the rear slope, leaning back) */
const SUP_UP: V2 = [-REAR_SLOPE[1], REAR_SLOPE[0]];
/** Back from the support's front edge */
const SUP_BACK: V2 = [-REAR_SLOPE[0], -REAR_SLOPE[1]];
/** Forward along the seat (the base's front top edge) */
const SEAT_FWD = norm2([FRONT_TOP[0] - PEAK[0], FRONT_TOP[1] - PEAK[1]]);
/** Down from the seat surface */
const SEAT_DOWN: V2 = [SEAT_FWD[1], -SEAT_FWD[0]];

/** Leg: both ends cut 1-3/8" over 5-1/2", so it leans this far off plumb */
const LEG_LEAN = Math.atan2(LEG_OFF, SLAT_W);
const LEG_EDGE = LEG_LEN - LEG_OFF; // each long edge
const LEG_H = LEG_EDGE * Math.cos(LEG_LEAN); // standing height
const LEG_FOOT = SLAT_W / Math.cos(LEG_LEAN); // level end, front to back
const LEG_SHIFT = LEG_H * Math.tan(LEG_LEAN); // top sits this far behind the foot

const ARM_Y = LEG_H; // underside of the armrests

/** Where the support's front edge crosses height y (side view z) */
function supFrontZ(y: number): number {
  const t = (y - PEAK[1]) / SUP_UP[1];
  return PEAK[0] + t * SUP_UP[0];
}

/** Where the support's back edge (the tapered one) crosses height y */
function supBackZ(y: number): number {
  // back edge: from (a = 0, 4-1/4" back) to (a = 17-1/2", 3" back)
  const q0 = add2(PEAK, mul2(SUP_BACK, SUP_WIDE));
  const q1 = add2(add2(PEAK, mul2(SUP_UP, SUP_LEN)), mul2(SUP_BACK, SUP_NARROW));
  const t = (y - q0[1]) / (q1[1] - q0[1]);
  return q0[0] + t * (q1[0] - q0[0]);
}

/** The armrest runs along the support's outside face, its rear end flush with the support's back edge */
const ARM_MID_Y = ARM_Y + T / 2;
const ARM_REAR_Z = supBackZ(ARM_MID_Y);
const ARM_FRONT_Z = ARM_REAR_Z + ARM_LEN;
/** The leg top's front edge, 2" behind the armrest's front end */
const LEG_TOP_FRONT = ARM_FRONT_Z - ARM_OVERHANG;
const LEG_TOP_REAR = LEG_TOP_FRONT - LEG_FOOT;
const LEG_FOOT_REAR = LEG_TOP_REAR + LEG_SHIFT;

// Center the footprint on z = 0
const Z_MIN = Math.min(REAR_TOP[0], baseToSide([0, 2.5])[0]);
const Z_MAX = Math.max(LEG_FOOT_REAR + LEG_FOOT, FRONT_TOP[0], baseToSide([36, 0])[0]);
const ZC = (Z_MIN + Z_MAX) / 2;
const side = ([z, y]: V2, x: number): V3 => [x, y, z - ZC];

// ═══════════════════════════════════════════════════════════════════════════
// Parts
// ═══════════════════════════════════════════════════════════════════════════

const X: V3 = [1, 0, 0];
const NEG_X: V3 = [-1, 0, 0];
const dir = (d: V2): V3 => [0, d[1], d[0]];

function baseParts(): ChairPart[] {
  const ex = dir(baseToSide([1, 0]).map((n, i) => n - baseToSide([0, 0])[i]) as V2);
  const ey = dir(baseToSide([0, 1]).map((n, i) => n - baseToSide([0, 0])[i]) as V2);
  const o = baseToSide([0, 0]);
  return (
    [
      ["base-r", "Base (right)", HALF_OUT],
      ["base-l", "Base (left)", -HALF_IN],
    ] as const
  ).map(([id, name, x]) => ({
    id,
    mark: "A" as const,
    name,
    stock: "2×8" as const,
    outline: BASE_OUTLINE,
    thick: T,
    grain: [1, 0] as V2,
    matrix: basis(ex, ey, NEG_X, side(o, x)),
    explode: [x > 0 ? 10 : -10, 6, 0] as V3,
    cut: `38" × 7-1/2" 2×8, angled both ends`,
  }));
}

function supportParts(): ChairPart[] {
  // u up the support from its wide (bottom) end, v back from its straight edge
  const outline: V2[] = [
    [0, 0],
    [SUP_LEN, 0],
    [SUP_LEN, SUP_NARROW],
    [0, SUP_WIDE],
  ];
  return (
    [
      ["support-r", "Back support (right)", HALF_OUT],
      ["support-l", "Back support (left)", -HALF_IN],
    ] as const
  ).map(([id, name, x]) => ({
    id,
    mark: "C" as const,
    name,
    stock: "2×6" as const,
    outline,
    thick: T,
    grain: [1, 0] as V2,
    matrix: basis(dir(SUP_UP), dir(SUP_BACK), NEG_X, side(PEAK, x)),
    explode: [0, 9, -7] as V3,
    cut: `17-1/2" 2×6, tapered 4-1/4" to 3"`,
  }));
}

/** Slat positions along their run, from the start: 1/4" spacer between */
function slatStarts(first: number): number[] {
  return [0, 1, 2].map((i) => first + i * (SLAT_W + GAP));
}

function backSlatParts(): ChairPart[] {
  // Front face flush with the supports' front edges; u across, v up the back,
  // w from the slat's back face forward
  const fwd: V2 = REAR_SLOPE;
  return slatStarts(0).map((a, i) => {
    const o = add2(add2(PEAK, mul2(SUP_UP, a)), mul2(SUP_BACK, T));
    return {
      id: `back-slat-${i + 1}`,
      mark: "E" as const,
      name: `Back slat ${i + 1}`,
      stock: "2×6" as const,
      outline: [
        [0, 0],
        [SLAT_LEN, 0],
        [SLAT_LEN, SLAT_W],
        [0, SLAT_W],
      ] as V2[],
      thick: T,
      grain: [1, 0] as V2,
      matrix: basis(X, dir(SUP_UP), dir(fwd), side(o, -HALF_IN)),
      explode: r3([0, 2, 0].map((n, k) => n + dir(fwd)[k] * 16) as V3),
      cut: `23-1/4" × 5-1/2" 2×6, square ends`,
    };
  });
}

function seatSlatParts(): ChairPart[] {
  // Top faces flush with the bases' top edge, starting 1/4" in front of the peak
  return slatStarts(GAP).map((s, i) => {
    const o = add2(PEAK, mul2(SEAT_FWD, s));
    return {
      id: `seat-slat-${i + 1}`,
      mark: "F" as const,
      name: `Seat slat ${i + 1}`,
      stock: "2×6" as const,
      outline: [
        [0, 0],
        [SLAT_LEN, 0],
        [SLAT_LEN, SLAT_W],
        [0, SLAT_W],
      ] as V2[],
      thick: T,
      grain: [1, 0] as V2,
      matrix: basis(X, dir(SEAT_FWD), dir(SEAT_DOWN), side(o, -HALF_IN)),
      explode: [0, 14, 0] as V3,
      cut: `23-1/4" × 5-1/2" 2×6, square ends`,
    };
  });
}

/** Leg outline in the side view (z, y), relative to its rear foot corner */
const LEG_OUTLINE: V2[] = [
  [0, 0],
  [LEG_FOOT, 0],
  [LEG_FOOT - LEG_SHIFT, LEG_H],
  [-LEG_SHIFT, LEG_H],
].map(([a, b]) => [round(a), round(b)]);

function legParts(): ChairPart[] {
  const grain = norm2([-LEG_SHIFT, LEG_H]);
  return (
    [
      ["leg-r", "Leg (right)", HALF_OUT + T],
      ["leg-l", "Leg (left)", -HALF_OUT],
    ] as const
  ).map(([id, name, x]) => ({
    id,
    mark: "B" as const,
    name,
    stock: "2×6" as const,
    outline: LEG_OUTLINE,
    thick: T,
    grain: [round(grain[0]), round(grain[1])] as V2,
    matrix: basis([0, 0, 1], [0, 1, 0], NEG_X, side([LEG_FOOT_REAR, 0], x)),
    explode: [x > 0 ? 12 : -12, 0, 4] as V3,
    cut: `20-1/4" 2×6, ends cut parallel 1-3/8" in`,
  }));
}

/** Armrest outline: u back from the front end, v out from the inside edge */
const ARM_OUTLINE: V2[] = [
  // inside edge, rounded front corner
  ...arc([ARM_R, ARM_R], ARM_R, Math.PI, 1.5 * Math.PI),
  [ARM_LEN, 0],
  [ARM_LEN, ARM_REAR_W],
  [ARM_TAPER_AT, ARM_W],
  ...arc([ARM_R, ARM_W - ARM_R], ARM_R, 0.5 * Math.PI, Math.PI),
];

/** The armrest's width at u inches back from its front end */
function armWidthAt(u: number): number {
  if (u <= ARM_TAPER_AT) return ARM_W;
  return ARM_W - ((u - ARM_TAPER_AT) / (ARM_LEN - ARM_TAPER_AT)) * (ARM_W - ARM_REAR_W);
}

/** The lag goes in halfway across the support, where the armrest crosses it */
const LAG_Z = (supFrontZ(ARM_MID_Y) + supBackZ(ARM_MID_Y)) / 2;

function armParts(): ChairPart[] {
  // Right: u toward the rear (-z), v outward (+x), w down from the top
  // Left: v outward (-x), so w points up from the underside
  const topY = ARM_Y + T;
  return [
    {
      id: "arm-r",
      name: "Armrest (right)",
      matrix: basis([0, 0, -1], X, [0, -1, 0], side([ARM_FRONT_Z, topY], HALF_OUT)),
    },
    {
      id: "arm-l",
      name: "Armrest (left)",
      matrix: basis([0, 0, -1], NEG_X, [0, 1, 0], side([ARM_FRONT_Z, ARM_Y], -HALF_OUT)),
    },
  ].map((p) => ({
    ...p,
    mark: "D" as const,
    stock: "2×6" as const,
    outline: ARM_OUTLINE,
    thick: T,
    grain: [1, 0] as V2,
    explode: [0, 12, 0] as V3,
    cut: `24-1/4" 2×6 ripped to 4", tapered, 1" round front`,
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// Screws
// ═══════════════════════════════════════════════════════════════════════════

const LABELS: Record<ScrewKind, { len: number; label: string }> = {
  pocket: { len: 2.5, label: '2-1/2" exterior pocket-hole screw' },
  deck2: { len: 2, label: '2" exterior deck screw' },
  deck3: { len: 3, label: '3" exterior deck screw' },
  lag: { len: LAG_LEN, label: '3-1/2" lag screw' },
};

/** Pocket screws leave the face at 15° */
const POCKET = (15 * Math.PI) / 180;

function screw(kind: ScrewKind, pos: V3, d: V3): ChairScrew {
  return { pos: r3(pos), dir: r3(norm3(d)), len: LABELS[kind].len, kind, label: LABELS[kind].label };
}

interface ScrewGroups {
  supports: number[];
  backSlats: number[];
  seatSlats: number[];
  legs: number[];
  arms: number[];
}

function buildScrews(): { screws: ChairScrew[]; groups: ScrewGroups } {
  const screws: ChairScrew[] = [];
  const push = (s: ChairScrew) => screws.push(s) - 1;
  const groups: ScrewGroups = { supports: [], backSlats: [], seatSlats: [], legs: [], arms: [] };
  const c = Math.cos(POCKET);
  const s = Math.sin(POCKET);

  for (const sgn of [1, -1]) {
    const inX = sgn * (HALF_IN - 0.05); // just inside the inner face
    const out: V3 = [sgn, 0, 0];

    // Support → base: 3 pocket screws from the inside face, down into the base
    for (const b of [0.8, 2.1, 3.4]) {
      const p = add2(add2(PEAK, mul2(SUP_UP, 1.6)), mul2(SUP_BACK, b));
      const d = dir(mul2(SUP_UP, -c)).map((n, k) => n + out[k] * s) as V3;
      groups.supports.push(push(screw("pocket", side(p, inX), d)));
    }

    // Back slats → supports: 2 per end, from the back face, out into the support
    for (const a0 of slatStarts(0)) {
      for (const a of [a0 + 1.4, a0 + SLAT_W - 1.4]) {
        const p = add2(add2(PEAK, mul2(SUP_UP, a)), mul2(SUP_BACK, T));
        const d = out.map((n, k) => n * c + dir(REAR_SLOPE)[k] * s) as V3;
        groups.backSlats.push(push(screw("pocket", side(p, sgn * (HALF_IN - 1.6)), d)));
      }
    }

    // Seat slats → bases: 2 per end, from the underside, out into the base
    for (const s0 of slatStarts(GAP)) {
      for (const f of [s0 + 1.4, s0 + SLAT_W - 1.4]) {
        const p = add2(add2(PEAK, mul2(SEAT_FWD, f)), mul2(SEAT_DOWN, T));
        const d = out.map((n, k) => n * c - dir(SEAT_DOWN)[k] * s) as V3;
        groups.seatSlats.push(push(screw("pocket", side(p, sgn * (HALF_IN - 1.6)), d)));
      }
    }

    // Legs → bases: 4 deck screws through the leg's outside face, where the
    // leg covers the base (behind the base's front end, above its bottom edge)
    const legOut = sgn * (HALF_OUT + T);
    for (const y of [11.4, 13.2]) {
      const zRear = LEG_FOOT_REAR - (y / LEG_H) * LEG_SHIFT;
      for (const off of [1.0, 2.6]) {
        const z = zRear + off;
        groups.legs.push(push(screw("deck2", side([z, y], legOut), [-sgn, 0, 0])));
      }
    }

    // Armrests → legs: 3 deck screws down into the leg top
    const legMid = sgn * (HALF_OUT + T / 2);
    for (const f of [0.22, 0.5, 0.78]) {
      const z = LEG_TOP_REAR + LEG_FOOT * f;
      groups.arms.push(push(screw("deck3", side([z, ARM_Y + T], legMid), [0, -1, 0])));
    }
    // Armrest → back support: a lag through the armrest's outside edge, into
    // the support's flat face, where the two cross
    const lagZ = LAG_Z;
    const lagX = sgn * (HALF_OUT + armWidthAt(ARM_FRONT_Z - lagZ));
    groups.arms.push(push(screw("lag", side([lagZ, ARM_MID_Y], lagX), [-sgn, 0, 0])));
  }
  return { screws, groups };
}

// ═══════════════════════════════════════════════════════════════════════════
// Cut plans (board coordinates: u along the length, v up from the bottom edge)
// ═══════════════════════════════════════════════════════════════════════════

function cutPlans(): ChairCutPlan[] {
  const base: ChairCutPlan = {
    mark: "A",
    name: "Base",
    qty: 2,
    stock: "2×8",
    blank: { len: BASE_LEN, width: BASE_W },
    rip: null,
    outline: BASE_OUTLINE,
    waste: [
      [
        [0, 4],
        [0, 7.5],
        [19.5, 7.5],
      ],
      [
        [19.5, 7.5],
        [38, 7.5],
        [38, 4],
      ],
      [
        [36, 0],
        [38, 0],
        [38, 4],
      ],
      [
        [0, 0],
        [6.5, 0],
        [0, 2.5],
      ],
    ],
    marks: [
      { at: [19.5, 7.5], label: `19-1/2" from the rear end` },
      { at: [0, 4], label: `3-1/2" down` },
      { at: [0, 2.5], label: `5" down` },
      { at: [6.5, 0], label: `6-1/2" in` },
      { at: [36, 0], label: `2" in` },
      { at: [38, 4], label: `3-1/2" down` },
    ],
    lines: [
      [
        [0, 4],
        [19.5, 7.5],
      ],
      [
        [19.5, 7.5],
        [38, 4],
      ],
      [
        [38, 4],
        [36, 0],
      ],
      [
        [6.5, 0],
        [0, 2.5],
      ],
    ],
    holes: [],
    howTo: [
      `Cut a 2×8 to 38". The left end is the rear of the chair.`,
      `On the top edge, mark 19-1/2" from the rear end. That's the peak.`,
      `On the rear end, mark 3-1/2" and 5" down from the top edge. On the front end, mark 3-1/2" down.`,
      `On the bottom edge, mark 6-1/2" in from the rear end and 2" in from the front end.`,
      `Connect the marks: rear 3-1/2" to the peak, the peak to front 3-1/2", front 3-1/2" to the 2" mark, and the 6-1/2" mark to rear 5". Cut on the lines.`,
      `Trace the first base onto the second 38" blank and cut it the same way.`,
    ],
  };

  const leg: ChairCutPlan = {
    mark: "B",
    name: "Leg",
    qty: 2,
    stock: "2×6",
    blank: { len: LEG_LEN, width: SLAT_W },
    rip: null,
    outline: [
      [0, 0],
      [LEG_LEN - LEG_OFF, 0],
      [LEG_LEN, SLAT_W],
      [LEG_OFF, SLAT_W],
    ],
    waste: [
      [
        [0, 0],
        [LEG_OFF, SLAT_W],
        [0, SLAT_W],
      ],
      [
        [LEG_LEN - LEG_OFF, 0],
        [LEG_LEN, 0],
        [LEG_LEN, SLAT_W],
      ],
    ],
    marks: [
      { at: [LEG_OFF, SLAT_W], label: `1-3/8" in` },
      { at: [LEG_LEN - LEG_OFF, 0], label: `1-3/8" in` },
    ],
    lines: [
      [
        [0, 0],
        [LEG_OFF, SLAT_W],
      ],
      [
        [LEG_LEN - LEG_OFF, 0],
        [LEG_LEN, SLAT_W],
      ],
    ],
    holes: [],
    howTo: [
      `Cut a 2×6 to 20-1/4".`,
      `On the top edge, mark 1-3/8" in from the left end. On the bottom edge, mark 1-3/8" in from the right end.`,
      `Cut from each mark to the nearest opposite corner. The two end cuts are parallel, about 14°.`,
      `Cut the second leg the same way. The legs are identical.`,
    ],
  };

  const support: ChairCutPlan = {
    mark: "C",
    name: "Back support",
    qty: 2,
    stock: "2×6",
    blank: { len: SUP_LEN, width: SLAT_W },
    rip: null,
    outline: [
      [0, SLAT_W - SUP_NARROW],
      [0, SLAT_W],
      [SUP_LEN, SLAT_W],
      [SUP_LEN, SLAT_W - SUP_WIDE],
    ],
    waste: [
      [
        [0, 0],
        [SUP_LEN, 0],
        [SUP_LEN, SLAT_W - SUP_WIDE],
        [0, SLAT_W - SUP_NARROW],
      ],
    ],
    marks: [
      { at: [0, SLAT_W - SUP_NARROW], label: `3" down` },
      { at: [SUP_LEN, SLAT_W - SUP_WIDE], label: `4-1/4" down` },
    ],
    lines: [
      [
        [0, SLAT_W - SUP_NARROW],
        [SUP_LEN, SLAT_W - SUP_WIDE],
      ],
    ],
    holes: [0.8, 2.1, 3.4].map((b) => ({ at: [SUP_LEN - 1.0, SLAT_W - b] as V2, kind: "pocket" as const })),
    howTo: [
      `Cut a 2×6 to 17-1/2". The top edge stays straight: it's the front edge of the support.`,
      `Mark 3" down from the top edge on the left end and 4-1/4" down on the right end.`,
      `Cut the straight line between the marks (a circular saw with a straightedge, or a taper jig on the table saw).`,
      `The wide end (4-1/4") is the bottom. Drill 3 pocket holes in it on the face that will be on the inside of the chair.`,
      `Cut the second support the same way, then drill its pocket holes on the opposite face, so the pair is a mirror image.`,
    ],
  };

  const armOutline: V2[] = ARM_OUTLINE.map(([u, v]) => [u, round(ARM_W - v)]);
  const arm: ChairCutPlan = {
    mark: "D",
    name: "Armrest",
    qty: 2,
    stock: "2×6",
    blank: { len: ARM_LEN, width: ARM_W },
    rip: ARM_W,
    outline: armOutline.reverse(),
    waste: [
      [
        [ARM_TAPER_AT, 0],
        [ARM_LEN, 0],
        [ARM_LEN, ARM_W - ARM_REAR_W],
      ],
      [
        [0, ARM_W],
        [0, ARM_W - ARM_R],
        ...arc([ARM_R, ARM_W - ARM_R], ARM_R, Math.PI, 0.5 * Math.PI, 4).slice(1, -1),
        [ARM_R, ARM_W],
      ],
      [
        [0, 0],
        [ARM_R, 0],
        ...arc([ARM_R, ARM_R], ARM_R, 1.5 * Math.PI, Math.PI, 4).slice(1, -1),
        [0, ARM_R],
      ],
    ],
    marks: [
      { at: [ARM_TAPER_AT, 0], label: `14-1/2" from the front` },
      { at: [ARM_LEN, ARM_W - ARM_REAR_W], label: `2-3/8" wide` },
      { at: [0, ARM_W - ARM_R], label: `1" radius` },
    ],
    lines: [
      [
        [ARM_TAPER_AT, 0],
        [ARM_LEN, ARM_W - ARM_REAR_W],
      ],
    ],
    holes: [0.22, 0.5, 0.78].map((f) => ({
      at: [round(ARM_OVERHANG + LEG_FOOT * (1 - f)), round(ARM_W - T / 2)] as V2,
      kind: "pilot" as const,
    })),
    howTo: [
      `Rip a 2×6 to 4" wide and cut it to 24-1/4". The top edge is the inside edge (next to the seat); the left end is the front.`,
      `On the bottom (outside) edge, mark 14-1/2" from the front. On the rear end, mark 2-3/8" down from the top edge.`,
      `Cut the taper from mark to mark.`,
      `Round both front corners to a 1" radius: trace a 2" washer or a lid, then cut with a jigsaw and sand smooth.`,
      `Drill and countersink 3 pilot holes 3/4" from the inside edge, in a line over where the leg will sit (2-1/2" to 6-1/2" from the front).`,
      `Drill a pilot hole through the outside edge near the back, where the armrest will cross the back support, for the lag screw.`,
      `Make the second armrest as a mirror image (taper on its outside edge too).`,
    ],
  };

  const slat: ChairCutPlan = {
    mark: "E",
    name: "Seat and back slat",
    qty: 6,
    stock: "2×6",
    blank: { len: SLAT_LEN, width: SLAT_W },
    rip: null,
    outline: [
      [0, 0],
      [SLAT_LEN, 0],
      [SLAT_LEN, SLAT_W],
      [0, SLAT_W],
    ],
    waste: [],
    marks: [{ at: [SLAT_LEN, SLAT_W], label: `23-1/4"` }],
    lines: [],
    holes: [1.4, SLAT_W - 1.4].flatMap((v) => [
      { at: [1.0, v] as V2, kind: "pocket" as const },
      { at: [SLAT_LEN - 1.0, v] as V2, kind: "pocket" as const },
    ]),
    howTo: [
      `Cut six 2×6 pieces to 23-1/4", square ends. Clamp a stop block to the miter saw so all six match.`,
      `Pick the worse-looking face of each slat: that's the back. Draw an arrow on it.`,
      `Set the pocket-hole jig for 1-1/2" material. Drill 2 pocket holes at each end of every slat, on the marked face.`,
    ],
  };
  return [base, leg, support, arm, slat];
}

// ═══════════════════════════════════════════════════════════════════════════
// Cut list, boards, shopping
// ═══════════════════════════════════════════════════════════════════════════

const CUT_LIST: CutListRow[] = [
  { mark: "A", name: "Base", qty: 2, stock: "2×8", size: `38" × 7-1/2"`, notes: "Angled both ends and the top edge peaks (see A)" },
  { mark: "B", name: "Leg", qty: 2, stock: "2×6", size: `20-1/4" × 5-1/2"`, notes: "Ends cut parallel, 1-3/8\" in (see B)" },
  { mark: "C", name: "Back support", qty: 2, stock: "2×6", size: `17-1/2" × 5-1/2"`, notes: "Taper 4-1/4\" to 3\" (see C); mirror pair" },
  { mark: "D", name: "Armrest", qty: 2, stock: "2×6", size: `24-1/4" × 4"`, notes: "Rip to 4\", taper, 1\" round front (see D); mirror pair" },
  { mark: "E", name: "Back slat", qty: 3, stock: "2×6", size: `23-1/4" × 5-1/2"`, notes: "Square ends, 2 pocket holes each end" },
  { mark: "F", name: "Seat slat", qty: 3, stock: "2×6", size: `23-1/4" × 5-1/2"`, notes: "Square ends, 2 pocket holes each end" },
];

const BOARDS: BoardLayout[] = [
  { stock: "2×8 × 8'", len: 96, pieces: [{ mark: "A", name: "Base", len: 38 }, { mark: "A", name: "Base", len: 38 }] },
  { stock: "2×6 × 8'", len: 96, pieces: [0, 1, 2].map(() => ({ mark: "E" as const, name: "Slat", len: SLAT_LEN })) },
  { stock: "2×6 × 8'", len: 96, pieces: [0, 1, 2].map(() => ({ mark: "F" as const, name: "Slat", len: SLAT_LEN })) },
  {
    stock: "2×6 × 8'",
    len: 96,
    pieces: [
      { mark: "B", name: "Leg", len: LEG_LEN },
      { mark: "B", name: "Leg", len: LEG_LEN },
      { mark: "C", name: "Back support", len: SUP_LEN },
      { mark: "C", name: "Back support", len: SUP_LEN },
    ],
  },
  { stock: "2×6 × 8'", len: 96, pieces: [{ mark: "D", name: "Armrest", len: ARM_LEN }, { mark: "D", name: "Armrest", len: ARM_LEN }] },
];

// ═══════════════════════════════════════════════════════════════════════════
// Steps
// ═══════════════════════════════════════════════════════════════════════════

const FRONT_RIGHT: V3 = [1.1, 0.75, 1.25];

function steps(g: ScrewGroups): ChairStep[] {
  return [
    {
      id: "overview",
      kind: "overview",
      title: "Low Boy Adirondack Chair",
      summary: "Five 2×6s, one 2×8 and an afternoon. Spin it, zoom in, tap any piece.",
      instructions: [
        "This guide walks you through every cut and every screw, one step at a time.",
        "Cut all the pieces first (steps 1–5), then assemble (steps 6–10), then sand and finish.",
        "Tap any piece in 3D to see what it is and how it's cut.",
      ],
      tools: ["Miter saw", "Circular saw or table saw", "Jigsaw", "Drill/driver", "Pocket-hole jig", "Clamps", "1/4\" spacer", "Speed square", "Tape measure"],
      materials: ["5 × 2×6 × 8'", "1 × 2×8 × 8'"],
      adds: [],
      screws: [],
      view: [1.2, 0.6, 1.4],
    },
    {
      id: "cut-bases",
      kind: "cut",
      title: "Cut the two bases",
      summary: "Two 38\" 2×8s with angled ends and a peak 19-1/2\" from the rear.",
      instructions: cutPlans()[0].howTo,
      tools: ["Miter saw", "Circular saw or jigsaw", "Speed square", "Tape measure", "Pencil"],
      materials: ["1 × 2×8 × 8'"],
      proTip: "Cut one base, check it against the marks, then trace it to make the second. The pair will match exactly.",
      adds: [],
      screws: [],
      cut: "A",
      view: [0, 4, 1.2],
    },
    {
      id: "cut-legs",
      kind: "cut",
      title: "Cut the two legs",
      summary: "20-1/4\" 2×6s with parallel end cuts, 1-3/8\" in.",
      instructions: cutPlans()[1].howTo,
      tools: ["Miter saw", "Speed square", "Tape measure"],
      materials: ["2×6 (shared with the back supports)"],
      adds: [],
      screws: [],
      cut: "B",
      view: [0, 4, 1.2],
    },
    {
      id: "cut-supports",
      kind: "cut",
      title: "Cut the back supports",
      summary: "17-1/2\" 2×6s, tapered from 4-1/4\" to 3\". Drill the pocket holes.",
      instructions: cutPlans()[2].howTo,
      tools: ["Miter saw", "Circular saw and straightedge, or a table saw taper jig", "Pocket-hole jig"],
      materials: ["2×6 (shared with the legs)"],
      proTip: "Lay both supports side by side and mark which face is the inside before drilling. They're a mirror pair.",
      adds: [],
      screws: [],
      cut: "C",
      view: [0, 4, 1.2],
    },
    {
      id: "cut-arms",
      kind: "cut",
      title: "Cut and shape the armrests",
      summary: "Rip to 4\", taper the back, round the front corners, drill pilot holes.",
      instructions: cutPlans()[3].howTo,
      tools: ["Table saw or circular saw", "Jigsaw", "Drill with a countersink bit", "Sander"],
      materials: ["1 × 2×6 × 8'"],
      adds: [],
      screws: [],
      cut: "D",
      view: [0, 4, 1.2],
    },
    {
      id: "cut-slats",
      kind: "cut",
      title: "Cut the six slats",
      summary: "Six 23-1/4\" 2×6s with 2 pocket holes at each end.",
      instructions: cutPlans()[4].howTo,
      tools: ["Miter saw", "Stop block", "Pocket-hole jig"],
      materials: ["2 × 2×6 × 8'"],
      proTip: "Seal the cut ends and the pocket holes with your finish now. End grain soaks up water first.",
      adds: [],
      screws: [],
      cut: "E",
      view: [0, 4, 1.2],
    },
    {
      id: "supports",
      kind: "assemble",
      title: "Attach the back supports to the bases",
      summary: "Glue and 3 pocket screws each, front edge at the peak.",
      instructions: [
        "Lay a base on its side, inside face up.",
        "Spread Titebond III on the wide end of a back support. Stand it on the base's rear slope with its straight edge facing the front and its front corner right at the peak.",
        "Clamp it and drive 3 × 2-1/2\" pocket screws from the inside face down into the base.",
        "Build the other side as a mirror image: the pocket holes face the inside of the chair on both.",
      ],
      tools: ["Drill/driver", "Clamps"],
      materials: ["6 × 2-1/2\" pocket-hole screws", "Titebond III"],
      proTip: "Hold the two assemblies together before the glue sets: they should look like a left and a right, pocket holes facing each other.",
      adds: ["support-r", "support-l"],
      screws: g.supports,
      view: [-1.3, 0.8, 0.9],
    },
    {
      id: "back-slats",
      kind: "assemble",
      title: "Install the back slats",
      summary: "Three slats across the supports, 1/4\" gaps.",
      instructions: [
        "Stand the two base assemblies up, 23-1/4\" apart.",
        "Set the bottom back slat on the supports' front edges, flush with them, right at the peak. Glue and drive 2-1/2\" pocket screws at both ends.",
        "Put the 1/4\" spacer on top of it, set the next slat, glue and screw. Repeat for the top slat.",
      ],
      tools: ["Drill/driver", "1/4\" spacer", "Clamps"],
      materials: ["3 back slats", "12 × 2-1/2\" pocket-hole screws", "Titebond III"],
      proTip: "Keep the spacer in for every slat, even the last one. Even gaps make the chair look pro.",
      adds: ["back-slat-1", "back-slat-2", "back-slat-3"],
      screws: g.backSlats,
      view: [0.9, 0.9, 1.5],
    },
    {
      id: "seat-slats",
      kind: "assemble",
      title: "Install the seat slats",
      summary: "Three slats flush with the bases' top edge, 1/4\" gaps.",
      instructions: [
        "Flip the chair upside down so the bases' top edges sit flat on the bench.",
        "Start at the back: set the first seat slat 1/4\" in front of the bottom back slat, flush with the bases' top edge. Glue and drive 2-1/2\" pocket screws.",
        "Work forward with the 1/4\" spacer between slats.",
        "Flip the chair back over and check the slats before the glue sets.",
      ],
      tools: ["Drill/driver", "1/4\" spacer", "Clamps"],
      materials: ["3 seat slats", "12 × 2-1/2\" pocket-hole screws", "Titebond III"],
      adds: ["seat-slat-1", "seat-slat-2", "seat-slat-3"],
      screws: g.seatSlats,
      view: [1.0, 1.3, 1.3],
    },
    {
      id: "legs",
      kind: "assemble",
      title: "Attach the legs",
      summary: "Outside the bases, near the front, feet flat on the ground.",
      instructions: [
        "Set the chair on a flat floor so it leans back on the rear cut of the bases.",
        "Hold a leg against the outside of a base near the front, its foot flat on the floor and its top leaning back. The base's front end runs on past the leg. Check the leg's top is level too.",
        "Pre-drill, glue, and drive 4 × 2\" deck screws through the leg into the base.",
        "Repeat on the other side so both leg tops are the same height.",
      ],
      tools: ["Drill/driver", "Countersink bit", "Clamps", "Level"],
      materials: ["2 legs", "8 × 2\" deck screws", "Titebond III"],
      proTip: "Clamp a scrap across both leg tops while you screw: the armrests sit on them, so they have to match.",
      adds: ["leg-r", "leg-l"],
      screws: g.legs,
      view: [1.5, 0.55, 0.7],
    },
    {
      id: "arms",
      kind: "assemble",
      title: "Add the armrests",
      summary: "On the leg tops, along the back supports, lagged to them.",
      instructions: [
        "Set an armrest on the leg top with its front end 2\" past the front of the leg. Its inside edge runs along the outside face of the back support, and its rear end lines up with the support's back edge.",
        "Glue, then drive 3 × 3\" deck screws through the pilot holes into the leg.",
        "Drive a 3-1/2\" lag screw through the armrest's outside edge into the back support, where they cross.",
        "Repeat on the other side.",
      ],
      tools: ["Drill/driver", "Socket for the lag", "Clamps"],
      materials: ["2 armrests", "6 × 3\" deck screws", "2 × 3-1/2\" lag screws", "Titebond III"],
      adds: ["arm-r", "arm-l"],
      screws: g.arms,
      view: [1.2, 1.2, 1.2],
    },
    {
      id: "finish",
      kind: "finish",
      title: "Sand and finish",
      summary: "80 → 120 → 180 grit, then an exterior finish.",
      instructions: [
        "Sand everything with 80 grit to take off mill marks and break the sharp edges.",
        "Go over it with 120 grit, then 180 on the armrests and seat where skin touches.",
        "Finish with exterior deck oil, solid stain, exterior paint over primer, or spar varnish. Reapply every 1–3 years depending on the finish.",
      ],
      tools: ["Random orbit sander", "80, 120, 180 grit", "Brush or rag"],
      materials: ["Exterior finish"],
      proTip: "Near the coast or in a wet climate, use stainless or hot-dipped galvanized screws throughout.",
      adds: [],
      screws: [],
      view: [1.3, 0.55, 1.5],
    },
  ];
}

// ═══════════════════════════════════════════════════════════════════════════

let cached: ChairModel | null = null;

/** The Low Boy Adirondack Chair, worked out once */
export function lowBoyChair(): ChairModel {
  if (cached) return cached;
  const { screws, groups } = buildScrews();
  const parts = [...baseParts(), ...supportParts(), ...backSlatParts(), ...seatSlatParts(), ...legParts(), ...armParts()];
  const supTop = add2(PEAK, mul2(SUP_UP, SUP_LEN));
  cached = {
    v: 1,
    name: "Low Boy Adirondack Chair",
    dims: {
      width: round(2 * (HALF_OUT + ARM_W)),
      depth: round(Z_MAX - Z_MIN),
      height: round(supTop[1]),
    },
    parts,
    screws,
    cuts: cutPlans(),
    cutList: CUT_LIST,
    boards: BOARDS,
    shopping: {
      lumber: [
        { qty: 5, item: "2×6 × 8'" },
        { qty: 1, item: "2×8 × 8'" },
      ],
      hardware: [
        { qty: "30", item: `2-1/2" exterior pocket-hole screws` },
        { qty: "8", item: `2" exterior deck screws` },
        { qty: "6", item: `3" exterior deck screws` },
        { qty: "2", item: `3-1/2" lag screws` },
        { qty: "1", item: "Titebond III (or other waterproof wood glue)" },
      ],
      tools: ["Miter saw", "Table saw or circular saw", "Jigsaw", "Drill/driver", "Pocket-hole jig", "Clamps (2+)", "1/4\" spacer block", "Speed square", "Tape measure and pencil", "Sander"],
    },
    steps: steps(groups),
    notes: [],
  };
  return cached;
}

/** Exposed for tests */
export const LOW_BOY_GEOMETRY = {
  TILT,
  PEAK,
  SEAT_FWD,
  SUP_UP,
  LEG_LEAN,
  LEG_H,
  ARM_Y,
  LAG_Z: LAG_Z - ZC,
  HALF_IN,
  HALF_OUT,
  ZC,
};
