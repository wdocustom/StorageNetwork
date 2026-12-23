import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/content/plans/categories";
import {
  ALL_ITEMS,
  RESERVED_PLAN_SLUGS,
  hubLayout,
  isInstallable,
  CATEGORIES_WITH_OWN_PAGES,
  designerHref,
  itemPath,
  publishedItems,
  legacyRedirects,
  offerFor,
  visibleCategories,
  type HubRowCandidate,
} from "@/lib/catalog";
import { ENGINES, isMiniPreset } from "@/lib/catalog/engines";
import { OFFERS } from "@/lib/catalog/offers";
import { catalogFacts } from "@/lib/server/catalog-facts";
import { getPlanPage, planPageHref } from "@/lib/plan-pages";
import { skillLabel, timeLabel } from "@/lib/catalog/types";
import { feetInches } from "@/lib/catalog/format";
// @ts-expect-error — plain JavaScript, read by next.config.mjs
import { AD_CLICK_PARAMS, PLAN_PAGE_REDIRECTS, TOTE_RACKS, planRedirects } from "../../config/plan-redirects.mjs";

const APP_PLANS = path.join(process.cwd(), "src/app/plans");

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

  it("next.config redirects every old path, permanently, to the plan's page", () => {
    expect(PLAN_PAGE_REDIRECTS).toEqual(legacyRedirects());
    const all = planRedirects() as { source: string; destination: string; permanent: boolean; has?: unknown }[];
    for (const r of legacyRedirects()) expect(all).toContainEqual({ ...r, permanent: true });
    // Bare /plans is the hub now: only /plans with a tote link's params goes to the designer
    expect(all.filter((r) => r.source === "/plans" && !r.has)).toEqual([]);
    // An ad from any network (its click id on the link) opens the tote designer, not the hub
    for (const key of ["fbclid", "gclid", "ttclid", "msclkid", "twclid", "li_fat_id", "epik", "utm_source"]) {
      expect(all, key).toContainEqual({ source: "/plans", has: [{ type: "query", key }], destination: TOTE_RACKS, permanent: false });
    }
    expect(AD_CLICK_PARAMS).toContain("ttclid");
    // Our own email and library links tag the hub with ?from=, which must stay on the hub
    expect(all.some((r) => r.source === "/plans" && JSON.stringify(r.has).includes('"from"'))).toBe(false);
    expect(all).toContainEqual({ source: "/sheds-and-coops", destination: "/plans/sheds-and-coops", permanent: true });
  });

  it("shed, coop and chair ads open their own page; tote ads stay on the tote designer", () => {
    type Rule = { source: string; destination: string; has?: { key: string; value?: string }[]; missing?: { key: string }[] };
    const rules = (planRedirects() as Rule[]).filter((r) => r.source === "/plans");
    // First match wins, matched the way Next.js does: ^value$
    const to = (query: string) => {
      const q = new URLSearchParams(query);
      return rules.find(
        (r) =>
          (r.has ?? []).every((h) => q.has(h.key) && (h.value === undefined || new RegExp(`^${h.value}$`).test(q.get(h.key)!))) &&
          (r.missing ?? []).every((m) => !q.has(m.key)),
      )?.destination;
    };
    const SHED = "/plans/sheds-and-coops/sheds";
    const COOP = "/plans/sheds-and-coops/chicken-coops";
    expect(to("utm_source=fb&utm_campaign=120251277310860194&for=shed&fbclid=x")).toBe(SHED);
    expect(to("for=Coops")).toBe(COOP);
    expect(to("utm_source=video&utm_campaign=shed-spring")).toBe(SHED);
    expect(to("utm_source=fb&utm_content=Coops%20%7C%20video%202")).toBe(COOP);
    expect(to("utm_campaign=chair_july")).toBe("/plans/outdoor/adirondack-chair");
    expect(to("utm_campaign=clean-out-your-shed")).toBe(TOTE_RACKS);
    expect(to("utm_campaign=cooper-garage")).toBe(TOTE_RACKS);
    expect(to("utm_source=fb&utm_campaign=120251277310860194&fbclid=x")).toBe(TOTE_RACKS);
    expect(to("utm_campaign=shed-spring&design=H4x4t")).toBe(TOTE_RACKS);
    expect(to("from=library")).toBeUndefined();
    for (const p of ["/plans/sheds-and-coops/sheds", "/plans/sheds-and-coops/chicken-coops"]) {
      expect(existsSync(path.join(APP_PLANS, p.replace("/plans/", ""), "page.tsx")), p).toBe(true);
    }
  });

  it("every published plan has a page at its URL", () => {
    for (const item of publishedItems()) {
      const own = existsSync(path.join(APP_PLANS, item.primaryCategory, item.slug, "page.tsx"));
      if (item.kind === "fixed") expect(own || !!getPlanPage(item.slug), item.slug).toBe(true);
      // A configurable plan uses the [item] route: nothing of the same name may shadow it
      else expect(own, item.slug).toBe(false);
    }
    for (const slug of CATEGORIES_WITH_OWN_PAGES) {
      expect(existsSync(path.join(APP_PLANS, slug, "page.tsx")), slug).toBe(true);
      expect(existsSync(path.join(APP_PLANS, slug, "[item]", "page.tsx")), slug).toBe(true);
    }
    // Folders beside an [item] route are pages of their own, never a plan's slug by accident
    for (const slug of CATEGORIES_WITH_OWN_PAGES) {
      const folders = readdirSync(path.join(APP_PLANS, slug), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("["));
      for (const f of folders) {
        const item = ALL_ITEMS.find((i) => i.slug === f.name);
        if (item) expect(item.kind, `${slug}/${f.name}`).toBe("fixed");
      }
    }
    expect(planPageHref("adirondack-chair")).toBe("/plans/outdoor/adirondack-chair");
  });

  it("configurable plans open their designer pre-loaded; fixed plans are bought on their page", () => {
    const by = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug)!;
    expect(designerHref(by("ladder-jig"))).toBeNull();
    expect(designerHref(by("8x10-garden-shed"))).toBe("/plans/structures?start=shed-8x10");
    expect(designerHref(by("mini-tote-rack"))).toMatch(/^\/plans\/tote-racks\?design=M4x4t/);
    expect(itemPath(by("mini-tote-rack"))).toBe("/plans/tote-racks/mini-tote-rack");
  });

  it("every published plan says its skill and build time", () => {
    for (const item of publishedItems()) {
      expect(skillLabel(item.facts.skill), item.slug).toBeTruthy();
      expect(timeLabel(item.facts), item.slug).toBeTruthy();
    }
    const by = (slug: string) => ALL_ITEMS.find((i) => i.slug === slug)!;
    expect(skillLabel(by("10x12-storage-shed").facts.skill)).toBe("Intermediate–Advanced");
    expect(timeLabel(by("4x8-raised-chicken-coop").facts)).toBe("1–2 weekends (8–16 hrs)");
    expect(timeLabel(by("ladder-jig").facts)).toBe("1–2 hrs");
    expect(skillLabel(by("adirondack-chair").facts.skill)).toBe("Beginner–Intermediate");
    expect(feetInches(78)).toBe("6′6″");
    expect(feetInches(96)).toBe("8′");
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
