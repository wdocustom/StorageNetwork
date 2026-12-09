import { describe, expect, it } from "vitest";
import { HOMEOWNER_FAQ, INSTALLER_FAQ, structuresJsonLd } from "./structures";

describe("sheds and coops JSON-LD", () => {
  it("lists the three offers and every question on the page", () => {
    const [app, faq] = structuresJsonLd();
    expect(app).toMatchObject({ "@type": "WebApplication" });
    expect((app.offers as { price: string }[]).map((o) => o.price)).toEqual(["0", "29.00", "79.00"]);
    expect(faq.mainEntity).toHaveLength(HOMEOWNER_FAQ.length + INSTALLER_FAQ.length);
  });
  it("says the prices the offer uses", () => {
    const text = [...HOMEOWNER_FAQ, ...INSTALLER_FAQ].map((f) => f.a).join(" ");
    expect(text).toContain("$29");
    expect(text).toContain("$79/month");
    expect(text).toContain("50% off their first 3 months, $39.50/month");
  });
});
