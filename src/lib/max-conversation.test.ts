import { describe, expect, it } from "vitest";
import { fingerprint, readMessage, visibleThread } from "./max-conversation";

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
