import { describe, expect, it } from "vitest";
import { MINI_UPSELL_SUBJECTS, buildMiniUpsellEmail, miniUpsellUrl, type MiniUpsellData } from "./miniUpsellTemplate";

const data: MiniUpsellData = {
  customerName: "Pat <b>Smith",
  designName: "4×4 Tote Organizer",
  accessToken: "11111111-1111-4111-8111-111111111111",
  sendId: "22222222-2222-4222-8222-222222222222",
  senderName: "Alex",
  quote: "Easy to follow.",
};

describe("Mini plans upsell email", () => {
  const { html, text } = buildMiniUpsellEmail(data);

  it("links to the Mini designer with their owner price, tagged", () => {
    const url = miniUpsellUrl(data.accessToken);
    expect(url).toContain(`member=${data.accessToken}`);
    expect(url).toContain("design=M4x4t");
    expect(url).toContain("utm_source=mini_upsell_email");
    expect(text).toContain(url);
    expect(html).toContain(url.replace(/&/g, "&amp;"));
  });

  it("shows the owner price beside the regular one, in both versions", () => {
    for (const body of [html, text]) {
      expect(body).toContain("$9");
      expect(body).toContain("$12");
    }
  });

  it("has the unsubscribe link and mailing address in both versions", () => {
    for (const body of [html, text]) {
      expect(body).toContain(`/api/unsubscribe-marketing?token=${data.sendId}`);
      expect(body).toContain("Omaha, NE");
    }
  });

  it("escapes names and stays small enough that Gmail won't clip it", () => {
    expect(buildMiniUpsellEmail({ ...data, customerName: "<b>Pat", designName: "<i>rack" }).html).not.toMatch(/<b>Pat|<i>rack/);
    expect(Buffer.byteLength(html)).toBeLessThan(50_000);
  });

  it("leaves the quote out when there isn't one", () => {
    const none = buildMiniUpsellEmail({ ...data, quote: null });
    expect(none.html + none.text).not.toContain("Verified buyer");
  });

  it("fills in every subject and preview text at a sensible length", () => {
    MINI_UPSELL_SUBJECTS.forEach((_, i) => {
      const e = buildMiniUpsellEmail(data, i);
      expect(e.subject + e.html + e.text).not.toMatch(/\$OWNER|\$REGULAR|undefined|null/);
      expect(e.subject.length).toBeLessThanOrEqual(45);
      const pre = MINI_UPSELL_SUBJECTS[i].preheader.length;
      expect(pre).toBeGreaterThanOrEqual(40);
      expect(pre).toBeLessThanOrEqual(90);
    });
  });
});
