/**
 * lumberGeometry.ts — board geometry for the 3D build guide.
 *
 * A box with slightly eased (rounded) edges, the way milled lumber comes,
 * so every arris catches a highlight instead of reading as a flat-shaded
 * block. UVs are laid out at real scale in inches (the guide works in
 * inches under a 1/48 group scale):
 *   - long faces: u runs along the board's longest axis, v across it, so
 *     the grain always follows the board and is never stretched to fit;
 *   - end faces (perpendicular to the long axis) go in material group 1,
 *     for end grain — pass [faceMaterial, endMaterial].
 * `variant` slides the texture so neighbouring boards of the same size
 * don't show identical grain.
 */

import type { BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { END_GRAIN_TILE_IN, PINE_TILE_IN } from "./woodCanvas";

const cache = new Map<string, BufferGeometry>();

export const LUMBER_VARIANTS = 6;

/** Stable variant for a board from its position (same board → same grain). */
export function lumberVariant(position: readonly number[]): number {
  let h = 2166136261;
  for (const n of position) {
    h ^= Math.round(n * 16);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % LUMBER_VARIANTS;
}

export function lumberGeometry(
  size: readonly [number, number, number],
  variant = 0,
  /** Edge radius, inches: ~1/8" eased edge on dimensional lumber; plywood cuts are sharper */
  radius = 0.12,
): BufferGeometry {
  const [w, h, d] = size;
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${variant}|${radius}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const r = Math.min(radius, Math.min(w, h, d) * 0.3);
  const geo = new RoundedBoxGeometry(w, h, d, 2, r);
  const pos = geo.attributes.position.array as Float32Array;
  const uv = geo.attributes.uv.array as Float32Array;
  const dims = [w, h, d];
  const long = dims.indexOf(Math.max(w, h, d));
  const vertsPerFace = pos.length / 3 / 6;

  // Per-variant texture offset (inches)
  const offU = ((variant * 0.37) % 1) * PINE_TILE_IN.u;
  const offV = ((variant * 0.61) % 1) * PINE_TILE_IN.v;

  for (let vtx = 0; vtx < pos.length / 3; vtx++) {
    const face = Math.floor(vtx / vertsPerFace); // 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
    const normalAxis = face >> 1;
    const p = [pos[vtx * 3], pos[vtx * 3 + 1], pos[vtx * 3 + 2]];
    if (normalAxis === long) {
      // Sawn end: the two cross axes, end grain at real scale
      const [a, b] = [0, 1, 2].filter((ax) => ax !== long);
      uv[vtx * 2] = (p[a] + offV) / END_GRAIN_TILE_IN + 0.5;
      uv[vtx * 2 + 1] = (p[b] + offV) / END_GRAIN_TILE_IN + 0.5;
    } else {
      const across = 3 - long - normalAxis;
      uv[vtx * 2] = (p[long] + offU) / PINE_TILE_IN.u;
      uv[vtx * 2 + 1] = (p[across] + offV) / PINE_TILE_IN.v;
    }
  }
  geo.attributes.uv.needsUpdate = true;

  for (const g of geo.groups) {
    g.materialIndex = g.materialIndex! >> 1 === long ? 1 : 0;
  }
  cache.set(key, geo);
  return geo;
}
