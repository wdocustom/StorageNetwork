// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the finished look: siding, roof, trim, doors, windows
//
// What the "Finished" and "X-ray" views draw over the frame. These are
// pictures of the finishes, not their takeoff: panel seams, courses and
// cut sheets are Phase 3's surface layout. Positions come from the frame,
// so the skin always fits the members under it:
//
//   siding     on the outside face of each wall, from the bottom of the
//              floor frame to the plates (eave walls; up to the roof where
//              it has no eave overhang) or up the roof's profile (end
//              walls), with the rough openings cut out
//   subfloor   over the joists
//   roof       per roof plane (framing.roof.planes): sheathing on the
//              framing's top edges from the ridge or knee line to the
//              tails and out to the fly rafters, covering on top
//   trim       fascia on the rafter tails, rake boards on the fly rafters
//              (one per plane, mitred), casing around doors and windows
//   corner     corner boards, 1×4 or 1×6, in their own colour if chosen
//   doors      slabs in the rough openings (two leaves for French doors);
//              site-built doors are siding on their leaves' frames
//   loft       the loft's plywood deck on its joists
//   glass      window units in their rough openings
//   window     the window units' frames and meeting rails
//   mesh       hardware cloth over a coop's vents (its pop-door and
//              clean-out leaves and nest bank are framing members)
//
// Every surface is a flat outline (with holes) in a world plane, extruded
// along the plane's normal: slab.frame.u × slab.frame.v. An accent wall's
// siding carries `finish: <wall id>` so it can draw in its own siding and
// colour.
//
// Client-safe: no three.js.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingResult } from "@/lib/structures/framing";
import type { Vec2, Vec3 } from "@/lib/structures/geometry";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import { isCoopOpening, isDoor } from "@/lib/structures/framing/openings";
import { wallFrame } from "@/lib/structures/framing/wall-frame";
import { LOFT_DECK } from "@/lib/structures/framing/loft";
import { cornerBoardWidth, isAccentWall } from "@/lib/structures/render/finishes";

export { wallFrame };

export type SurfaceMaterial = "siding" | "roof" | "sheathing" | "trim" | "corner" | "door" | "glass" | "window" | "mesh" | "subfloor";

export interface Slab {
  id: string;
  material: SurfaceMaterial;
  /** Outline in (u, v), inches; any simple polygon */
  outline: Vec2[];
  holes?: Vec2[][];
  frame: { origin: Vec3; u: Vec3; v: Vec3 };
  /** Extruded from n0 to n1 along u × v */
  n0: number;
  n1: number;
  /** Which variant of the material: an accent wall's id for its siding */
  finish?: string;
}

/** 19/32" T1-11 or LP panel siding */
export const SIDING_THICKNESS = 19 / 32;
/** 1× trim (3/4" × 3-1/2") */
export const TRIM = { thickness: 0.75, width: 3.5 } as const;
const SHEATHING_THICKNESS: Record<StructureSpec["roof"]["sheathing"], number> = { "osb-7/16": 7 / 16, "ply-1/2": 0.5 };
const COVERING_THICKNESS: Record<StructureSpec["roof"]["covering"], number> = { asphalt: 0.25, metal: 0.125, none: 0 };
/** Window unit frame: face width inside the rough opening */
const WINDOW_FRAME = 1.25;
/** Door slab thickness, set back in the opening */
const DOOR_SLAB = 1.75;

const rect = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];

