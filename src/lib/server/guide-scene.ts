import "server-only";

// ═══════════════════════════════════════════════════════════════════════════
// GUIDE SCENE BUILDER — server only
//
// Turns one module type of a purchased plan into the finished 3D build guide
// (lib/guide-scene.ts): every board, caster and screw with its position,
// the step text and materials, what each step shows and how parts move.
// The browser draws it as given; none of the rules below ship to it.
//
// Units are inches; x = left→right, y = up, z = front→back (z=0 is the front
// face). Positions match the frame laid out by the guide's renderer.
// ═══════════════════════════════════════════════════════════════════════════

import { toFraction } from "@/lib/utils";
import { railCenterFromBottom, railTopFromBottom } from "@/lib/rails2x4";
import { MINI, miniDepth, miniOpening, miniPlateLength, miniRailTops, miniUpright } from "@/lib/mini-rack";
import {
  RAILS_2X4,
  braceLayout2x4,
  computeMaterials,
  getStepsForConfig,
  rails2x4Geometry,
  resolveTokens,
  upright2x4,
  type BuildConfig,
  type RailStyle,
} from "@/components/visualizer/assemblySteps";
import type { AnimChannel, GuideScene, GuideStep, ScenePart, SceneScrew, SceneScrewSet, V3 } from "@/lib/guide-scene";

/** "MINI" = Mini Tote Rack (HDX 6.5 qt, 2×3 frame, 1-1/4" plywood rails) */
export type GuideToteType = "HDX" | "GM" | "MINI";

const POST_W = 1.5;
const POST_D = 3.5;
const RAIL_THICKNESS = 0.75;
const RAIL_HEIGHT = 1.875;
const BIN_LIP_WIDTH = 1.0;
const BIN_GAP = 0.25;
const PLATE_H = 1.5;
const RACK_DEPTH = 30;
const PLY_TOP_H = 0.75;
const TOTE_FULL_W_HDX = 19.75;
const TOTE_FULL_W_GM = 20.75;
/** Floor to caster mounting-plate top (IndustrialCaster) */
const CASTER_HEIGHT = 5.9;

/** Rail screws: inches in from the rail end (= the upright's outside face). Text: assemblySteps.ts */
const RAIL_SCREW_INSET = 1;
const RAIL_SCREW_INSET_MINI = 0.75;

// Exploded-view offsets
const EXP_POST_X = 6;
const EXP_RAIL_X = 10;
const EXP_BOTTOM_PLATE_Y = -8;
const EXP_TOP_PLATE_Y = 8;
const EXP_CASTER_Y = -10;
const EXP_PLY_TOP_Y = 12;

/** Steps where the unit lies on its front */
const LAID_STEPS = new Set(["attach-bottom-plates", "attach-top-plates", "install-back-supports", "attach-casters", "attach-top"]);

function getBayWidth(toteType: GuideToteType): number {
  const toteW = toteType === "HDX" ? TOTE_FULL_W_HDX : TOTE_FULL_W_GM;
  return toteW - 2 * BIN_LIP_WIDTH + 2 * BIN_GAP;
}

function getPostX(i: number, bayW: number): number {
  return i * (bayW + POST_W) + POST_W / 2;
}

/** Frame dimensions for either rail style (inches). */
export interface FrameGeometry {
  bayW: number;
  totalW: number;
  /** Structural plate length */
  plateLen: number;
  /** Rail CENTER heights above the bottom of the upright */
  railCenters: number[];
  postH: number;
  /** Bottom plate + upright + top plate */
  frameH: number;
  /** Rail thickness off the upright face × rail height */
  railW: number;
  railH: number;
  /** Front to back = rail length */
  depth: number;
  /** Upright and plate depth front to back: 3-1/2" (2×4), 2-1/2" (mini 2×3) */
  postD: number;
}

