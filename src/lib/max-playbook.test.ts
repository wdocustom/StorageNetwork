import { describe, expect, it } from "vitest";
import { AUDIENCES } from "@/lib/max-audiences";
import { applyChanges, checkChange, checkMessage, checkText, PAY_RULE, type PlaybookChange } from "./max-playbook";

const known = (k: string) => AUDIENCES.some((a) => a.key === k);

describe("guardrails", () => {
  it("blocks payment offers however they're worded", () => {
    for (const t of [
      "Ask about our kickback for every move you send.",
      "We pay a referral fee on each booking.",
      "Movers get a 10% cut of each tote rental they send.",
      "They'll pay you $25 for every customer you refer.",
      "Earn a commission on referrals.",
      "Revenue share available for partners.",
      "Send us customers and get a $20 gift card.",
      "We'll pay movers per referral.",
    ])
      expect(checkText(t), t).toContain("pay");
  });

  it("lets sending work both ways through", () => {
    for (const t of [
      "Your customers pack faster with totes than boxes. They'd love to send movers your way too.",
      "Could we be a resource for your staging clients?",
      "Stagers can use totes themselves when moving decor to and from staging jobs.",
    ])
      expect(checkText(t, { publicText: true, saidToPeople: true }), t).toEqual([]);
  });

  it("keeps links out of comments and AI out of anything said to people", () => {
    expect(checkText("Book at deserttotes.com", { publicText: true })).toContain("link");
    expect(checkText("Book at deserttotes.com", { saidToPeople: true })).not.toContain("link");
    expect(checkText("Our AI found you", { saidToPeople: true })).toContain("ai");
    expect(checkText("Said at the staging fair", { saidToPeople: true })).toEqual([]);
  });

  it("every default audience and rule passes", () => {
    const p = applyChanges([]);
    expect(p.audiences).toHaveLength(AUDIENCES.length);
    expect(p.rules).toContain(PAY_RULE);
    for (const a of AUDIENCES) for (const t of [a.angle, a.hook, a.pitch ?? ""]) expect(checkText(t, { saidToPeople: true }), `${a.key}: ${t}`).toEqual([]);
  });
});

describe("changes", () => {
  it("updates an audience's pitch and flags a kickback", () => {
    const ok = checkChange({ kind: "audience", key: "organizers_stagers", fields: { hook: "Stagers use totes to move decor between jobs, and can offer them to clients." } }, known);
    expect(ok.error).toBeNull();
    expect(ok.flags).toEqual([]);
    const kick = checkChange({ kind: "audience", key: "moving_crews", pitch: "They pay movers a referral fee for every customer." }, known);
    expect(kick.flags).toContain("pay");
  });

  it("needs the whole audience when it's new", () => {
    expect(checkChange({ kind: "audience", key: "home_stagers", fields: { hook: "x" } }, known).error).toMatch(/needs/);
    const full = checkChange(
      {
        kind: "audience",
        key: "home_stagers",
        fields: { label: "Home stagers", who: "Stagers", angle: "We drop off totes.", hook: "Totes help.", pitch: "They drop off totes.", group: "partner", approach: "partner", lookFor: ["home staging"] },
      },
      known,
    );
    expect(full.error).toBeNull();
    const p = applyChanges([full.change!]);
    expect(p.audiences.at(-1)?.key).toBe("home_stagers");
  });

  it("applies changes in order, and never serves a payment offer", () => {
    const changes: PlaybookChange[] = [
      { kind: "audience", key: "moving_crews", fields: { pitch: "First." }, note: null },
      { kind: "audience", key: "moving_crews", fields: { pitch: "Second." }, note: null },
      { kind: "rule", text: "Keep comments under 40 words.", note: null },
      { kind: "rule", text: "Offer movers a referral fee.", note: null },
    ];
    const p = applyChanges(changes);
    expect(p.audiences.find((a) => a.key === "moving_crews")?.pitch).toBe("Second.");
    expect(p.rules).toContain("Keep comments under 40 words.");
    expect(p.rules).not.toContain("Offer movers a referral fee.");
  });
});

describe("checkMessage", () => {
  const posted =
    "Congrats on the listing at 5035 Rochester Drive! Storage Network here, we work with Tote Boss (@calltoteboss), a local moving tote rental based in Gilberts. When your sellers start packing, Tote Boss drops off clean totes and picks them up, with packages starting at $49 for 1 week and free delivery and pickup within 30 miles of Gilberts. Want me to share details you could pass along to them? (calltoteboss.com)";

  it("catches the link, the price and the length in a real comment", () => {
    expect(checkMessage(posted)).toEqual(expect.arrayContaining(["link", "price", "long"]));
  });

  it("passes a short comment with a dotted handle", () => {
    expect(
      checkMessage("Congrats on the listing! Storage Network here: we work with Tote Boss (@calltoteboss), a local moving tote rental in Gilberts. Send us a message and we'll send details to pass along."),
    ).toEqual([]);
    expect(checkMessage("They rent totes in Mesa (@deserttote.co).")).toEqual([]);
  });

  it("allows links and prices in DMs, never payment", () => {
    expect(checkMessage("Here's their site: calltoteboss.com, from $49 a week.", "dm")).toEqual([]);
    expect(checkMessage("We pay a referral fee for each mover you send.", "dm")).toContain("pay");
  });
});
