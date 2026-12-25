import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateBuildManifest } from "./buildEngine";
import type { QuoteUnit } from "./buildEngine.types";

const unit = (cols: number, rows: number): QuoteUnit =>
  ({ cols, rows, toteType: "HDX", unitType: "standard", orientation: "standard", hasTotes: false, hasWheels: false, hasTop: false, price: 0, totalW: 0, totalH: 0, depth: 30, desc: "" }) as QuoteUnit;

// Each offcut says which module it's saved for. With several units the number
// used to restart per unit, so it pointed at the wrong module on the diagram.
it("numbers saved offcuts by build order across every unit", () => {
  const manifest = generateBuildManifest([unit(6, 3), unit(3, 2), unit(2, 4), unit(2, 3)]);
  const labels = [...JSON.stringify(manifest).matchAll(/Mod (\d+)/g)].map((m) => Number(m[1]));
  expect(labels.length).toBeGreaterThan(0);
  expect(Math.max(...labels)).toBeGreaterThan(2); // no single unit here has more than two
});
