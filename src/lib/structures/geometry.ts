// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — small geometry helpers
//
// Vectors, the roof's slope numbers, and orient(): the XYZ Euler angles
// (builder convention, degrees) that turn a member's own axes onto given
// world directions.
//
// Client-safe: no three.js.
// ═══════════════════════════════════════════════════════════════════════════

import { eulerFromMatrix, rotationMatrix, type Vec3 } from "@/lib/builder/scene";

export type Vec2 = [number, number];
export type { Vec3 };

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => scale(a, 1 / norm(a));

export const AXIS: Record<"x" | "y" | "z", Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/**
 * Euler angles that put a member's own X along `xAxis` and own Z along
 * `zAxis` (own Y follows, right-handed). Both must be unit and square to
 * each other.
 */
export function orient(xAxis: Vec3, zAxis: Vec3): Vec3 {
  const yAxis = cross(zAxis, xAxis);
  return eulerFromMatrix([
    [xAxis[0], yAxis[0], zAxis[0]],
    [xAxis[1], yAxis[1], zAxis[1]],
    [xAxis[2], yAxis[2], zAxis[2]],
  ]);
}

export { rotationMatrix };

/** Apply a row-major 3×3 matrix. */
export function apply(m: [Vec3, Vec3, Vec3], v: Vec3): Vec3 {
  return [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
}

// ── Roof slope ──────────────────────────────────────────────────────────

/** Slope angle in radians for a pitch in rise-per-12. */
export const pitchAngle = (pitch: number): number => Math.atan2(pitch, 12);

export const RAD_TO_DEG = 180 / Math.PI;

/** Round to the nearest 1/16" (for reported lengths, never for geometry). */
export const round16 = (n: number): number => Math.round(n * 16) / 16;
