import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("storefront preview keys", () => {
  beforeAll(() => {
    process.env.REQUEST_LINK_SECRET = "test-secret";
  });

  it("accepts the key signed for the business, and nothing else", async () => {
    const { signStorefrontPreview, isStorefrontPreview } = await import("./storefront-preview");
    const key = signStorefrontPreview("biz-a");
    expect(isStorefrontPreview("biz-a", key)).toBe(true);
    expect(isStorefrontPreview("biz-b", key)).toBe(false);
    expect(isStorefrontPreview("biz-a", key.slice(0, -1) + (key.endsWith("A") ? "B" : "A"))).toBe(false);
    expect(isStorefrontPreview("biz-a", undefined)).toBe(false);
    expect(isStorefrontPreview("biz-a", "")).toBe(false);
  });
});
