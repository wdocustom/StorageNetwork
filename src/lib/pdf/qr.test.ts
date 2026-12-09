import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { qrModules } from "@/lib/pdf/qr";

describe("qrModules", () => {
  it("reads back as the link it was made from", () => {
    const link = "https://www.storage-network.app/designs/33333333-3333-4333-8333-333333333333/build";
    const rows = qrModules(link);
    const px = 4;
    const quiet = 4;
    const n = (rows.length + 2 * quiet) * px;
    const data = new Uint8ClampedArray(n * n * 4).fill(255);
    rows.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (!dark) return;
        for (let dy = 0; dy < px; dy++)
          for (let dx = 0; dx < px; dx++) {
            const i = (((r + quiet) * px + dy) * n + (c + quiet) * px + dx) * 4;
            data[i] = data[i + 1] = data[i + 2] = 0;
          }
      }),
    );
    expect(jsQR(data, n, n)?.data).toBe(link);
  });
});
