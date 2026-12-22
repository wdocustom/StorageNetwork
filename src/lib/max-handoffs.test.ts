import { describe, expect, it } from "vitest";
import { handoffLines, handoffSubject, parseHandoff } from "./max-handoffs";

const NOW = new Date("2026-12-20T12:00:00Z");
const base = { key: "grok-123", zip: "68105", email: "Sam@Example.com", name: "Sam Lee" };

describe("parseHandoff", () => {
  it("accepts a ready hand-off and cleans it up", () => {
    const r = parseHandoff({ ...base, moveDate: "2027-01-10", homeSize: "2br", worries: ["stairs", "nope", "stairs"], contactBy: "call", source: "Facebook" }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.handoff).toMatchObject({ externalKey: "grok-123", email: "sam@example.com", readiness: "ready", totes: 30, worries: ["stairs"], contactBy: "call", source: "facebook" });
  });

  it("names what's missing", () => {
    expect(parseHandoff({ zip: "68105", email: "a@b.co" }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("key") });
    expect(parseHandoff({ key: "k", email: "a@b.co" }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("whose customer") });
    expect(parseHandoff({ key: "k", zip: "68105" }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("way to reach") });
    expect(parseHandoff({ ...base, moveDate: "2026-01-01" }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("past") });
    expect(parseHandoff({ ...base, email: "not an email" }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("email") });
  });

  it("takes a handle or conversation link when there's no email or phone", () => {
    const r = parseHandoff({ key: "k", zip: "68105", handle: "@samlee", conversationUrl: "https://facebook.com/messages/t/1" }, NOW);
    expect(r.ok).toBe(true);
  });

  it("never offers texting", () => {
    const r = parseHandoff({ ...base, contactBy: "text" }, NOW);
    expect(r.ok && r.handoff.contactBy).toBeNull();
  });
});

describe("what the business reads", () => {
  const r = parseHandoff({ ...base, phone: "402-555-0100", moveDate: "2027-01-10", toZip: "68131", homeSize: "3br", worries: ["timing"], contactBy: "call" }, NOW);
  if (!r.ok) throw new Error("bad fixture");
  it("puts how to reach them first", () => {
    const lines = handoffLines(r.handoff, { name: "Large", totes: 50, from: "$149" });
    expect(lines[0]).toEqual({ label: "Reach them", value: "(402) 555-0100, sam@example.com (prefers a call)" });
    expect(lines.map((l) => l.label)).toEqual(["Reach them", "Move date", "Moving", "Home", "Fits", "On their mind"]);
    expect(lines.find((l) => l.label === "Moving")!.value).toBe("From 68105 to 68131");
  });
  it("subjects say ready, now ready or planning", () => {
    expect(handoffSubject(r.handoff, false)).toBe("Ready to book: Sam Lee, moving Sun, Jan 10");
    expect(handoffSubject(r.handoff, true)).toMatch(/^Now ready to book/);
    expect(handoffSubject({ ...r.handoff, readiness: "planning" }, false)).toMatch(/^Planning a move/);
  });
});

describe("handoffLines: where we found them", () => {
  const base = { email: null, phone: null, handle: null, contactBy: null, moveDate: null, zip: null, toZip: null, homeSize: null, totes: null, worries: [], readiness: "ready" as const };
  it("names the place and the kind of person", () => {
    expect(handoffLines({ ...base, source: "facebook", audience: "box_seekers" }).at(-1)).toEqual({ label: "Found", value: "Facebook, looking for boxes" });
    expect(handoffLines({ ...base, source: "realtor referral", audience: "under_contract" }).at(-1)).toEqual({ label: "Found", value: "Realtor referral, under contract or just closed" });
    expect(handoffLines({ ...base, source: null, audience: "downsizing" }).at(-1)?.value).toBe("Downsizing and senior moves");
    expect(handoffLines({ ...base, source: null, audience: null }).some((l) => l.label === "Found")).toBe(false);
  });
});
