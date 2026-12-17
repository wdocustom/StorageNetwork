/**
 * Sending goes straight to Resend's API (no SDK). The request must carry
 * reply_to (the SDK's v6 field mapping used to drop it, so replies to a
 * business's email went to our sender address) and attachments as base64
 * with their content type (calendar invites).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendTransactionalEmail } from "./core";

let calls: { url: string; init: RequestInit }[];
let reply: { status: number; body: unknown };

beforeEach(() => {
  calls = [];
  reply = { status: 200, body: { id: "em_1" } };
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
    const r = await sendTransactionalEmail({ to: "pat@example.com", subject: "Hi", html: "<p>x</p>", senderName: "Demo Totes", replyTo: "owner@demo.com" });
    expect(r).toEqual({ success: true, messageId: "em_1" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer re_test");
    expect(sent()).toMatchObject({ to: ["pat@example.com"], subject: "Hi", html: "<p>x</p>", reply_to: "owner@demo.com" });
    expect(sent().from).toMatch(/^Demo Totes </);
  });

  it("sends attachments as base64 with their content type", async () => {
    await sendTransactionalEmail({
      to: "pat@example.com",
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
