import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "@/config/site";
import { parseTotePlanDesign } from "@/lib/tote-plans";

const sent: { html: string; headers?: Record<string, string> }[] = [];
vi.mock("./core", () => ({ sendTransactionalEmail: async (m: (typeof sent)[number]) => (sent.push(m), { success: true }) }));

const { sendDesignComebackEmail } = await import("./designComebackTemplates");
const { sendDesignSaleEmail } = await import("./designSaleTemplates");
const { sendPlanReviewRequestEmail } = await import("./planReviewTemplates");
const { sendAbandonedCartEmail, sendCleanoutUpsellEmail } = await import("./customerTemplates");
const { sendClientReferralEmail } = await import("./referralPartnerTemplates");
const { sendWeeklyDigestEmail, sendInstallerWinbackEmail, sendInstallerWinbackFinalEmail } = await import("./announcementTemplates");
const { mailingLine, marketingUnsubscribeUrl } = await import("./marketingLayout");

const id = "22222222-2222-4222-8222-222222222222";
const to = "pat@x.co";
const design = parseTotePlanDesign({ units: [{ cols: 4, rows: 4, toteType: "HDX", hasWheels: true, hasTop: true }] })!;
const lead = marketingUnsubscribeUrl(id, "lead");
const digest = "https://x.test/api/unsubscribe-digest?id=1";
const installer = { email: to, displayName: "Pat's Racks", unsubscribeUrl: digest };

const EMAILS: [string, string, () => Promise<unknown>][] = [
  ["design come-back", marketingUnsubscribeUrl(id), () => sendDesignComebackEmail(to, { design, link: "https://x.test/d", priceCents: 1400, sendId: id })],
  ["design sale", marketingUnsubscribeUrl(id), () => sendDesignSaleEmail(to, { design, link: "https://x.test/d", sendId: id })],
  ["plan review", marketingUnsubscribeUrl(id, "purchase"), () => sendPlanReviewRequestEmail(to, { accessToken: "t", designName: "4×4", jigOffer: true, unsubscribeUrl: marketingUnsubscribeUrl(id, "purchase") })],
  ["saved build", lead, () => sendAbandonedCartEmail(to, { customerName: "Pat", totalPrice: 700, depositAmount: 100, resumeUrl: "https://x.test/p", unsubscribeUrl: lead })],
  [
    "add-ons before an install",
    lead,
    () =>
      sendCleanoutUpsellEmail({
        customerName: "Pat",
        customerEmail: to,
        installerName: "Racks",
        leadId: id,
        scheduledDate: "2027-01-04",
        services: [{ id: "cleanout_s", name: "Clean out", description: "Haul away", price: 200 }],
        unsubscribeUrl: lead,
      }),
  ],
  [
    "partner referral",
    marketingUnsubscribeUrl(id, "partner"),
    () =>
      sendClientReferralEmail(to, {
        clientName: "Pat",
        partnerName: "<b>Jo",
        partnerEmail: null,
        installerName: "Racks",
        discountText: null,
        linkUrl: "https://x.test/r/a",
        note: null,
        unsubscribeUrl: marketingUnsubscribeUrl(id, "partner"),
      }),
  ],
  ["weekly scorecard", digest, () => sendWeeklyDigestEmail({ ...installer, pageViews: 1, quotesCreated: 0, leadsReceived: 0, jobsCompleted: 0, cta: { label: "Go", href: "https://x.test", reason: "Because." } })],
  ["win-back", digest, () => sendInstallerWinbackEmail({ ...installer, away: "3 months", pageViews: 1, leadsReceived: 0, keepUrl: "https://x.test/k" })],
  ["last win-back", digest, () => sendInstallerWinbackFinalEmail({ ...installer, pauseOn: "January 4", keepUrl: "https://x.test/k" })],
];

describe("promotional emails outside the marketing layout", () => {
  beforeEach(() => void (sent.length = 0));

  it.each(EMAILS)("%s: unsubscribe link and one-click headers, no address", async (_, url, send) => {
    await send();
    expect(sent).toHaveLength(1);
    const { html, headers } = sent[0];
    expect(html).toContain(`href="${url.replace(/&/g, "&amp;")}"`);
    expect(html).not.toMatch(/Omaha/);
    expect(headers).toMatchObject({ "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect(html).not.toContain("<b>Jo");
  });
});

it("shows a mailing address only once one is set", () => {
  expect(mailingLine(" · ")).toBe("Storage Network");
  const spy = vi.spyOn(siteConfig, "mailingAddress", "get" as never);
  spy.mockReturnValue("PO Box 100, Sampletown" as never);
  expect(mailingLine(" · ")).toBe("Storage Network · PO Box 100, Sampletown");
  spy.mockRestore();
});
