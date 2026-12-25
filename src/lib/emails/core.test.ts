/**
 * Everything sends through Cloudflare Email Sending (the EMAIL binding).
 * Temporary errors are retried; there is no other provider.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let cfEnv: Record<string, unknown> = {};
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: cfEnv }) }));

const { sendTransactionalEmail, isUndeliverableEmail } = await import("./core");

let sent: Record<string, unknown>[];
/** Errors to throw, one per attempt, before a send works */
let failures: unknown[];
let attempts: number;

beforeEach(() => {
  sent = [];
  failures = [];
  attempts = 0;
  cfEnv = {
    EMAIL: {
      send: async (m: Record<string, unknown>) => {
        attempts++;
        if (failures.length) throw failures.shift();
        sent.push(m);
        return { messageId: "cf_1" };
      },
    },
  };
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const coded = (code: string) => Object.assign(new Error(code), { code });
const mail = { to: "pat@customer.test-mail.com", subject: "Hi", html: "<p>x</p>" };
async function go(p: Parameters<typeof sendTransactionalEmail>[0]) {
  const r = sendTransactionalEmail(p);
  await vi.runAllTimersAsync();
  return r;
}

describe("sendTransactionalEmail", () => {
  it("sends with the sender, reply-to, headers and plain text", async () => {
    const extra = { text: "x", replyTo: "owner@demo.com", headers: { "List-Unsubscribe": "<https://x/u>" } };
    expect(await go({ ...mail, ...extra, senderName: "Demo Totes" })).toEqual({ success: true, messageId: "cf_1" });
    expect(sent[0]).toMatchObject({ ...mail, ...extra, from: { name: "Demo Totes", email: "orders@storage-network.app" } });
  });

  it("shows Canadian amounts in the plain text too", async () => {
    await go({ ...mail, html: "$5", text: "$5", currency: "cad" });
    expect(sent[0]).toMatchObject({ html: "CA$5", text: "CA$5" });
  });

  it("sends attachments as bytes with the full content type", async () => {
    await go({
      ...mail,
      attachments: [
        { filename: "invite.ics", content: Buffer.from("BEGIN:VCALENDAR"), content_type: "text/calendar; charset=UTF-8; method=REQUEST" },
        { filename: "note.txt", content: "plain" },
      ],
    });
    const [a, b] = sent[0].attachments as { type: string; disposition: string; content: Uint8Array }[];
    expect(a).toMatchObject({ disposition: "attachment", type: "text/calendar; charset=UTF-8; method=REQUEST" });
    expect(new TextDecoder().decode(a.content)).toBe("BEGIN:VCALENDAR");
    expect(new TextDecoder().decode(b.content)).toBe("plain");
  });

  it("retries temporary errors until it goes", async () => {
    failures = [coded("E_INTERNAL_SERVER_ERROR"), new Error("connection lost")];
    expect((await go(mail)).success).toBe(true);
    expect(attempts).toBe(3);
    expect(sent).toHaveLength(1);
  });

  it("gives up after three tries and says why", async () => {
    failures = Array.from({ length: 5 }, () => coded("E_RATE_LIMIT_EXCEEDED"));
    expect(await go(mail)).toEqual({ success: false, error: "E_RATE_LIMIT_EXCEEDED" });
    expect(attempts).toBe(3);
  });

  it("doesn't retry what would only fail again", async () => {
    for (const err of [coded("E_RECIPIENT_SUPPRESSED"), coded("E_DAILY_LIMIT_EXCEEDED"), new TypeError("bad message")]) {
      attempts = 0;
      failures = [err];
      expect((await go(mail)).success).toBe(false);
      expect(attempts).toBe(1);
    }
  });

  it("fails cleanly without the binding", async () => {
    cfEnv = {};
    vi.stubEnv("NODE_ENV", "production");
    expect((await go(mail)).success).toBe(false);
  });
});

describe("demo addresses", () => {
  it("never sends to reserved example domains (seed and demo data)", async () => {
    expect(isUndeliverableEmail("emily.carter@example.com")).toBe(true);
    expect(isUndeliverableEmail("a@mail.example.org")).toBe(true);
    expect(isUndeliverableEmail("a@foo.test")).toBe(true);
    expect(isUndeliverableEmail("pat@gmail.com")).toBe(false);
    expect(isUndeliverableEmail("pat@examples.com")).toBe(false);
    await go({ ...mail, to: "emily.carter@example.com" });
    expect(attempts).toBe(0);
  });
});
