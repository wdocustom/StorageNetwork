import { existsSync } from "fs";
import { siteConfig } from "@/config/site";
import { escapeHtml } from "@/utils/escapeHtml";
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
import { SERIES_SUBJECTS, buildSeriesEmail, sendSeriesEmail, type SeriesStep } from "./installerSeries";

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
const STEPS = Object.keys(SERIES_SUBJECTS) as SeriesStep[];
const last = () => sent[sent.length - 1];

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("MARKETING_SENDER_NAME", "Robin");
});
afterEach(() => vi.unstubAllEnvs());

it("signs every scheduled installer email, and never mentions AI or referral pay", async () => {
  const to = "pat@example.com";
  for (const step of STEPS) await sendSeriesEmail(step, to, { profileId: "p1", name, slug: "sample", stripeConnected: true });
  await installer.sendProWelcomeEmail(to, { name, slug: "sample", installerId: "1" });
  await digest();
  await digest(QUIET);
  await sendInstallerWinbackEmail({ email: to, displayName: name, away: "3 months", pageViews: 1, leadsReceived: 0, keepUrl: "https://x.co", unsubscribeUrl: "https://x.co/u" });
  await sendInstallerWinbackFinalEmail({ email: to, displayName: name, pauseOn: "January 4", keepUrl: "https://x.co", unsubscribeUrl: "https://x.co/u" });
  expect(sent).toHaveLength(STEPS.length + 5);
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

it("counts fee-free jobs the way checkout does, without a fake deadline", () => {
  const html = (o: object) => buildSeriesEmail("quote", { profileId: "p1", name, stripeConnected: true, ...o }).html;
  expect(html({ jobsBooked: 0 })).toContain("No platform fee on your first 3 jobs");
  expect(html({ jobsBooked: 2 })).toContain("No platform fee on your next job");
  expect(html({ jobsBooked: 3 })).not.toContain("No platform fee");
  expect(html({ subscribed: true })).not.toContain("No platform fee");
  expect(html({ stripeConnected: false })).toContain("It starts once Stripe is connected");
  expect(html({})).not.toMatch(/expire/i);
});

it("tells them deposits can't reach them until Stripe is connected, only while that's so", () => {
  for (const step of ["page", "post", "quote"] as const) {
    expect(buildSeriesEmail(step, { profileId: "p1", name, stripeConnected: false }).html).toContain(escapeHtml("Stripe isn't connected yet"));
    expect(buildSeriesEmail(step, { profileId: "p1", name, stripeConnected: true }).html).not.toContain("connected yet");
  }
});

it("every series email meets the marketing standards", () => {
  for (const step of STEPS) {
    const e = buildSeriesEmail(step, { profileId: "p1", name: "<b>Pat", slug: "sample" });
    expect(e.html, step).toContain(siteConfig.mailingAddress);
    expect(e.html).toContain("/api/unsubscribe-digest?id=p1");
    expect(e.text).toContain("/api/unsubscribe-digest?id=p1");
    expect(e.html).not.toContain("<b>Pat");
    expect(e.html.length).toBeLessThan(50_000);
    const image = e.html.match(/\/email\/installer\/[\w-]+\.png/)?.[0];
    expect(existsSync(`public${image}`), image).toBe(true);
    expect(SERIES_SUBJECTS[step]).toHaveLength(3);
    for (const s of SERIES_SUBJECTS[step]) {
      expect(s.subject.length, s.subject).toBeLessThanOrEqual(45);
      expect(s.preheader.length, s.preheader).toBeGreaterThanOrEqual(40);
      expect(s.preheader.length, s.preheader).toBeLessThanOrEqual(90);
    }
  }
});
