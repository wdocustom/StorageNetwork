import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RawListing, RawPost } from "@/lib/max-leads";

// ── An in-memory stand-in for the few Supabase calls the engine makes ─────

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let seq = 0;

function query(table: string) {
  const rows = () => (tables[table] ??= []);
  const preds: ((r: Row) => boolean)[] = [];
  let op: "select" | "insert" | "upsert" | "update" = "select";
  let payload: Row | null = null;
  let head = false;
  let upsertOpts: { onConflict?: string } = {};
  const run = () => {
    const match = rows().filter((r) => preds.every((p) => p(r)));
    if (op === "select") return head ? { count: match.length, data: null, error: null } : { data: match, error: null };
    if (op === "update") {
      for (const r of match) Object.assign(r, payload);
      return { data: match, error: null };
    }
    const row = { id: `id-${++seq}`, token: `00000000-0000-0000-0000-${String(seq).padStart(12, "0")}`, created_at: new Date().toISOString(), ...payload };
    if (op === "upsert" && table === "max_leads") {
      const keys = (upsertOpts.onConflict ?? "").split(",");
      if (rows().some((r) => keys.every((k) => r[k] === row[k]))) return { data: null, error: null };
      if (row.kind === "moving_post" && rows().some((r) => r.kind === "moving_post" && r.source_key === row.source_key)) return { data: null, error: { code: "23505", message: "dup" } };
    }
    rows().push(row);
    return { data: row, error: null };
  };
  const b = {
    select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), b),
    insert: (p: Row) => ((op = "insert"), (payload = p), b),
    upsert: (p: Row, o: { onConflict?: string }) => ((op = "upsert"), (payload = p), (upsertOpts = o), b),
    update: (p: Row) => ((op = "update"), (payload = p), b),
    eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), b),
    gte: (c: string, v: string) => (preds.push((r) => String(r[c] ?? "") >= v), b),
    in: (c: string, v: unknown[]) => (preds.push((r) => v.includes(r[c])), b),
    not: (c: string) => (preds.push((r) => r[c] != null), b),
    ilike: (c: string, v: string) => (preds.push((r) => String(r[c] ?? "").toLowerCase() === v.toLowerCase()), b),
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
vi.mock("@/lib/server/push", () => ({ pushToToteOwner: vi.fn(async () => 0) }));
const send = vi.fn(async (_p: Record<string, unknown>) => ({ success: true, messageId: "m1" }));
vi.mock("@/lib/emails/core", () => ({ sendTransactionalEmail: (p: Record<string, unknown>) => send(p) }));

const { routePosts, runListingAgents, serviceArea } = await import("./engine");
type Biz = Parameters<typeof runListingAgents>[0];

const biz = (over: Partial<Biz> = {}): Biz => ({
  id: "omaha",
  name: "Omaha Totes",
  slug: "omaha-totes",
  city: "Omaha",
  state: "NE",
  home_zip: "68105",
  service_zips: ["68105", "68106", "68131"],
  service_radius_miles: 15,
  contact_email: "owner@omahatotes.test",
  contact_phone: "402-555-0199",
  realtor_gifts_opt_in: true,
  max_leads_auto_send: false,
  max_listings_scanned_at: null,
  max_posts_scanned_at: null,
  ...over,
});
const lincoln = biz({ id: "lincoln", name: "Lincoln Totes", slug: "lincoln-totes", city: "Lincoln", home_zip: "68508", service_zips: ["68508", "68510"] });

const NOW = new Date("2026-12-20T12:00:00Z");
const post = (n: number, over: Partial<RawPost> = {}): RawPost => ({
  source: "reddit",
  url: `https://www.reddit.com/r/Omaha/comments/p${n}/moving/`,
  title: "Where can I get moving boxes?",
  body: "We're moving next month and need boxes. Any recommendations?",
  postedAt: "2026-12-20T09:00:00Z",
  city: "Omaha",
  state: "NE",
  ...over,
});

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  send.mockClear();
});

describe("serviceArea", () => {
  it("knows the cities a business's ZIPs are in", () => {
    const a = serviceArea(biz());
    expect(a.cities.get("omaha|NE")).toBe(3);
    expect(a.homeCity).toBe("omaha|NE");
  });
});

