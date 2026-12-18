/**
 * Cloudflare Email Sending first (the EMAIL binding), Resend as the backup.
 *
 * Resend is called straight through its API (no SDK). The request must carry
 * reply_to (the SDK's v6 field mapping used to drop it, so replies to a
 * business's email went to our sender address) and attachments as base64
 * with their content type (calendar invites).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Worker's bindings: none unless a test sets them
let cfEnv: Record<string, unknown> = {};
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: cfEnv }) }));

const { sendTransactionalEmail } = await import("./core");

let calls: { url: string; init: RequestInit }[];
let reply: { status: number; body: unknown };

beforeEach(() => {
  calls = [];
  reply = { status: 200, body: { id: "em_1" } };
  cfEnv = {};
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sent = () => JSON.parse(calls[0].init.body as string);

describe("sendTransactionalEmail", () => {
  it("posts to Resend with the key, the sender, and reply_to", async () => {
    const r = await sendTransactionalEmail({ to: "pat@customer.test-mail.com", subject: "Hi", html: "<p>x</p>", senderName: "Demo Totes", replyTo: "owner@demo.com" });
    expect(r).toEqual({ success: true, messageId: "em_1" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer re_test");
    expect(sent()).toMatchObject({ to: ["pat@customer.test-mail.com"], subject: "Hi", html: "<p>x</p>", reply_to: "owner@demo.com" });
    expect(sent().from).toMatch(/^Demo Totes </);
  });

  it("sends attachments as base64 with their content type", async () => {
    await sendTransactionalEmail({
      to: "pat@customer.test-mail.com",
      subject: "Invite",
      html: "x",
      attachments: [
        { filename: "invite.ics", content: Buffer.from("BEGIN:VCALENDAR", "utf8"), content_type: "text/calendar; method=REQUEST" },
        { filename: "note.txt", content: "plain text" },
      ],
    });
    expect(sent().attachments).toEqual([
      { filename: "invite.ics", content: Buffer.from("BEGIN:VCALENDAR").toString("base64"), content_type: "text/calendar; method=REQUEST" },
      { filename: "note.txt", content: Buffer.from("plain text").toString("base64") },
    ]);
  });

  it("reports Resend's error message", async () => {
    reply = { status: 422, body: { message: "Invalid `to` field" } };
    expect(await sendTransactionalEmail({ to: "bad", subject: "s", html: "h" })).toEqual({ success: false, error: "Invalid `to` field" });
  });

  it("fails cleanly without a key", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect((await sendTransactionalEmail({ to: "a@b.co", subject: "s", html: "h" })).success).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe("Cloudflare first, Resend as the backup", () => {
  let cfSent: Record<string, unknown>[];
  let cfFails: boolean;
  beforeEach(() => {
    cfSent = [];
    cfFails = false;
    cfEnv = {
      EMAIL: {
        send: async (m: Record<string, unknown>) => {
          if (cfFails) throw new Error("beta hiccup");
          cfSent.push(m);
          return { messageId: "cf_1" };
        },
      },
    };
  });

  it("sends through Cloudflare when the binding is there, with reply-to and headers", async () => {
    const r = await sendTransactionalEmail({
      to: "pat@customer.test-mail.com",
      subject: "Hi",
      html: "<p>x</p>",
      senderName: "Demo Totes",
      replyTo: "owner@demo.com",
      headers: { "List-Unsubscribe": "<https://x/u>" },
    });
    expect(r).toEqual({ success: true, messageId: "cf_1" });
    expect(calls).toHaveLength(0);
    expect(cfSent[0]).toMatchObject({
      from: { name: "Demo Totes" },
      to: "pat@customer.test-mail.com",
      subject: "Hi",
      html: "<p>x</p>",
      replyTo: "owner@demo.com",
      headers: { "List-Unsubscribe": "<https://x/u>" },
    });
  });

  it("falls back to Resend when Cloudflare errors, so the email still goes", async () => {
    cfFails = true;
    const r = await sendTransactionalEmail({ to: "pat@customer.test-mail.com", subject: "Hi", html: "x", replyTo: "owner@demo.com" });
    expect(r).toEqual({ success: true, messageId: "em_1" });
    expect(sent()).toMatchObject({ to: ["pat@customer.test-mail.com"], reply_to: "owner@demo.com" });
  });

  it("sends calendar invites through Cloudflare as bytes with the full content type", async () => {
    await sendTransactionalEmail({
      to: "pat@customer.test-mail.com",
      subject: "Invite",
      html: "x",
      attachments: [{ filename: "invite.ics", content: Buffer.from("BEGIN:VCALENDAR"), content_type: "text/calendar; charset=UTF-8; method=REQUEST" }],
    });
    expect(calls).toHaveLength(0);
    const [a] = cfSent[0].attachments as { disposition: string; filename: string; type: string; content: Uint8Array }[];
    expect(a).toMatchObject({ disposition: "attachment", filename: "invite.ics", type: "text/calendar; charset=UTF-8; method=REQUEST" });
    expect(new TextDecoder().decode(a.content)).toBe("BEGIN:VCALENDAR");
  });

  it("falls back to Resend with the invite when Cloudflare errors", async () => {
    cfFails = true;
    await sendTransactionalEmail({ to: "pat@customer.test-mail.com", subject: "Invite", html: "x", attachments: [{ filename: "invite.ics", content: "BEGIN", content_type: "text/calendar" }] });
    expect(sent().attachments).toEqual([{ filename: "invite.ics", content: Buffer.from("BEGIN").toString("base64"), content_type: "text/calendar" }]);
  });

  it("EMAIL_PROVIDER=resend sends everything through Resend", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    await sendTransactionalEmail({ to: "pat@customer.test-mail.com", subject: "Hi", html: "x" });
    expect(cfSent).toHaveLength(0);
    expect(calls).toHaveLength(1);
  });
});

describe("demo addresses", () => {
  it("never sends to reserved example domains (seed and demo data)", async () => {
    const { isUndeliverableEmail } = await import("./core");
    expect(isUndeliverableEmail("emily.carter@example.com")).toBe(true);
    expect(isUndeliverableEmail("a@mail.example.org")).toBe(true);
    expect(isUndeliverableEmail("a@foo.test")).toBe(true);
    expect(isUndeliverableEmail("pat@gmail.com")).toBe(false);
    expect(isUndeliverableEmail("pat@examples.com")).toBe(false);
  });
});
