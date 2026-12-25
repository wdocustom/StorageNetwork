import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent: { subject: string; html: string; senderName?: string; replyTo?: string }[] = [];
vi.mock("./core", () => ({
  sendTransactionalEmail: async (p: (typeof sent)[number]) => {
    sent.push(p);
    return { success: true };
  },
}));
vi.mock("@/app/actions/fee-engine", () => ({ getDepositLabel: async () => "15%" }));
vi.mock("@/lib/server/push", () => ({ pushToEmail: async () => {} }));

import * as installer from "./installerTemplates";
import { sendWeeklyDigestEmail, sendInstallerWinbackEmail, sendInstallerWinbackFinalEmail } from "./announcementTemplates";
import { sendInstallerTourEmail } from "./installerTourTemplates";
import { sendToteRentalsAddonAnnouncementEmail } from "./toteRentalsAddonTemplate";

const digest = (over = {}) =>
  sendWeeklyDigestEmail({
    email: "pat@example.com",
    displayName: "Pat <b>",
    pageViews: 12,
    quotesCreated: 1,
    leadsReceived: 2,
    jobsCompleted: 1,
    cta: { label: "Share", href: "https://x.co", reason: "Share your link." },
    unsubscribeUrl: "https://x.co/u",
    ...over,
  });
const QUIET = { pageViews: 0, quotesCreated: 0, leadsReceived: 0, jobsCompleted: 0 };
const name = "Sample Racks";
const last = () => sent[sent.length - 1];

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("MARKETING_SENDER_NAME", "Robin");
});
afterEach(() => vi.unstubAllEnvs());

it("signs every scheduled installer email, and never mentions AI or referral pay", async () => {
  const to = "pat@example.com";
  await installer.sendInstallerOnboardingEmail(to, { name });
  await installer.sendOnboardingEmail2_QRCode(to, { name, slug: "sample" });
  await installer.sendOnboardingEmail3_FirstSale(to, { name, slug: "sample" });
  await installer.sendOnboardingEmail4_FirstJobs(to, { name, slug: "sample" });
  await installer.sendInstallerWelcome(name, to);
  await installer.sendProWelcomeEmail(to, { name, slug: "sample", installerId: "1" });
  await sendInstallerTourEmail(1, to, { firstName: "Pat", unsubscribeUrl: "https://x.co/u" });
  await sendInstallerTourEmail(2, to, { firstName: "Pat", unsubscribeUrl: "https://x.co/u" });
  await sendToteRentalsAddonAnnouncementEmail(to, { firstName: "Pat", toteRentalsUrl: "https://x.co", unsubscribeUrl: "https://x.co/u" });
  await digest();
  await digest(QUIET);
  await sendInstallerWinbackEmail({ email: to, displayName: name, away: "3 months", pageViews: 1, leadsReceived: 0, keepUrl: "https://x.co", unsubscribeUrl: "https://x.co/u" });
  await sendInstallerWinbackFinalEmail({ email: to, displayName: name, pauseOn: "January 4", keepUrl: "https://x.co" });
  expect(sent).toHaveLength(13);
  for (const e of sent) {
    expect(e.html, e.subject).toContain("Robin<br>Founder, Storage Network");
    expect(e.senderName).toBe("Robin at Storage Network");
    expect(`${e.subject} ${e.html}`).not.toMatch(/\bAI\b|referral cut|out-of-area|outside your (service )?area/i);
  }
});

it("falls back to the team when no name is set", async () => {
  vi.stubEnv("MARKETING_SENDER_NAME", "");
  await digest();
  expect(last().html).toContain("The Storage Network team");
  expect(last().senderName).toBeUndefined();
});

it("the scorecard shares nobody else's numbers and doesn't claim they never signed in", async () => {
  await digest(QUIET);
  expect(last().html).toContain("quiet week");
  expect(last().html).not.toMatch(/top installers|logged in|competitors/i);
  await digest();
  expect(last().subject).toBe("Your week: 12 views, 2 leads, 1 job");
  expect(last().html).toContain("Pat &lt;b&gt;");
});

it("day 7 counts fee-free jobs without a fake deadline", async () => {
  const day7 = async (o: object) => {
    await installer.sendOnboardingEmail4_FirstJobs("pat@example.com", { name, ...o });
    return last().html;
  };
  expect(await day7({ jobsCompleted: 0 })).toContain("No platform fee on your first 3 jobs");
  expect(await day7({ jobsCompleted: 2 })).toContain("No platform fee on your next job");
  expect(await day7({ jobsCompleted: 3 })).not.toContain("No platform fee");
  expect(await day7({ jobsCompleted: 0, feeFreeJobs: false })).not.toContain("No platform fee");
  expect(await day7({})).not.toMatch(/expire/i);
});
