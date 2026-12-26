import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; html: string; replyTo?: string }[] = [];
vi.mock("./core", () => ({
  sendTransactionalEmail: async (p: { to: string; subject: string; html: string; replyTo?: string }) => (sent.push(p), { success: true }),
}));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://storage-network.app" }));

const t = await import("./structureTemplates");
const TOKEN = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  sent.length = 0;
});

const invite = (over: Partial<Parameters<typeof t.sendBuildInviteEmail>[1]> = {}) =>
  t.sendBuildInviteEmail("sam@example.com", {
    builderName: "Sam",
    homeownerName: "Ann Lee",
    homeownerEmail: "ann@example.com",
    kind: "coop",
    designName: "Backyard coop",
    headline: "Chicken coop, 4 × 8 ft",
    message: "Could you build this? <script>alert(1)</script>",
    token: TOKEN,
    unsubscribeUrl: "https://x.test/u",
    ...over,
  });

describe("the invitation to build", () => {
  it("links the design and joining with it, and replies go to the homeowner", async () => {
    await invite();
    const [m] = sent;
    expect(m.subject).toBe("Ann Lee wants you to build their coop");
    expect(m.replyTo).toBe("ann@example.com");
    expect(m.html).toContain(`https://storage-network.app/build/${TOKEN}`);
    expect(m.html).toContain(`https://storage-network.app/join?build=${TOKEN}&amp;next=designer`);
    expect(m.html).toContain("Free to join");
  });
  it("escapes what people typed", async () => {
    await invite({ homeownerName: "<b>Ann</b>" });
    expect(sent[0].html).not.toContain("<script>");
    expect(sent[0].html).toContain("&lt;script&gt;");
    expect(sent[0].html).not.toContain("<b>Ann</b>");
  });
  it("the reminder says it's still waiting and that it's the last", async () => {
    await invite({ reminder: true });
    expect(sent[0].subject).toBe("Ann Lee's coop design is still waiting for you");
    expect(sent[0].html).toContain("we won&rsquo;t send another.");
  });
});

describe("the request to a network builder", () => {
  const data = {
    installerName: "Hill Country Sheds",
    kind: "shed" as const,
    designName: "Garden shed",
    headline: "Shed, 10 × 12 ft",
    homeownerName: "Ann Lee",
    homeownerEmail: "ann@example.com",
    homeownerPhone: "512-555-0100",
    zip: "78701",
    message: null,
    projectId: "p1",
    paid: true,
  };
  it("opens the project when they have the designer", async () => {
    await t.sendBuildRequestToInstaller("bo@example.com", { ...data, hasDesigner: true });
    expect(sent[0].subject).toBe("New shed request from Ann Lee");
    expect(sent[0].replyTo).toBe("ann@example.com");
    expect(sent[0].html).toContain("https://storage-network.app/plans/structures?project=p1");
    expect(sent[0].html).toContain("tel:512-555-0100");
  });
  it("sends them to turn the designer on when they don't", async () => {
    await t.sendBuildRequestToInstaller("bo@example.com", { ...data, hasDesigner: false });
    expect(sent[0].html).toContain("https://storage-network.app/dashboard/designer");
    expect(sent[0].html).not.toContain("?project=p1");
  });
});

describe("homeowner emails", () => {
  it("the $29 receipt links the design and getting it built", async () => {
    await t.sendDesignUnlockedEmail("ann@example.com", { name: "Backyard coop", kind: "coop", headline: "Chicken coop, 4 × 8 ft", token: TOKEN, amountCents: 2900, paidAt: "2026-12-09T12:00:00Z" });
    expect(sent[0].subject).toBe("Your coop design is unlocked");
    expect(sent[0].html).toContain("$29");
    expect(sent[0].html).toContain(`/designs/${TOKEN}#build`);
    expect(sent[0].html).toContain("3D build guide");
    expect(sent[0].html).toContain(`/plans/library?token=${TOKEN}`);
  });
  it("the confirmation says what happens next, by where it went", async () => {
    await t.sendBuildRequestConfirmation("ann@example.com", { homeownerName: "Ann", kind: "coop", designName: "Coop", to: "invite", builderName: "Sam", designUrl: null });
    expect(sent[0].html).toContain("We&rsquo;ll email you when they join");
    await t.sendBuildRequestConfirmation("ann@example.com", { homeownerName: "Ann", kind: "coop", designName: "Coop", to: "network", builderName: "Bo", designUrl: "https://x/designs/t" });
    expect(sent[1].html).toContain("they&rsquo;ll be in touch with a price");
    expect(sent[1].html).toContain("https://x/designs/t");
  });
  it("tells them their builder joined", async () => {
    await t.sendBuilderJoinedEmail("ann@example.com", { homeownerName: "Ann", kind: "shed", designName: "Shed", builderName: "Sam's Carpentry" });
    expect(sent[0].subject).toBe("Sam's Carpentry joined Storage Network to build your shed");
    expect(sent[0].html).toContain("Sam&#39;s Carpentry");
  });
});

describe("designer add-on emails", () => {
  it("welcome, receipt, failed and canceled", async () => {
    await t.sendDesignerWelcomeEmail("bo@example.com", { name: "Bo", waiting: 2 });
    await t.sendDesignerRenewalReceipt("bo@example.com", { name: "Bo", amountCents: 7900, periodStart: "2026-12-01T00:00:00Z", periodEnd: "2027-01-01T00:00:00Z", invoiceUrl: "https://inv" });
    await t.sendDesignerPaymentFailedEmail("bo@example.com", { name: "Bo", amountCents: 3950, nextAttemptAt: null, invoiceUrl: "https://pay", portalUrl: "https://portal" });
    await t.sendDesignerCanceledEmail("bo@example.com", { name: "Bo", projects: 3 });
    expect(sent.map((m) => m.subject)).toEqual([
      "The shed and coop designer is on",
      "Receipt: shed and coop designer, $79",
      "Your designer payment didn't go through",
      "Your shed and coop designer has ended",
    ]);
    expect(sent[0].html).toContain("2 customer designs are waiting");
    expect(sent[2].html).toContain("$39.50");
    expect(sent[2].html).toContain("https://pay");
    expect(sent[3].html).toContain("Your 3 projects are saved");
    expect(sent.every((m) => !/\bAI\b/.test(m.html))).toBe(true);
  });
});
