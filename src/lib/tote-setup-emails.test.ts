import { describe, expect, it } from "vitest";
import { setupEmailDue, type SetupEmailRow } from "./tote-setup-emails";

const NOW = Date.parse("2026-12-20T16:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const row = (over: Partial<SetupEmailRow>): SetupEmailRow => ({
  created_at: ago(24),
  status: "draft",
  setup_email_step: 0,
  setup_email_at: null,
  setup_emails_off: false,
  contact_email: "owner@example.com",
  network_id: null,
  max_only: false,
  ...over,
});

describe("setupEmailDue", () => {
  it("sends on days 1, 3 and 7, then stops", () => {
    expect(setupEmailDue(row({ created_at: ago(5) }), NOW)).toBeNull();
    expect(setupEmailDue(row({}), NOW)).toBe(1);
    expect(setupEmailDue(row({ created_at: ago(48), setup_email_step: 1, setup_email_at: ago(24) }), NOW)).toBeNull();
    expect(setupEmailDue(row({ created_at: ago(72), setup_email_step: 1, setup_email_at: ago(48) }), NOW)).toBe(2);
    expect(setupEmailDue(row({ created_at: ago(168), setup_email_step: 2, setup_email_at: ago(96) }), NOW)).toBe(3);
    expect(setupEmailDue(row({ created_at: ago(200), setup_email_step: 3 }), NOW)).toBeNull();
  });
  it("leaves out anyone from before it, unsubscribed, live, or long gone", () => {
    for (const over of [{ setup_email_step: null }, { setup_emails_off: true }, { status: "live" }, { contact_email: null }, { network_id: "n" }, { max_only: true }, { created_at: ago(24 * 30) }]) {
      expect(setupEmailDue(row(over), NOW)).toBeNull();
    }
  });
  it("never sends two close together after missed days", () => {
    expect(setupEmailDue(row({ created_at: ago(240), setup_email_step: 1, setup_email_at: ago(24) }), NOW)).toBeNull();
  });
});
