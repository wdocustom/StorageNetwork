import { describe, expect, it } from "vitest";
import { cleanHelpContext, cleanHelpText, HANDOFF_MARKER, parseAiReply, PLAN_HELP_MAX_CHARS, wantsPerson } from "./plan-help";

describe("parseAiReply", () => {
  it("finds the handoff marker and strips it", () => {
    expect(parseAiReply(`Not sure on that one, a builder will text back here. ${HANDOFF_MARKER}`)).toEqual({
      text: "Not sure on that one, a builder will text back here.",
      handoff: true,
    });
  });
  it("leaves a normal answer alone", () => {
    expect(parseAiReply("Use the #9 × 3\" screws, two per plate end.")).toEqual({
      text: "Use the #9 × 3\" screws, two per plate end.",
      handoff: false,
    });
  });
});

describe("wantsPerson", () => {
  it.each([
    "can I talk to a real person",
    "I want to speak with the owner",
    "are you a bot? I need a human builder",
    "text with someone please",
    "not a bot please",
  ])("hands off: %s", (t) => expect(wantsPerson(t)).toBe(true));
  it.each(["how far apart are the rails", "which screw goes in the plates", "is the top plate 91-1/2 long"])(
    "lets the AI answer: %s",
    (t) => expect(wantsPerson(t)).toBe(false),
  );
});

describe("cleanHelpText", () => {
  it("trims, drops control characters and caps the length", () => {
    expect(cleanHelpText("  hi\u0007 there\n\n\n\nok  ")).toBe("hi there\n\nok");
    expect(cleanHelpText("x".repeat(5000))).toHaveLength(PLAN_HELP_MAX_CHARS);
    expect(cleanHelpText(42)).toBe("");
  });
});

describe("cleanHelpContext", () => {
  it("keeps a short single line or nothing", () => {
    expect(cleanHelpContext("  Module A ·\n Build the Ladder Frames ")).toBe("Module A · Build the Ladder Frames");
    expect(cleanHelpContext("   ")).toBeNull();
    expect(cleanHelpContext(undefined)).toBeNull();
  });
});
