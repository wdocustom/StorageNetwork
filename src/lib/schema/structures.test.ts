import { describe, expect, it } from "vitest";
import { HOMEOWNER_FAQ, INSTALLER_FAQ, installerDesignerJsonLd, structuresJsonLd } from "./structures";

describe("sheds and coops JSON-LD", () => {
  it("lists each page's offers and every question on it", () => {
    const [app, faq] = structuresJsonLd();
    expect(app).toMatchObject({ "@type": "WebApplication", url: "https://storage-network.app/plans/sheds-and-coops" });
    expect((app.offers as { price: string }[]).map((o) => o.price)).toEqual(["0", "39.00"]);
    expect(faq.mainEntity).toHaveLength(HOMEOWNER_FAQ.length);
    const [pro, proFaq] = installerDesignerJsonLd();
    expect(pro).toMatchObject({ url: "https://storage-network.app/pro" });
    expect((pro.offers as { price: string }[]).map((o) => o.price)).toEqual(["79.00"]);
    expect(proFaq.mainEntity).toHaveLength(INSTALLER_FAQ.length);
  });
  it("says the prices the offer uses", () => {
    const text = [...HOMEOWNER_FAQ, ...INSTALLER_FAQ].map((f) => f.a).join(" ");
    expect(text).toContain("$39");
    expect(text).toContain("$79/month");
    expect(text).toContain("50% off their first 3 months, $39.50/month");
  });
});

describe("the coop and shed pages", async () => {
  const { KIND_PAGES, kindJsonLd } = await import("./structure-kinds");
  const { PRESETS } = await import("@/lib/structures/presets");
  it("start from real presets of their own kind", () => {
    for (const page of Object.values(KIND_PAGES)) for (const s of page.sizes) expect(PRESETS[s.preset].kind).toBe(page.kind);
  });
  it("say in JSON-LD what the page says", () => {
    const page = KIND_PAGES["chicken-coops"];
    const [web, crumbs, faq] = kindJsonLd(page);
    expect(web).toMatchObject({ "@type": "WebPage", url: "https://storage-network.app/plans/sheds-and-coops/chicken-coops" });
    expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
    expect(faq.mainEntity).toHaveLength(page.faq.length);
    expect(page.keywords).toContain("DIY chicken coop plans");
  });
});