export function buildSurfaces(spec: StructureSpec, framing: FramingResult): Slab[] {
  const slabs: Slab[] = [];
  const W = spec.width;
  const D = spec.depth;
  const floorTop = framing.floor.floorTop;
  const floorFrame = framing.members.filter((m) => m.assembly === "floor");
  // Bottom of the floor frame (top of the skids) and top of the joists
  const frameBottom = floorFrame.length ? Math.min(...floorFrame.map((m) => m.position[1] - m.thickness / 2)) : floorTop;
  const joistTop = floorFrame.length ? Math.max(...floorFrame.map((m) => m.position[1] + m.thickness / 2)) : floorTop;

  // ── Subfloor ────────────────────────────────────────────────────────
  if (floorTop - joistTop > 1e-6) {
    slabs.push({
      id: "subfloor",
      material: "subfloor",
      outline: rect(0, 0, W, D),
      frame: { origin: [-W / 2, joistTop, D / 2], u: [1, 0, 0], v: [0, 0, -1] },
      n0: 0,
      n1: floorTop - joistTop,
    });
  }

  // ── Roof lines ──────────────────────────────────────────────────────
  const roof = framing.roof;
  const sheath = SHEATHING_THICKNESS[spec.roof.sheathing];
  const cover = COVERING_THICKNESS[spec.roof.covering];
  /** Each roof plane's top-of-framing line, left end first, planes left to right */
  const segs = (roof?.planes ?? [])
    .map((p) => {
      const [a, b] = p.low.x <= p.high.x ? [p.low, p.high] : [p.high, p.low];
      return { plane: p, a, b, k: (b.y - a.y) / (b.x - a.x) };
    })
    .sort((m, n) => m.a.x - n.a.x);
  type Seg = (typeof segs)[number];
  /** Top of the roof framing at x (clamped to the roof's ends) */
  const roofTop = (x: number) => {
    const seg = segs.find((g) => x <= g.b.x + 1e-9) ?? segs[segs.length - 1];
    return seg.a.y + (Math.min(Math.max(x, seg.a.x), seg.b.x) - seg.a.x) * seg.k;
  };
  /** Joints between planes (ridge, knee) strictly between x0 and x1 */
  const jointsIn = (x0: number, x1: number) => segs.slice(1).map((g) => g.a.x).filter((x) => x > x0 + 1e-9 && x < x1 - 1e-9);
  const heightOf = new Map(framing.walls.map((w) => [w.id, w.height]));
  /** Where an eave edge is flush with an eave wall (no overhang), that wall's siding runs up to it */
  const flushEave = (wall: WallId) => {
    const x = wall === "left" ? -W / 2 : W / 2;
    return segs.flatMap((g) => [g.a, g.b]).find((p) => p.edge === "eave" && Math.abs(p.x - x) < 1e-6)?.y ?? null;
  };

  // ── Siding, openings, casing ─────────────────────────────────────────
  for (const wall of framing.walls) {
    const frame = wallFrame(spec, wall.id);
    const endWall = wall.id === "front" || wall.id === "back";
    let outline: Vec2[];
    if (roof !== null && endWall) {
      // Up the roof's profile: s runs left to right on the front, right to left on the back
      const toS = (x: number) => (wall.id === "front" ? x + W / 2 : W / 2 - x);
      const top = [-W / 2, ...jointsIn(-W / 2, W / 2), W / 2].map((x): Vec2 => [toS(x), roofTop(x)]).sort((p, q) => q[0] - p[0]);
      outline = [[0, frameBottom], [W, frameBottom], ...top];
    } else {
      const eave = roof !== null && !endWall ? flushEave(wall.id) : null;
      outline = rect(0, frameBottom, wall.length, eave ?? floorTop + wall.height);
    }
    const holes = wall.openings.map((o) => rect(o.ro.s0, floorTop + o.ro.bottom, o.ro.s1, floorTop + o.ro.top));
    const finish = isAccentWall(spec, wall.id) ? wall.id : undefined;
    slabs.push({ id: `siding:${wall.id}`, material: "siding", outline, holes, frame, n0: 0, n1: SIDING_THICKNESS, finish });

    const t0 = SIDING_THICKNESS;
    const t1 = SIDING_THICKNESS + TRIM.thickness;
    const casing = (id: string, u0: number, v0: number, u1: number, v1: number) =>
      slabs.push({ id, material: "trim", outline: rect(u0, v0, u1, v1), frame, n0: t0, n1: t1 });

    // Corner boards, up to the eave wall's plates at that corner. A gable
    // end's boards reach past the corner over the ends of the eave wall's
    // siding and corner board; an eave wall's reach over the gable end's
    // siding.
    const reach = endWall ? t1 : t0;
    const [atStart, atEnd]: [WallId, WallId] = wall.id === "front" ? ["left", "right"] : wall.id === "back" ? ["right", "left"] : [wall.id, wall.id];
    const cornerTop = (w: WallId) => floorTop + (heightOf.get(w) ?? spec.wallHeight);
    const cw = cornerBoardWidth(spec);
    const corner = (id: string, u0: number, u1: number, top: number) => slabs.push({ id, material: "corner", outline: rect(u0, frameBottom, u1, top), frame, n0: t0, n1: t1 });
    corner(`corner:${wall.id}:start`, -reach, cw, cornerTop(atStart));
    corner(`corner:${wall.id}:end`, wall.length - cw, wall.length + reach, cornerTop(atEnd));

    for (const o of wall.openings) {
      const s0 = o.ro.s0;
      const s1 = o.ro.s1;
      const y0 = floorTop + o.ro.bottom;
      const y1 = floorTop + o.ro.top;
      const w = TRIM.width;
      if (isCoopOpening(o.type)) {
        // Vents: cased, hardware cloth stapled over the opening. Doors and the nest bank cover their own openings.
        if (o.type === "vent") {
          casing(`casing:${o.id}:left`, s0 - w, y0 - w, s0, y1 + w);
          casing(`casing:${o.id}:right`, s1, y0 - w, s1 + w, y1 + w);
          casing(`casing:${o.id}:head`, s0, y1, s1, y1 + w);
          casing(`casing:${o.id}:sill`, s0, y0 - w, s1, y0);
          slabs.push({ id: `mesh:${o.id}`, material: "mesh", outline: rect(s0, y0, s1, y1), frame, n0: 0, n1: 0.0625 });
        }
        continue;
      }
      casing(`casing:${o.id}:left`, s0 - w, y0, s0, y1);
      casing(`casing:${o.id}:right`, s1, y0, s1 + w, y1);
      casing(`casing:${o.id}:head`, s0 - w, y1, s1 + w, y1 + w);
      if (!isDoor(o.type)) casing(`casing:${o.id}:sill`, s0 - w, y0 - w, s1 + w, y0);

      const site = framing.doors.find((sd) => sd.id === o.id);
      if (site) {
        // Site-built: the siding on each leaf's frame, flush with the wall's siding
        site.leaves.forEach((l, i) => slabs.push({ id: `doorskin:${o.id}:${i}`, material: "siding", outline: rect(l.s0, floorTop + l.y0, l.s1, floorTop + l.y1), frame, n0: 0, n1: SIDING_THICKNESS, finish }));
      } else if (isDoor(o.type)) {
        // Set back in the opening, outside face 1/4" behind the wall line
        const leaves = o.type === "door-double" ? 2 : 1;
        const gap = 0.125;
        const leaf = (s1 - s0 - gap * (leaves - 1)) / leaves;
        for (let i = 0; i < leaves; i++) {
          const a = s0 + i * (leaf + gap);
          slabs.push({ id: `door:${o.id}:${i}`, material: "door", outline: rect(a, y0, a + leaf, y1), frame, n0: -0.25 - DOOR_SLAB, n1: -0.25 });
        }
      } else {
        slabs.push({ id: `glass:${o.id}`, material: "glass", outline: rect(s0, y0, s1, y1), frame, n0: -1.25, n1: -0.75 });
        // The unit's frame round the glass, and the slider's meeting rail down the middle
        const f = WINDOW_FRAME;
        slabs.push({
          id: `window:${o.id}`,
          material: "window",
          outline: rect(s0, y0, s1, y1),
          holes: [rect(s0 + f, y0 + f, s1 - f, y1 - f)],
          frame,
          n0: -1.5,
          n1: -0.25,
        });
        const mid = (s0 + s1) / 2;
        slabs.push({ id: `rail:${o.id}`, material: "window", outline: rect(mid - 0.75, y0 + f, mid + 0.75, y1 - f), frame, n0: -0.75, n1: -0.25 });
      }
    }
  }

  // ── Loft deck ───────────────────────────────────────────────────────
  for (const deck of framing.loft?.decks ?? []) {
    slabs.push({
      id: `loft:${deck.end}`,
      material: "subfloor",
      outline: rect(0, 0, deck.x1 - deck.x0, deck.z1 - deck.z0),
      // u across, v toward the back: u × v points up
      frame: { origin: [deck.x0, deck.y, deck.z1], u: [1, 0, 0], v: [0, 0, -1] },
      n0: 0,
      n1: LOFT_DECK.thickness,
    });
  }

  // ── Roof ────────────────────────────────────────────────────────────
  if (roof) {
    for (const { plane, a, b } of segs) {
      // From the high end down the slope (u), along the roof (v): u × v points up out of the roof
      const [hi, lo] = plane.high.x === b.x ? [b, a] : [a, b];
      const len = Math.hypot(lo.x - hi.x, lo.y - hi.y);
      const dx = Math.sign(lo.x - hi.x);
      const frame = { origin: [hi.x, hi.y, dx > 0 ? plane.z1 : plane.z0] as Vec3, u: [(lo.x - hi.x) / len, (lo.y - hi.y) / len, 0] as Vec3, v: [0, 0, -dx] as Vec3 };
      const outline = rect(0, 0, len, plane.z1 - plane.z0);
      slabs.push({ id: `sheathing:${plane.id}`, material: "sheathing", outline, frame, n0: 0, n1: sheath });
      if (cover > 0) slabs.push({ id: `roofing:${plane.id}`, material: "roof", outline, frame, n0: sheath, n1: sheath + cover });

      // Fascia over the tail plumb cuts, at each eave edge past the walls
      for (const [end, p, q] of [
        ["low", plane.low, plane.high],
        ["high", plane.high, plane.low],
      ] as const) {
        if (p.edge !== "eave" || Math.abs(p.x) <= W / 2 + 1e-6) continue;
        const out = Math.sign(p.x - q.x);
        slabs.push({
          id: `fascia:${plane.id}:${end}`,
          material: "trim",
          // u along -out·z, so the outline's u runs from -z1 to -z0 (out > 0) or z0 to z1
          outline: out > 0 ? rect(-plane.z1, p.y - plane.plumb, -plane.z0, p.y + sheath) : rect(plane.z0, p.y - plane.plumb, plane.z1, p.y + sheath),
          // In the plane x = p.x: u along z, v up, normal (u × v) outward
          frame: { origin: [p.x, 0, 0], u: [0, 0, -out], v: [0, 1, 0] },
          n0: 0,
          n1: TRIM.thickness,
        });
      }
    }

    // Rake boards on the outside of the fly rafters (or the end rafters):
    // one per plane, mitred where planes meet. Each bottom edge is its
    // plane's top line dropped by the plane's plumb depth; the ends reach
    // past the eaves by the fascia's thickness.
    const T = TRIM.thickness;
    const under = (g: Seg) => (x: number) => g.a.y + (x - g.a.x) * g.k - g.plane.plumb;
    const miter = (g: Seg, h: Seg): Vec2 => {
      // Where the two dropped lines cross
      const x = (under(h)(0) - under(g)(0)) / (g.k - h.k);
      return [x, under(g)(x)];
    };
    const pieces = segs.map((g, i) => {
      const first = i === 0;
      const last = i === segs.length - 1;
      const x0 = g.a.x - (first && g.a.edge === "eave" ? T : 0);
      const x1 = g.b.x + (last && g.b.edge === "eave" ? T : 0);
      const outline: Vec2[] = [
        first ? [x0, g.a.y - g.plane.plumb] : miter(segs[i - 1], g),
        last ? [x1, g.b.y - g.plane.plumb] : miter(g, segs[i + 1]),
        [x1, g.b.y + sheath],
        [x0, g.a.y + sheath],
      ];
      return { id: g.plane.id, outline };
    });
    for (const side of [1, -1] as const) {
      const zEdge = side > 0 ? segs[0].plane.z1 : -segs[0].plane.z0;
      for (const p of pieces) {
        slabs.push({ id: `rake:${side > 0 ? "front" : "back"}:${p.id}`, material: "trim", outline: p.outline, frame: { origin: [0, 0, side > 0 ? zEdge : -zEdge - T], u: [1, 0, 0], v: [0, 1, 0] }, n0: 0, n1: T });
      }
    }
  }

  return slabs;
}
