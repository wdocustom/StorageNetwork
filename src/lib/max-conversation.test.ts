import { describe, expect, it } from "vitest";
import { fingerprint, isBusinessLead, isDirectLink, readMessage, visibleThread } from "./max-conversation";

const now = Date.parse("2026-12-23T05:00:00Z");

describe("readMessage", () => {
  it("needs text and who said it", () => {
    expect(readMessage({ from: "us", text: " Hi! ", at: "2026-12-23T04:00:00Z" }, now)).toEqual({ at: "2026-12-23T04:00:00.000Z", fromUs: true, channel: "dm", text: "Hi!" });
    expect(readMessage({ from: "someone", text: "x" }, now)).toBeNull();
    expect(readMessage({ from: "them", text: "" }, now)).toBeNull();
    expect(readMessage({ from: "them", text: "x", at: "2027-06-01T00:00:00Z" }, now)?.at).toBe(new Date(now).toISOString());
  });

  it("counts a resend once", () => {
    const a = readMessage({ from: "us", text: "Hi", at: "2026-12-23T04:00:10Z" }, now)!;
    const b = readMessage({ from: "us", text: "Hi", at: "2026-12-23T04:00:50Z" }, now)!;
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});

describe("visibleThread", () => {
  const msgs = [
    { at: "2026-12-23T04:02:00Z", fromUs: false, channel: "dm" as const, text: "Sure, my sellers move Jan 10." },
    { at: "2026-12-23T04:00:00Z", fromUs: true, channel: "comment" as const, text: "Congrats on the listing!" },
    { at: "2026-12-23T04:01:00Z", fromUs: false, channel: "comment" as const, text: "Thanks!" },
  ];
  it("keeps their private replies private until they're handed off", () => {
    const before = visibleThread(msgs, false);
    expect(before.map((m) => m.text)).toEqual(["Congrats on the listing!", "Thanks!", null]);
    expect(visibleThread(msgs, true).at(-1)?.text).toBe("Sure, my sellers move Jan 10.");
  });
});

describe("our first message, saved twice", () => {
  it("shows once, as the private message it was", () => {
    const hi = { fromUs: true, text: "Hi team! I'm with Storage Network." };
    const t = visibleThread([{ ...hi, at: "2026-12-23T04:00:51Z", channel: "comment" }, { ...hi, at: "2026-12-23T04:00:00Z", channel: "dm" }], false);
    expect(t).toEqual([{ ...hi, at: "2026-12-23T04:00:00Z", channel: "dm" }]);
    expect(visibleThread([{ ...hi, at: "2026-12-23T04:00:51Z", channel: "comment" }], false)).toHaveLength(1);
  });
  it("knows an inbox link from a post", () => {
    for (const u of ["https://www.instagram.com/direct/t/123", "https://m.me/x", "https://www.facebook.com/messages/t/1"]) expect(isDirectLink(u)).toBe(true);
    for (const u of ["https://www.instagram.com/p/abc", "https://nextdoor.com/p/x#comment-1", "https://www.reddit.com/r/direct_mail/1", null]) expect(isDirectLink(u)).toBe(false);
  });
});

describe("whose replies show right away", () => {
  it("businesses' do, people moving don't", () => {
    expect(isBusinessLead({ kind: "listing_agent" })).toBe(true);
    expect(isBusinessLead({ kind: "audience", approach: "partner" })).toBe(true);
    expect(isBusinessLead({ kind: "audience", approach: "dm", group: "partner" })).toBe(true);
    expect(isBusinessLead({ kind: "audience", approach: "dm", group: "moving" })).toBe(false);
    expect(isBusinessLead({ kind: "moving_post" })).toBe(false);
  });
});
