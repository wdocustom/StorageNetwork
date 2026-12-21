import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const ingestFinds = vi.fn(async (finds: unknown[]) => finds.map(() => ({ url: "u", kind: "moving_post", result: "added" })));
vi.mock("@/lib/server/max-leads/engine", () => ({ maxBusinesses: async () => [], ingestFinds: (f: unknown[]) => ingestFinds(f) }));
const { POST } = await import("./route");

const KEY = "test-key-0123456789abcdef";
const req = (body: unknown, headers: Record<string, string> = { authorization: `Bearer ${KEY}` }) =>
  new NextRequest("https://storage-network.app/api/max-leads/ingest", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const find = { kind: "moving_post", source: "facebook", url: "https://facebook.com/groups/1/posts/2", postedAt: "2026-12-20T09:00:00Z", city: "Omaha", state: "ne", body: "need boxes" };

beforeEach(() => {
  process.env.MAX_LEADS_INGEST_SECRET = KEY;
  ingestFinds.mockClear();
});

describe("POST /api/max-leads/ingest", () => {
  it("needs the key, as a bearer token or X-API-Key", async () => {
    expect((await POST(req({ posts: [] }, {}))).status).toBe(401);
    expect((await POST(req({ posts: [] }, { authorization: "Bearer nope" }))).status).toBe(401);
    expect((await POST(req({ posts: [] }, { "x-api-key": KEY }))).status).toBe(200);
  });

  it("checks each post and reports the ones it can't use", async () => {
    const res = await POST(req({ posts: [find, { ...find, kind: "nope" }, { url: "x" }] }));
    const json = await res.json();
    expect(json.received).toBe(3);
    expect(json.summary).toEqual({ added: 1, bad_input: 2 });
    expect(ingestFinds.mock.calls[0][0]).toEqual([expect.objectContaining({ kind: "moving_post", state: "NE", source: "facebook" })]);
  });

  it("refuses a batch over 100, or without a posts list", async () => {
    expect((await POST(req({ posts: Array.from({ length: 101 }, () => find) }))).status).toBe(400);
    expect((await POST(req(find))).status).toBe(400);
  });
});
