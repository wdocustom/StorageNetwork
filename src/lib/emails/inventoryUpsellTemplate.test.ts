import { existsSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { INVENTORY_UPSELL_SUBJECTS, buildInventoryUpsellEmail, inventoryUpsellUrl, type InventoryUpsellData } from "./inventoryUpsellTemplate";

const data: InventoryUpsellData = {
  customerName: "Pat Smith",
  designName: "4×4 Tote Organizer",
  accessToken: "11111111-1111-4111-8111-111111111111",
  sendId: "22222222-2222-4222-8222-222222222222",
  senderName: "Alex",
};

describe("Smart Inventory upsell email", () => {
  const { html, text } = buildInventoryUpsellEmail(data);

  it("opens their inventory page, tagged, with the price in both versions", () => {
    const url = inventoryUpsellUrl(data.accessToken);
    expect(url).toContain(`/plans/inventory?token=${data.accessToken}&utm_source=inventory_upsell_email`);
    expect(text).toContain(url);
    expect(html).toContain(url.replace(/&/g, "&amp;"));
    for (const body of [html, text]) expect(body).toContain("$5");
  });

  it("has the unsubscribe link and mailing address in both versions", () => {
    for (const body of [html, text]) {
      expect(body).toContain(`/api/unsubscribe-marketing?token=${data.sendId}`);
      expect(body).toContain("Omaha, NE");
    }
  });

  it("escapes customer values, never says AI, and stays small", () => {
    expect(buildInventoryUpsellEmail({ ...data, customerName: "<b>Pat", designName: "<i>rack" }).html).not.toMatch(/<b>Pat|<i>rack/);
    expect(text).not.toMatch(/\bAI\b/);
    expect(Buffer.byteLength(html)).toBeLessThan(50_000);
  });

  it("reads right without a name or design", () => {
    const t = buildInventoryUpsellEmail({ ...data, customerName: null, designName: null }).text;
    expect(t).toContain("Hi there,");
    expect(t).toContain("the plans for your tote rack");
  });

  it("keeps subjects and previews to length, with no unfilled price", () => {
    INVENTORY_UPSELL_SUBJECTS.forEach((s, i) => {
      expect(s.subject.length).toBeLessThanOrEqual(45);
      expect(s.preheader.length).toBeGreaterThanOrEqual(40);
      expect(s.preheader.length).toBeLessThanOrEqual(90);
      expect(buildInventoryUpsellEmail(data, i).html).not.toContain("$PRICE");
    });
  });

  it("only points at images that exist", () => {
    for (const [, src] of html.matchAll(/src="https?:\/\/[^/"]+([^"]+)"/g)) expect(existsSync(path.resolve("public", src.slice(1))), src).toBe(true);
  });
});