describe("routePosts", () => {
  it("routes each post to the business covering it, and only once", async () => {
    const out = await routePosts(
      [post(1), post(2, { city: "Lincoln", state: "NE", url: "https://www.reddit.com/r/lincoln/comments/p2/x/" }), post(3, { city: "Des Moines", state: "IA", url: "https://www.reddit.com/r/desmoines/comments/p3/x/" })],
      [biz(), lincoln],
      { dryRun: false, now: NOW }
    );
    expect(out.map((o) => [o.result, o.businessId ?? null])).toEqual([
      ["routed", "omaha"],
      ["routed", "lincoln"],
      ["outside_area", null],
    ]);
    const saved = tables.max_leads.find((r) => r.business_id === "omaha")!;
    expect(saved.draft_reply).toContain("https://omaha-totes.storage-network.app");
    expect(saved.matched_city).toBe("Omaha");

    // Same post again, linked differently: not routed twice
    const again = await routePosts([post(1, { url: "https://old.reddit.com/r/Omaha/comments/p1/moving?utm_source=x" })], [biz(), lincoln], { dryRun: false, now: NOW });
    expect(again[0].result).toBe("duplicate");
    expect(tables.max_leads).toHaveLength(2);
  });

  it("ignores a post naming a ZIP outside every business's area", async () => {
    const out = await routePosts([post(1, { body: "Moving to 68022 next week, need boxes!" })], [biz()], { dryRun: false, now: NOW });
    expect(out[0].result).toBe("outside_area");
    expect(tables.max_leads ?? []).toHaveLength(0);
  });

  it("stops at the daily cap", async () => {
    const out = await routePosts(Array.from({ length: 17 }, (_, i) => post(i)), [biz()], { dryRun: false, now: NOW });
    expect(out.filter((o) => o.result === "routed")).toHaveLength(15);
    expect(out.filter((o) => o.result === "over_cap")).toHaveLength(2);
  });

  it("writes nothing on a dry run", async () => {
    const out = await routePosts([post(1)], [biz()], { dryRun: true, now: NOW });
    expect(out[0].result).toBe("would_route");
    expect(tables.max_leads ?? []).toHaveLength(0);
  });
});

const listing = (id: string, zip: string, email: string, name = "Jamie Rivera"): RawListing => ({
  id,
  address: `${id} Main St, Omaha, NE ${zip}`,
  city: "Omaha",
  state: "NE",
  zip,
  listedOn: "2026-12-19",
  agent: { name, email, phone: "402-555-0100" },
  office: { name: "Prairie Realty" },
});
const provider = (listings: RawListing[]) => ({ name: "test", fetchNewListings: vi.fn(async () => listings) });

describe("runListingAgents", () => {
  it("adds agents inside the area to Sales with drafts, and skips them again within the cooldown", async () => {
    const p = provider([listing("1", "68105", "jamie@prairie.test"), listing("2", "68106", "jamie@prairie.test"), listing("3", "68022", "far@away.test", "Far Away")]);
    const r = await runListingAgents(biz(), p, { dryRun: false, now: NOW });
    expect(r.created).toBe(1);
    expect(r.skipped.outsideArea).toBe(1);
    const lead = tables.max_leads[0];
    expect(lead).toMatchObject({ business_id: "omaha", kind: "listing_agent", agent_email: "jamie@prairie.test", brokerage: "Prairie Realty" });
    expect(String(lead.draft_email)).toContain("https://storage-network.app/realtors/join");
    expect(tables.tote_business_contacts[0]).toMatchObject({ business_id: "omaha", kind: "realtor", stage: "lead", source: "just_listed_agent", email: "jamie@prairie.test" });
    expect(send).not.toHaveBeenCalled();

    const again = await runListingAgents(biz(), provider([listing("9", "68131", "jamie@prairie.test")]), { dryRun: false, now: NOW });
    expect(again.created).toBe(0);
    expect(again.skipped.cooldown).toBe(1);
  });

  it("skips agents on the do-not-email list", async () => {
    tables.email_suppressions = [{ email: "jamie@prairie.test" }];
    const r = await runListingAgents(biz(), provider([listing("1", "68105", "jamie@prairie.test")]), { dryRun: false, now: NOW });
    expect(r.created).toBe(0);
    expect(r.skipped.optedOut).toBe(1);
  });

  it("emails the agent from the business when auto-send is on", async () => {
    const r = await runListingAgents(biz({ max_leads_auto_send: true }), provider([listing("1", "68105", "jamie@prairie.test")]), { dryRun: false, now: NOW });
    expect(r.sent).toBe(1);
    const p = send.mock.calls[0][0];
    expect(p).toMatchObject({ to: "jamie@prairie.test", senderName: "Omaha Totes", replyTo: "owner@omahatotes.test", subject: "Congrats on 1 Main St" });
    expect((p.headers as Record<string, string>)["List-Unsubscribe"]).toContain("/api/max-leads/unsubscribe?t=");
    expect(tables.max_leads[0].status).toBe("contacted");
  });
});
