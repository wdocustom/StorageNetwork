import { describe, expect, it } from "vitest";
import { awayFor, winbackStep, type WinbackProfile } from "./winback";

const now = new Date("2026-12-21T09:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();
const base = (over: Partial<WinbackProfile> = {}): WinbackProfile => ({
  created_at: ago(300),
  last_login_at: ago(10),
  winback_sent_at: null,
  winback_final_sent_at: null,
  winback_kept_at: null,
  ...over,
});

describe("winbackStep", () => {
  it("keeps the digest for anyone around in the last 60 days", () => {
    expect(winbackStep(base(), now)).toBe("digest");
    expect(winbackStep(base({ last_login_at: ago(59) }), now)).toBe("digest");
    // New accounts that never stamped a login count from when they joined
    expect(winbackStep(base({ last_login_at: null, created_at: ago(20) }), now)).toBe("digest");
  });

  it("sends the win-back once they've been away 60 days", () => {
    expect(winbackStep(base({ last_login_at: ago(60) }), now)).toBe("winback");
    expect(winbackStep(base({ last_login_at: null, created_at: ago(280) }), now)).toBe("winback");
  });

  it("waits two weeks, then sends the last notice, then pauses a week later", () => {
    expect(winbackStep(base({ last_login_at: ago(90), winback_sent_at: ago(7) }), now)).toBe("wait");
    expect(winbackStep(base({ last_login_at: ago(90), winback_sent_at: ago(14) }), now)).toBe("final");
    expect(winbackStep(base({ last_login_at: ago(90), winback_sent_at: ago(21), winback_final_sent_at: ago(6) }), now)).toBe("wait");
    expect(winbackStep(base({ last_login_at: ago(90), winback_sent_at: ago(21), winback_final_sent_at: ago(7) }), now)).toBe("pause");
  });

  it("starts over when they tapped Keep my emails coming", () => {
    // Kept 10 days ago: active again, so the digest
    expect(winbackStep(base({ last_login_at: ago(200), winback_sent_at: ago(30), winback_final_sent_at: ago(16), winback_kept_at: ago(10) }), now)).toBe("digest");
    // Kept long ago and gone quiet again: a fresh sequence, not an old one's pause
    expect(winbackStep(base({ last_login_at: ago(300), winback_sent_at: ago(200), winback_final_sent_at: ago(186), winback_kept_at: ago(180) }), now)).toBe("winback");
  });
});

describe("awayFor", () => {
  it("says months past 60 days, weeks before", () => {
    expect(awayFor(base({ last_login_at: ago(95) }), now)).toBe("3 months");
    expect(awayFor(base({ last_login_at: ago(40) }), now)).toBe("5 weeks");
  });
});