export function frameGeometry(cols: number, rows: number, toteType: GuideToteType, rails: RailStyle, sideways = false): FrameGeometry {
  if (toteType === "MINI") {
    // Mini Tote Rack: 2×3 frame, plywood strips ripped to 1-1/4", rails by top edge
    const bayW = miniOpening(sideways);
    const postH = miniUpright(rows);
    return {
      bayW,
      totalW: miniPlateLength(cols, sideways),
      plateLen: miniPlateLength(cols, sideways),
      railCenters: miniRailTops(rows).map((t) => t - MINI.railH / 2),
      postH,
      frameH: PLATE_H + postH + PLATE_H,
      railW: MINI.railT,
      railH: MINI.railH,
      depth: miniDepth(sideways),
      postD: MINI.postD,
    };
  }
  if (rails === "2x4") {
    // Ripped 2×4 rails: universal 21" bays; sideways bays follow the tote brand (@/lib/rails2x4)
    const geo = rails2x4Geometry(sideways, toteType);
    const bayW = geo.opening;
    const totalW = cols * bayW + (cols + 1) * POST_W;
    const postH = upright2x4(rows);
    return {
      bayW,
      totalW,
      plateLen: totalW,
      railCenters: RAILS_2X4.positions.slice(0, Math.min(rows, RAILS_2X4.maxRows)),
      postH,
      frameH: PLATE_H + postH + PLATE_H,
      railW: RAILS_2X4.railW,
      railH: RAILS_2X4.railH,
      depth: geo.depth,
      postD: POST_D,
    };
  }
  const bayW = getBayWidth(toteType);
  // Correct structural plate length (uses actual tote opening, not visual bay width)
  const opening = toteType === "HDX" ? TOTE_FULL_W_HDX : TOTE_FULL_W_GM;
  // Plywood rails sit at the same TOP-edge heights as 2×4 rails (13", then
  // every 16" from the bottom of the upright); the center is only for drawing.
  const lastRailTop = railTopFromBottom(rows - 1);
  // Upright = top rail's top edge + 3" (unchanged: rows × 16", as buildEngine cuts them)
  const frameH = PLATE_H + lastRailTop + 3 + PLATE_H;
  return {
    bayW,
    totalW: cols * bayW + (cols + 1) * POST_W,
    plateLen: cols * opening + (cols + 1) * POST_W,
    railCenters: Array.from({ length: rows }, (_, r) => railCenterFromBottom(r, RAIL_HEIGHT)),
    postH: frameH - PLATE_H * 2,
    frameH,
    railW: RAIL_THICKNESS,
    railH: RAIL_HEIGHT,
    depth: RACK_DEPTH,
    postD: POST_D,
  };
}

