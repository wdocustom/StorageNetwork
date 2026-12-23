import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HUB_CHOICES, HUB_STARTS } from "@/content/plans/hub";
import { designerHref, getItem, publishedItems } from "@/lib/catalog";

// The hub's first screen: a tile whose plan was renamed or unpublished would
// quietly disappear, so each must resolve to a published plan with a picture.

describe("the hub's choices", () => {
  it("fit a phone screen: four, two by two", () => {
    expect(HUB_CHOICES).toHaveLength(4);
  });

  it("each shows a published plan, with its picture", () => {
    const published = new Set(publishedItems().map((i) => i.slug));
    for (const c of HUB_CHOICES) {
      expect(published.has(c.slug), `${c.slug} isn't a published plan`).toBe(true);
      const thumb = getItem(c.slug)!.media.thumb;
      expect(thumb && existsSync(path.join(process.cwd(), "public", thumb)), `${c.slug}: no picture in public/`).toBe(true);
    }
  });

  it("go one tap into a designer, or a finished plan's page", () => {
    for (const c of HUB_CHOICES) {
      const item = getItem(c.slug)!;
      if (item.kind === "fixed") expect(c.href, `${c.slug} opens its plan page`).toBeUndefined();
      else expect(c.href, `${c.slug} opens a designer`).toMatch(/^\/plans\/(tote-racks|structures\?kind=(shed|coop))$/);
    }
  });

  it("tote racks lead: they're most of the sales", () => {
    expect(HUB_CHOICES[0].title).toBe("Tote racks");
  });

  it("the starting points open a designer", () => {
    for (const s of HUB_STARTS) {
      expect(getItem(s.slug)?.status, s.slug).toBe("published");
      expect(designerHref(getItem(s.slug)!), s.slug).toContain("design=");
    }
  });
});
