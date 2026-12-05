import { describe, expect, it } from "vitest";
import { AVERY_TEMPLATES, PAGE_H, PAGE_W, averyTemplate } from "./avery-labels";

describe("Avery templates", () => {
  it.each(AVERY_TEMPLATES)("$id tiles a letter page exactly (symmetric margins)", (t) => {
    const usedW = t.left + t.cols * t.w + (t.cols - 1) * t.colGap;
    const usedH = t.top + t.rows * t.h + (t.rows - 1) * t.rowGap;
    expect(PAGE_W - usedW).toBeCloseTo(t.left, 3);
    expect(PAGE_H - usedH).toBeCloseTo(t.top, 3);
  });

  it("falls back to 5163 for unknown ids", () => {
    expect(averyTemplate("nope").id).toBe("5163");
    expect(averyTemplate(null).id).toBe("5163");
  });
});
