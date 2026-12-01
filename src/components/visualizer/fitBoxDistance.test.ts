import { describe, expect, it, vi } from "vitest";

// Rack3D pulls in three / drei; only the pure helper is under test.
vi.mock("@react-three/fiber", () => ({ Canvas: () => null, useThree: () => ({}) }));
vi.mock("@react-three/drei", () => ({ OrbitControls: () => null, ContactShadows: () => null, useGLTF: Object.assign(() => ({}), { preload: () => {} }) }));

import { fitBoxDistance } from "./Rack3D";

/** Does every corner of the box land inside the view from `dist`, at every azimuth? */
function allCornersVisible(sw: number, sh: number, sd: number, fov: number, aspect: number, dist: number): boolean {
  const tanV = Math.tan(((fov / 2) * Math.PI) / 180);
  const tanH = tanV * aspect;
  const el = Math.atan2(0.6, Math.hypot(0.6, 0.6));
  for (let k = 0; k < 360; k++) {
    const az = (k / 360) * Math.PI * 2;
    const d = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
    const rl = Math.hypot(d[2], d[0]);
    const r = [d[2] / rl, 0, -d[0] / rl];
    const u = [r[1] * -d[2] - r[2] * -d[1], r[2] * -d[0] - r[0] * -d[2], r[0] * -d[1] - r[1] * -d[0]];
    for (const x of [-sw / 2, sw / 2]) for (const y of [-sh / 2, sh / 2]) for (const z of [-sd / 2, sd / 2]) {
      const depth = dist - (x * d[0] + y * d[1] + z * d[2]);
      const px = Math.abs(x * r[0] + y * r[1] + z * r[2]);
      const py = Math.abs(x * u[0] + y * u[1] + z * u[2]);
      if (px > depth * tanH + 1e-9 || py > depth * tanV + 1e-9) return false;
    }
  }
  return true;
}

describe("fitBoxDistance", () => {
  // A 4×4 27-gal rack, roughly 91.5" × 69" × 30", in a phone's wide, short view
  const [sw, sh, sd] = [91.5, 69, 30];

  it("frames the rack about a fifth closer than 2.2 × its largest side (so it shows ~1.25× bigger)", () => {
    const d = fitBoxDistance(sw, sh, sd, 45, 2.1);
    expect(d).toBeLessThan(91.5 * 2.2 * 0.82);
  });

  it("keeps every corner in view at every angle the auto-rotate turns through", () => {
    for (const aspect of [0.8, 1.2, 2.1, 3]) {
      for (const box of [[sw, sh, sd], [163, 69, 20], [24, 105, 30], [37, 30, 9]] as const) {
        expect(allCornersVisible(box[0], box[1], box[2], 45, aspect, fitBoxDistance(box[0], box[1], box[2], 45, aspect))).toBe(true);
      }
    }
  });
});
