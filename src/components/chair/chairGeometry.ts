// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY CHAIR — one piece's solid for three.js (browser)
//
// slabGeometry(outline, thick, grain) extrudes a board's exact outline (its
// own u, v inches) to its thickness along w, flat-shaded like milled
// lumber. Texture coordinates are in inches along and across the grain, at
// the studio pine's real scale (PINE_TILE_IN), so the grain follows every
// piece the way it was cut from the board. Side faces running across the
// grain are sawn ends: material group 1, for the end-grain texture, as
// lumberGeometry() does for the tote rack guide.
// ═══════════════════════════════════════════════════════════════════════════

import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { END_GRAIN_TILE_IN, PINE_TILE_IN } from "@/components/visualizer/woodCanvas";
import type { V2 } from "@/lib/chair/types";

function signedArea(poly: V2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

const cache = new Map<string, BufferGeometry>();

/** A board's outline extruded `thick` along +w; groups: 0 faces, 1 end grain */
export function slabGeometry(outline: V2[], thick: number, grain: V2 = [1, 0], variant = 0): BufferGeometry {
  const key = `${outline.map((p) => p.join(",")).join(";")}|${thick}|${grain.join(",")}|${variant}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const poly = signedArea(outline) < 0 ? [...outline].reverse() : outline;
  const [g0, g1] = grain;
  // along/across grain, inches, with a per-piece slide so twins don't match
  const offA = ((variant * 0.37) % 1) * PINE_TILE_IN.u;
  const offC = ((variant * 0.61) % 1) * PINE_TILE_IN.v;
  const along = (u: number, v: number) => u * g0 + v * g1 + offA;
  const across = (u: number, v: number) => -u * g1 + v * g0 + offC;

  const face = { pos: [] as number[], nrm: [] as number[], uv: [] as number[] };
  const end = { pos: [] as number[], nrm: [] as number[], uv: [] as number[] };
  const tri = (
    out: typeof face,
    pts: [number, number, number][],
    n: [number, number, number],
    uvs: [number, number][],
  ) => {
    for (let i = 0; i < 3; i++) {
      out.pos.push(...pts[i]);
      out.nrm.push(...n);
      out.uv.push(...uvs[i]);
    }
  };

  // Caps
  const tris = ShapeUtils.triangulateShape(
    poly.map(([u, v]) => new Vector2(u, v)),
    [],
  );
  const capUV = (u: number, v: number): [number, number] => [along(u, v) / PINE_TILE_IN.u, across(u, v) / PINE_TILE_IN.v];
  for (const t3 of tris) {
    // Make each triangle CCW (seen from +w) whatever order the triangulator used
    const [a, b, c] = signedArea([poly[t3[0]], poly[t3[1]], poly[t3[2]]]) < 0 ? [t3[0], t3[2], t3[1]] : t3;
    const [pa, pb, pc] = [poly[a], poly[b], poly[c]];
    tri(face, [[pa[0], pa[1], thick], [pb[0], pb[1], thick], [pc[0], pc[1], thick]], [0, 0, 1], [capUV(...pa), capUV(...pb), capUV(...pc)]);
    tri(face, [[pa[0], pa[1], 0], [pc[0], pc[1], 0], [pb[0], pb[1], 0]], [0, 0, -1], [capUV(...pa), capUV(...pc), capUV(...pb)]);
  }

  // Sides
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const n: [number, number, number] = [dy / len, -dx / len, 0];
    const a0: [number, number, number] = [ax, ay, 0];
    const b0: [number, number, number] = [bx, by, 0];
    const b1: [number, number, number] = [bx, by, thick];
    const a1: [number, number, number] = [ax, ay, thick];
    const isEnd = Math.abs((dx / len) * g0 + (dy / len) * g1) < 0.5;
    if (isEnd) {
      const s = (len / END_GRAIN_TILE_IN);
      const t = thick / END_GRAIN_TILE_IN;
      tri(end, [a0, b0, b1], n, [[0, 0], [s, 0], [s, t]]);
      tri(end, [a0, b1, a1], n, [[0, 0], [s, t], [0, t]]);
    } else {
      const ua = along(ax, ay) / PINE_TILE_IN.u;
      const ub = along(bx, by) / PINE_TILE_IN.u;
      const t = thick / PINE_TILE_IN.v;
      tri(face, [a0, b0, b1], n, [[ua, 0], [ub, 0], [ub, t]]);
      tri(face, [a0, b1, a1], n, [[ua, 0], [ub, t], [ua, t]]);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([...face.pos, ...end.pos], 3));
  geo.setAttribute("normal", new Float32BufferAttribute([...face.nrm, ...end.nrm], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([...face.uv, ...end.uv], 2));
  const nf = face.pos.length / 3;
  const ne = end.pos.length / 3;
  geo.addGroup(0, nf, 0);
  if (ne) geo.addGroup(nf, ne, 1);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  cache.set(key, geo);
  return geo;
}

/** Centroid of an outline (for labels) */
export function outlineCenter(outline: V2[]): V2 {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x1, y1] = outline[i];
    const [x2, y2] = outline[(i + 1) % outline.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) return outline[0];
  return [cx / (3 * a), cy / (3 * a)];
}