export interface GuideSceneInput {
  cols: number;
  rows: number;
  toteType: GuideToteType;
  hasWheels: boolean;
  hasTop: boolean;
  sideways?: boolean;
  /** DIY plans use ripped 2×4 rails (minis are plywood whatever this says) */
  rails?: RailStyle;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const v = (x: number, y: number, z: number): V3 => [r3(x), r3(y), r3(z)];

/** The finished 3D guide for one module type. */
export function buildGuideScene(input: GuideSceneInput): GuideScene {
  const { cols, rows, toteType, hasTop } = input;
  const sideways = input.sideways ?? false;
  const rails: RailStyle = input.rails ?? "2x4";
  const isMini = toteType === "MINI";
  // Mini racks never roll (a 2×3 plate is narrower than a caster plate)
  const hasWheels = isMini ? false : input.hasWheels;
  const is2x4 = rails === "2x4" && !isMini;
  const stud = isMini ? "2×3" : "2×4";
  const { bayW, totalW, plateLen, railCenters, postH, frameH, railW, railH, depth, postD } = frameGeometry(
    cols,
    rows,
    toteType,
    rails,
    sideways,
  );
  const D = depth;
  const lift = hasWheels ? CASTER_HEIGHT : 0;
  const railLen = D;
  const railScrewLen = isMini ? MINI.railScrewLength : is2x4 ? 3.0 : 1.625;
  const railScrewLabel = isMini
    ? '#8 × 1-1/4" Star Drive — through plywood rail into 2×3 upright'
    : is2x4
      ? '#9 × 3" Star Drive — through 2×4 rail into upright'
      : '#9 × 1-5/8" Star Drive — through rail into post';
  const firstPostX = getPostX(0, bayW);
  const lastPostX = getPostX(cols, bayW);

  const parts: ScenePart[] = [];
  const sides: [number, string][] = [
    [postD / 2, "front"],
    [D - postD / 2, "back"],
  ];

  // ── Plates ──
  for (const [z, side] of sides) {
    parts.push({
      kind: "pine",
      group: "bottomPlates",
      ch: "bp",
      exp: [0, EXP_BOTTOM_PLATE_Y, 0],
      pos: v(totalW / 2, lift + PLATE_H / 2, z),
      size: v(totalW, PLATE_H, postD),
      label: `${stud} Bottom Plate (${side}) — ${toFraction(plateLen)}" long, cut from ${stud}×8' stock`,
    });
  }
  for (const [z, side] of sides) {
    parts.push({
      kind: "pine",
      group: "topPlates",
      ch: "tp",
      exp: [0, EXP_TOP_PLATE_Y, 0],
      pos: v(totalW / 2, lift + frameH - PLATE_H / 2, z),
      size: v(totalW, PLATE_H, postD),
      label: `${stud} Top Plate (${side}) — ${toFraction(plateLen)}" long, cut from ${stud}×8' stock`,
    });
  }

  // ── Plywood top ──
  if (hasTop) {
    parts.push({
      kind: "plytop",
      group: "plyTop",
      ch: "plyTop",
      exp: [0, EXP_PLY_TOP_Y, 0],
      pos: v(totalW / 2, lift + frameH + PLY_TOP_H / 2, D / 2),
      size: v(totalW, PLY_TOP_H, D),
      label: `3/4" Plywood Top — ${toFraction(plateLen)}" × 30", flush on top plates`,
    });
  }

  // ── Ladder frames: uprights + rails ──
  for (let i = 0; i <= cols; i++) {
    const px = getPostX(i, bayW);
    const expDir = i === 0 ? -1 : i === cols ? 1 : 0;
    for (const [z, side] of sides) {
      parts.push({
        kind: "pine",
        group: "posts",
        ch: "posts",
        exp: [EXP_POST_X * expDir, 0, 0],
        pos: v(px, lift + PLATE_H + postH / 2, z),
        size: v(POST_W, postH, postD),
        label: `${stud} Upright (${side}) — ${toFraction(postH)}" tall, ${postH >= 96 ? `full ${stud}×8', no cut` : `cut from ${stud}×8'`}`,
      });
    }
    // Rails on the upright's right face (into bay i) and left face (bay i-1)
    for (const face of [1, -1] as const) {
      if (face === 1 && i >= cols) continue;
      if (face === -1 && i <= 0) continue;
      for (const railFromBottom of railCenters) {
        const railTop = toFraction(railFromBottom + railH / 2);
        parts.push({
          kind: is2x4 ? "pine" : "plywood",
          group: "rails",
          ch: "rails",
          exp: [EXP_RAIL_X * face, 0, 0],
          pos: v(px + face * (POST_W / 2 + railW / 2), lift + PLATE_H + railFromBottom, D / 2),
          size: v(railW, railH, railLen),
          label: is2x4
            ? `2×4 Rail (ripped) — 1-1/2" × 1-9/16" × ${railLen}" long, top edge ${railTop}" from bottom of upright`
            : `3/4" Plywood Rail — ${isMini ? "1-1/4" : "1-7/8"}" × ${toFraction(railLen)}" long, top edge ${railTop}" from bottom of upright`,
        });
      }
    }
  }

  // ── Casters ──
  if (hasWheels) {
    for (const [x, z] of [
      [firstPostX, postD / 2],
      [lastPostX, postD / 2],
      [firstPostX, D - postD / 2],
      [lastPostX, D - postD / 2],
    ]) {
      parts.push({
        kind: "caster",
        group: "casters",
        ch: "casters",
        exp: [0, EXP_CASTER_Y, 0],
        pos: v(x, 0, z),
        label: '5" Heavy-Duty Swivel Caster — 4 lag screws per mount plate',
      });
    }
  }

  // ── Back braces: laid flat on the back face ──
  const braceFace = isMini ? MINI.railH : is2x4 ? RAILS_2X4.railH : RAIL_HEIGHT;
  const braceThick = is2x4 ? RAILS_2X4.railW : RAIL_THICKNESS;
  {
    const bottomY = lift + PLATE_H;
    const topY = lift + frameH - PLATE_H;
    const braceScrewLen = isMini ? MINI.railScrewLength : is2x4 ? 3.0 : 1.625;
    const braceScrewLabel = isMini
      ? '#8 × 1-1/4" — through plywood brace into 2×3 plate/upright'
      : is2x4
        ? '#9 × 3" — through 2×4 brace into plate/upright'
        : '#9 × 1-5/8" — through brace into plate/post';
    const backZ = D + braceThick / 2;
    let braceLength = D;
    let braces: { pos: V3; rot: number }[];
    const layout = is2x4 || isMini ? braceLayout2x4(cols, rows, sideways, isMini, toteType) : null;
    if (layout) {
      // Sized to the frame (short frames can't fit 30" corner braces)
      const oy = lift + PLATE_H / 2; // bottom plate centreline
      braceLength = layout.length;
      braces = layout.segments.map((seg) => {
        const dx = seg.x2 - seg.x1;
        const dy = seg.y2 - seg.y1;
        return {
          pos: [firstPostX + (seg.x1 + seg.x2) / 2, oy + (seg.y1 + seg.y2) / 2, backZ],
          // Box runs along Y; rotate Y onto the segment direction
          rot: Math.atan2(-dx, dy),
        };
      });
    } else {
      // Installer plywood frames: a 30" strip at 45° in each corner
      const a = Math.PI / 4;
      const h = D / (2 * Math.SQRT2);
      braces = [
        { pos: [firstPostX + h, bottomY + h, backZ], rot: a },
        { pos: [lastPostX - h, bottomY + h, backZ], rot: -a },
        { pos: [firstPostX + h, topY - h, backZ], rot: -a },
        { pos: [lastPostX - h, topY - h, backZ], rot: a },
      ];
    }
    // 2 screws per end, through the brace face into the plate/upright beneath
    const screwYs = [braceLength / 2 - 1.5, braceLength / 2 - 3.5, -braceLength / 2 + 1.5, -braceLength / 2 + 3.5];
    for (const b of braces) {
      parts.push({
        kind: is2x4 ? "pine" : "plywood",
        group: "backSupports",
        pos: v(...b.pos),
        rz: r3(b.rot),
        size: v(braceFace, braceLength, braceThick),
        screws: screwYs.map((y) => ({ pos: v(0, y, 0), rot: [-Math.PI / 2, 0, 0], len: braceScrewLen, label: braceScrewLabel })),
      });
    }
  }

  // ── Rail screws: 2 per rail end, staggered diagonally over the upright ──
  // One high near the rail end, one low toward the middle of the rack, both
  // inset from the upright's edges so each bites the upright behind the rail.
  // The rail end is flush with the upright's outside face. A rail on the
  // left face takes the opposite diagonal, so on a middle upright (rails on
  // both faces) the two sets of screws miss each other.
  const railScrews: SceneScrew[] = [];
  {
    const inset = isMini ? RAIL_SCREW_INSET_MINI : RAIL_SCREW_INSET;
    const dy = railH * 0.25;
    const seat = 0.06; // head (0.12" tall, centred on its origin) seated on the rail face
    const ends: [number, number][] = [
      [inset, postD - inset],
      [D - inset, D - postD + inset],
    ];
    const push = (x: number, y: number, z: number, rotZ: number) =>
      railScrews.push({ pos: v(x, y + lift, z), rot: [0, 0, rotZ], len: railScrewLen, label: railScrewLabel });
    for (let i = 0; i <= cols; i++) {
      const px = getPostX(i, bayW);
      for (const c of railCenters) {
        const railY = PLATE_H + c;
        for (const [outerZ, innerZ] of ends) {
          if (i < cols) {
            const sx = px + POST_W / 2 + railW + seat;
            push(sx, railY + dy, outerZ, -Math.PI / 2);
            push(sx, railY - dy, innerZ, -Math.PI / 2);
          }
          if (i > 0) {
            const sx = px - POST_W / 2 - railW - seat;
            push(sx, railY - dy, outerZ, Math.PI / 2);
            push(sx, railY + dy, innerZ, Math.PI / 2);
          }
        }
      }
    }
  }

  // ── Plate screws: vertical, through the plate into the upright end grain ──
  // Screw model: head at origin, tip toward -Y. Bottom plate drives up (flip).
  const bottomPlateScrews: SceneScrew[] = [];
  const topPlateScrews: SceneScrew[] = [];
  const spread = 0.6;
  for (let i = 0; i <= cols; i++) {
    const px = getPostX(i, bayW);
    for (const zc of [postD / 2, D - postD / 2]) {
      for (const dz of [-spread, spread]) {
        bottomPlateScrews.push({
          pos: v(px, lift, zc + dz),
          rot: [Math.PI, 0, 0],
          len: 3.0,
          label: '#9 × 3" Star Drive — through bottom plate into post end grain',
        });
        topPlateScrews.push({
          pos: v(px, frameH + lift, zc + dz),
          rot: [0, 0, 0],
          len: 3.0,
          label: '#9 × 3" Star Drive — through top plate into post end grain',
        });
      }
    }
  }
  const screwSets: SceneScrewSet[] = [
    { group: "screws", when: ["build-ladders", "exploded"], screws: railScrews },
    { group: "plateScrews", when: ["attach-bottom-plates", "attach-top-plates", "exploded"], screws: bottomPlateScrews },
    { group: "plateScrews", when: ["attach-top-plates", "exploded"], screws: topPlateScrews },
  ];

  // ── Steps ──
  const config: BuildConfig = { hasWheels, hasTop, toteType, rails, sideways };
  const steps: GuideStep[] = getStepsForConfig(config).map((step) => {
    const offsets: Partial<Record<AnimChannel, V3>> | undefined =
      step.id === "cut-uprights"
        ? { posts: v(0, -lift - PLATE_H, 0) } // uprights laid flat on the floor
        : step.id === "cut-plates"
          ? { bp: [0, -6, 0], tp: [0, 6, 0] } // plates spread apart
          : undefined;
    return {
      id: step.id,
      title: resolveTokens(step.title, cols, rows, config),
      instruction: resolveTokens(step.instruction, cols, rows, config),
      materials: computeMaterials(step, cols, rows, config),
      tools: step.tools.map((t) => ({
        name: t.name,
        ...(t.detail ? { detail: resolveTokens(t.detail, cols, rows, config) } : {}),
      })),
      ...(step.screwType ? { screwType: step.screwType } : {}),
      ...(step.proTip ? { proTip: resolveTokens(step.proTip, cols, rows, config) } : {}),
      partStates: step.partStates,
      ...(step.cameraHint ? { cameraHint: step.cameraHint } : {}),
      ...(step.squareCheck ? { squareCheck: true } : {}),
      ...(LAID_STEPS.has(step.id) ? { laid: true } : {}),
      ...(offsets ? { offsets } : {}),
    };
  });

  return {
    v: 1,
    totalW: r3(totalW),
    frameH: r3(frameH),
    overallH: r3(frameH + lift),
    depth: r3(D),
    plateLen: r3(plateLen),
    lift,
    explodeDrop: hasWheels ? -EXP_CASTER_Y : -EXP_BOTTOM_PLATE_Y,
    braceThick,
    parts,
    screwSets,
    steps,
  };
}
