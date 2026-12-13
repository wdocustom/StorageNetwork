import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/content/plans/categories";
import {
  ALL_ITEMS,
  RESERVED_PLAN_SLUGS,
  hubLayout,
  isInstallable,
  itemHref,
  itemPath,
  legacyRedirects,
  offerFor,
  visibleCategories,
  type HubRowCandidate,
} from "@/lib/catalog";
import { ENGINES, isMiniPreset } from "@/lib/catalog/engines";
import { OFFERS } from "@/lib/catalog/offers";
import { catalogFacts } from "@/lib/server/catalog-facts";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("catalog entries", () => {
  it("slugs are unique, URL-safe and clear of existing /plans pages", () => {
    const items = ALL_ITEMS.map((i) => i.slug);
    const cats = CATEGORIES.map((c) => c.slug);
    expect(new Set(items).size).toBe(items.length);
    expect(new Set(cats).size).toBe(cats.length);
    for (const s of [...items, ...cats]) expect(s, s).toMatch(SLUG);
    for (const c of cats) expect(RESERVED_PLAN_SLUGS, c).not.toContain(c);
    // An item's URL is /plans/<category>/<item>, so items may share a slug with a page; categories may not share one with an item
    for (const c of cats) expect(items, c).not.toContain(c);
  });

  it("every item is in real categories, its primary one included", () => {
    const cats = new Set(CATEGORIES.map((c) => c.slug));
    for (const item of ALL_ITEMS) {
      expect(item.categories, item.slug).toContain(item.primaryCategory);
      for (const c of item.categories) expect(cats.has(c), `${item.slug}: ${c}`).toBe(true);
    }
  });

  it("every configurable preset opens in its engine's designer", () => {
    for (const item of ALL_ITEMS) {
      if (item.kind !== "configurable") continue;
      expect(ENGINES[item.engine].validPreset(item.preset), item.slug).toBe(true);
      expect(ENGINES[item.engine].designerHref(item.preset), item.slug).toMatch(/^\/plans[/?]/);
    }
  });

  it("tote presets are sold under the right offer: mini designs as Mini, the rest as All-Access", () => {
    for (const item of ALL_ITEMS) {
      if (item.engine !== "tote-rack") continue;
      expect(item.offer, item.slug).toBe(isMiniPreset(item.preset) ? "mini-all-access" : "tote-all-access");
    }
  });

  it("offers record a purchase scope, and engine-wide ones name their family", () => {
    for (const offer of Object.values(OFFERS)) {
      expect(["single_item", "engine_all_access", "site_all_access"]).toContain(offer.scope);
      if (offer.scope === "engine_all_access") expect(offer.family, offer.id).toBeTruthy();
      expect(offer.priceCents, offer.id).toBeGreaterThan(0);
    }
    for (const item of ALL_ITEMS) expect(offerFor(item), item.slug).toBeDefined();
  });

  it("thumbnails exist in public/", () => {
    for (const item of ALL_ITEMS) {
      if (item.media.thumb) expect(existsSync(path.join(process.cwd(), "public", item.media.thumb)), item.media.thumb).toBe(true);
    }
  });

  it("old paths redirect to one place each, never to themselves", () => {
    const redirects = legacyRedirects();
    const sources = redirects.map((r) => r.source);
    expect(new Set(sources).size).toBe(sources.length);
    for (const r of redirects) expect(r.destination).not.toBe(r.source);
    expect(redirects).toContainEqual({ source: "/plans/jig", destination: "/plans/tote-racks/ladder-jig" });
    expect(redirects).toContainEqual({ source: "/plans/adirondack-chair", destination: "/plans/outdoor/adirondack-chair" });
  });

  it("links point at today's pages until the new ones ship", () => {
    const by = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug)!;
    expect(itemHref(by("ladder-jig"))).toBe("/plans/jig");
    expect(itemHref(by("8x10-garden-shed"))).toBe("/plans/structures?start=shed-8x10");
    expect(itemHref(by("mini-tote-rack"))).toMatch(/^\/plans\/tote-racks\?design=M4x4t/);
    expect(itemPath(by("mini-tote-rack"))).toBe("/plans/tote-racks/mini-tote-rack");
  });

  it("Get it built shows only where it's built: tote racks and sheds, not chairs or jigs", () => {
    const by = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug)!;
    expect(isInstallable(by("27-gallon-tote-rack"))).toBe(true);
    expect(isInstallable(by("10x12-storage-shed"))).toBe(true);
    expect(isInstallable(by("adirondack-chair"))).toBe(false);
    expect(isInstallable(by("ladder-jig"))).toBe(false);
  });

  it("empty categories stay off the hub", () => {
    const shown = visibleCategories().map((c) => c.slug);
    expect(shown).toEqual(["tote-racks", "sheds-and-coops", "garage-storage", "workbenches-and-shop", "outdoor"]);
  });
});

describe("catalog facts (from the engines)", () => {
  it("every configurable item gets a footprint and a material cost", async () => {
    for (const item of ALL_ITEMS) {
      if (item.kind !== "configurable") continue;
      const facts = await catalogFacts(item);
      expect(facts.footprintIn, item.slug).toBeDefined();
      expect(facts.materialsUsd, item.slug).toBeGreaterThan(0);
    }
  });

  it("sizes and costs are in the right range", async () => {
    const by = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug)!;
    const shed = await catalogFacts(by("10x12-storage-shed"));
    expect(shed.footprintIn).toMatchObject({ w: 120, d: 144 });
    expect(shed.materialsUsd).toBeGreaterThan(1000);
    const rack = await catalogFacts(by("27-gallon-tote-rack"));
    expect(rack.materialsUsd).toBeGreaterThan(20);
    expect(rack.materialsUsd).toBeLessThan(400);
    const mini = await catalogFacts(by("mini-tote-rack"));
    expect(mini.footprintIn!.d).toBeLessThan(rack.footprintIn!.d);
  });
});

describe("hub rows", () => {
  const slugs = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

  it("a small catalog is one grid: no curated rows repeating the same cards", () => {
    const all = slugs("p", 14);
    const layout = hubLayout(all, [
      { id: "popular", title: "Most built", slugs: all.slice(0, 6) },
      { id: "cheap", title: "Under $100", slugs: all.slice(0, 6) },
    ]);
    expect(layout).toEqual({ kind: "grid", slugs: all });
  });

  it("a big catalog gets rows, and drops a row that mostly repeats the ones above", () => {
    const all = slugs("p", 60);
    const candidates: HubRowCandidate[] = [
      { id: "popular", title: "Most built", slugs: all.slice(0, 8) },
      { id: "cheap", title: "Under $100", slugs: [...all.slice(0, 5), ...all.slice(20, 23)] }, // 3 of 8 new
      { id: "weekend", title: "Weekend builds", slugs: all.slice(30, 38) },
      { id: "tiny", title: "Too few", slugs: all.slice(50, 52) },
    ];
    const layout = hubLayout(all, candidates);
    expect(layout.kind).toBe("rows");
    if (layout.kind === "rows") expect(layout.rows.map((r) => r.id)).toEqual(["popular", "weekend"]);
  });

  it("falls back to the grid when every row collapses", () => {
    const all = slugs("p", 30);
    expect(hubLayout(all, [{ id: "x", title: "x", slugs: all.slice(0, 2) }]).kind).toBe("grid");
  });
});
