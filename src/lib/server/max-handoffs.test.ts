import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseHandoff, type Handoff } from "@/lib/max-handoffs";

// ── In-memory stand-in for the Supabase calls ────────────────────────────

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let seq = 0;

function query(table: string) {
  const rows = () => (tables[table] ??= []);
  const preds: ((r: Row) => boolean)[] = [];
  let op: "select" | "insert" | "update" = "select";
  let payload: Row | null = null;
  let head = false;
  const run = () => {
    const match = rows().filter((r) => preds.every((p) => p(r)));
    if (op === "select") return head ? { count: match.length, data: null, error: null } : { data: match, error: null };
    if (op === "update") {
      for (const r of match) Object.assign(r, payload);
      return { data: match, error: null };
    }
    const row = { id: `id-${++seq}`, status: "new", created_at: new Date().toISOString(), ...payload };
    rows().push(row);
    return { data: row, error: null };
  };
  const b = {
    select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), b),
    insert: (p: Row) => ((op = "insert"), (payload = p), b),
    update: (p: Row) => ((op = "update"), (payload = p), b),
    eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), b),
    gte: (c: string, v: string) => (preds.push((r) => String(r[c] ?? "") >= v), b),
    in: (c: string, v: unknown[]) => (preds.push((r) => v.includes(r[c])), b),
    limit: () => b,
    order: () => b,
    maybeSingle: async () => {
      const r = run();
      return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data };
    },
    single: async () => {
      const r = run();
      return { ...r, data: Array.isArray(r.data) ? r.data[0] : r.data };
    },
    then: (res: (v: unknown) => void) => res(run()),
  };
  return b;
}

vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from: (t: string) => query(t) }) }));
const push = vi.fn(async (..._a: unknown[]) => 0);
vi.mock("@/lib/server/push", () => ({ pushToToteOwner: (...a: unknown[]) => push(...a) }));
const send = vi.fn(async (_p: Record<string, unknown>) => ({ success: true, messageId: "m1" }));
vi.mock("@/lib/emails/core", () => ({ sendTransactionalEmail: (p: Record<string, unknown>) => send(p) }));
vi.mock("@/lib/email", () => ({ sendTransactionalEmail: (p: Record<string, unknown>) => send(p), emailShell: (t: string, body: string) => `<h1>${t}</h1>${body}` }));
vi.mock("@/lib/server/tote-rental-cities", () => ({
  listingById: async () => ({ name: "Omaha Totes", packages: [{ name: "Medium", toteCount: 30, description: null, tiers: [{ duration_days: 14, price_cents: 12900 }] }], fromCents: 12900, minNoticeDays: 2, rating: null }),
}));

const { saveHandoffs } = await import("./max-handoffs");

const live = { id: "live", name: "Omaha Totes", slug: "omaha-totes", city: "Omaha", state: "NE", home_zip: "68105", service_zips: ["68105", "68106"], contact_email: "owner@omaha.test", contact_phone: null, realtor_gifts_opt_in: false, max_leads_auto_send: false, max_only: false, external_url: null };
const outside = { ...live, id: "outside", name: "Totes Outside", slug: "max-totes-outside", home_zip: "68508", service_zips: ["68508"], contact_email: "hi@outside.test", max_only: true, external_url: "https://outside.test" };
const NOW = new Date("2026-12-20T12:00:00Z");
const h = (over: Record<string, unknown> = {}): Handoff => {
  const r = parseHandoff({ key: "g-1", zip: "68105", name: "Sam", email: "sam@example.com", phone: "402-555-0100", homeSize: "2br", moveDate: "2027-01-05", summary: "Moving across town, worried about the stairs.", ...over }, NOW);
  if (!r.ok) throw new Error(r.error);
  return r.handoff;
};

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  tables.tote_businesses = [
    { ...live, max_link_token: "11111111-1111-1111-1111-111111111111", max_from_cents: null },
    { ...outside, max_link_token: "22222222-2222-2222-2222-222222222222", max_from_cents: 9900 },
  ];
  send.mockClear();
  push.mockClear();
});

describe("saveHandoffs", () => {
  it("hands a ready person to the business delivering there: Contacts, push and email", async () => {
    const out = await saveHandoffs([h()], [live, outside]);
    expect(out[0]).toMatchObject({ result: "added" });
    expect(tables.max_handoffs[0]).toMatchObject({ business_id: "live", readiness: "ready", totes: 30 });
    expect(tables.tote_business_contacts[0]).toMatchObject({ business_id: "live", kind: "customer", stage: "lead", email: "sam@example.com" });
    expect(String(tables.tote_business_contacts[0].notes)).toContain("worried about the stairs");
    expect(push).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0];
    expect(mail).toMatchObject({ to: "owner@omaha.test", replyTo: "sam@example.com" });
    expect(mail.subject).toMatch(/^Ready to book: Sam/);
    expect(mail.html).toContain("Medium, 30 totes, from $129");
  });

  it("updates on a resend instead of duplicating, and tells the business again only when planning turns ready", async () => {
    await saveHandoffs([h({ readiness: "planning" })], [live]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].subject).toMatch(/^Planning a move/);

    const again = await saveHandoffs([h({ readiness: "planning", summary: "Still deciding." })], [live]);
    expect(again[0].result).toBe("updated");
    expect(send).toHaveBeenCalledTimes(1);

    await saveHandoffs([h({ readiness: "ready" })], [live]);
    expect(tables.max_handoffs).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].subject).toMatch(/^Now ready to book/);
    expect(tables.tote_business_contacts).toHaveLength(1);
  });

  it("outside clients get an email with their private page, no Contacts and no push", async () => {
    await saveHandoffs([h({ zip: "68508" })], [live, outside]);
    expect(tables.max_handoffs[0].business_id).toBe("outside");
    expect(tables.tote_business_contacts ?? []).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
    expect(send.mock.calls[0][0].html).toContain("/max/22222222-2222-2222-2222-222222222222");
  });

  it("follows the find it came from, and says when no one delivers there", async () => {
    tables.max_leads = [{ id: "33333333-3333-3333-3333-333333333333", business_id: "outside", status: "new" }];
    const out = await saveHandoffs([h({ leadId: "33333333-3333-3333-3333-333333333333", key: "g-2" }), h({ zip: "90210", key: "g-3" })], [live, outside]);
    expect(out.map((o) => o.result)).toEqual(["added", "no_business"]);
    expect(tables.max_handoffs[0].business_id).toBe("outside");
    expect(tables.max_leads[0].status).toBe("contacted");
  });
});
