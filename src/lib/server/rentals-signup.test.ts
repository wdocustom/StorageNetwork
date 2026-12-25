import { beforeAll, describe, expect, it } from "vitest";
import { packPlace } from "./lead-packs";
import { isSetupUnsubscribe, isStorefrontPreview, signSetupUnsubscribe, signStorefrontPreview, storefrontPreviewUrl } from "./storefront-preview";
import { setupEmail, welcomeEmail } from "./tote-business-emails";

const biz = { id: "b1", slug: "pinetotes", name: "Pine <Totes>", hasArea: true, needsLogo: true, introEndsAt: null };

beforeAll(() => {
  process.env.REQUEST_LINK_SECRET = "test-secret";
});

describe("packPlace", () => {
  it("fills in a real city, and leaves regions to the owner", () => {
    expect(packPlace("Mesa, AZ")).toEqual({ city: "Mesa", state: "AZ" });
    expect(packPlace("Phoenix Valley").city).toBe("");
  });
});

describe("signed links", () => {
  it("a preview key and an unsubscribe key don't stand in for each other", () => {
    expect(isStorefrontPreview("b1", signStorefrontPreview("b1"))).toBe(true);
    expect(isStorefrontPreview("b2", signStorefrontPreview("b1"))).toBe(false);
    expect(isStorefrontPreview("b1", signSetupUnsubscribe("b1"))).toBe(false);
    expect(isSetupUnsubscribe("b1", signSetupUnsubscribe("b1"))).toBe(true);
    expect(isSetupUnsubscribe("b1", undefined)).toBe(false);
  });
});

describe("setupEmail", () => {
  it("escapes the name, and always carries the unsubscribe link", async () => {
    for (const step of [1, 2, 3] as const) {
      const e = await setupEmail(step, biz);
      expect(e.html).toContain(e.unsubscribeUrl.replace(/&/g, "&amp;"));
      expect(e.html).not.toContain("Pine <Totes>");
      expect(e.html).not.toMatch(/\bAI\b|referral|commission/i);
    }
  });
  it("day 1 has the preview link, which works before going live", async () => {
    const { getAppUrl } = await import("@/lib/url-helper");
    expect((await setupEmail(1, biz)).html).toContain(storefrontPreviewUrl(getAppUrl(), biz));
  });
});

describe("welcomeEmail", () => {
  it("shows an installer their own rate, not the regular plans", async () => {
    const base = { name: "Pine Racks", slug: "pinetotes", plan: "own_brand" as const, city: "Mesa", previewUrl: "https://example.com/p" };
    const installer = (await welcomeEmail({ ...base, installer: true })).html;
    expect(installer).toContain("$59/month");
    expect(installer).not.toMatch(/\$(89|119)\b/);
    expect((await welcomeEmail(base)).html).toContain("$89");
  });
});
