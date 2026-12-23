import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RawFind } from "@/lib/max-leads";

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

const { ingestFinds, marketsFor, serviceArea } = await import("./engine");
type Biz = Parameters<typeof marketsFor>[0][number];

const biz = (over: Partial<Biz> = {}): Biz => ({
  id: "omaha",
  name: "Omaha Totes",
  slug: "omaha-totes",
  city: "Omaha",
  state: "NE",
  home_zip: "68105",
  service_zips: ["68105", "68106", "68131"],
  contact_email: "owner@omahatotes.test",
  contact_phone: "402-555-0199",
  realtor_gifts_opt_in: true,
  max_leads_auto_send: false,
  ...over,
});
const lincoln = biz({ id: "lincoln", name: "Lincoln Totes", slug: "lincoln-totes", city: "Lincoln", home_zip: "68508", service_zips: ["68508", "68510"] });

const NOW = new Date("2026-12-20T12:00:00Z");
const run = (finds: RawFind[], businesses: Biz[] = [biz(), lincoln], dryRun = false) => ingestFinds(finds, businesses, { dryRun, now: NOW });

const post = (n: number, over: Partial<RawFind> = {}): RawFind => ({
  kind: "moving_post",
  source: "facebook",
  url: `https://www.facebook.com/groups/omaha/posts/${n}/`,
  title: "Omaha Moms",
  body: "We're moving next month and need boxes. Any recommendations?",
  postedAt: "2026-12-20T09:00:00Z",
  city: "Omaha",
  state: "NE",
  ...over,
});
const listing = (n: number, over: Partial<RawFind> = {}): RawFind => ({
  kind: "listing_agent",
  source: "instagram",
  url: `https://www.instagram.com/p/L${n}/`,
  postedAt: "2026-12-19T15:00:00Z",
  agentName: "Jamie Rivera",
  brokerage: "Prairie Realty",
  profileUrl: "https://www.instagram.com/jamierivera.realtor/",
  email: "jamie@prairie.test",
  phone: "402-555-0100",
  address: `${n} Main St`,
  city: "Omaha",
  state: "NE",
  zip: "68105",
  ...over,
});

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  send.mockClear();
});

describe("areas", () => {
  it("lists every covered city and its ZIPs, without business details", () => {
    const m = marketsFor([biz(), lincoln]);
    expect(m.map((x) => x.city)).toEqual(["Omaha", "Lincoln"]);
    expect(m[0]).toEqual({ city: "Omaha", state: "NE", zips: ["68105", "68106", "68131"] });
    expect(JSON.stringify(m)).not.toContain("Omaha Totes");
  });
  it("knows the cities a business's ZIPs are in", () => {
    expect(serviceArea(biz()).cities.get("omaha|NE")).toBe(3);
  });
});

describe("moving posts", () => {
  it("routes each post to the business covering it, and only once", async () => {
    const out = await run([post(1), post(2, { city: "Lincoln", url: "https://facebook.com/groups/lnk/posts/2" }), post(3, { city: "Des Moines", state: "IA", url: "https://facebook.com/groups/dsm/posts/3" })]);
    expect(out.map((o) => o.result)).toEqual(["added", "added", "outside_area"]);
    expect(tables.max_leads.map((r) => r.business_id)).toEqual(["omaha", "lincoln"]);
    // Our comment names the business, says who we are, invites a message, and has no link
    expect(tables.max_leads[0].draft_reply).toContain("Omaha Totes");
    expect(tables.max_leads[0].draft_reply).toContain("Storage Network here");
    expect(tables.max_leads[0].draft_reply).toContain("Send us a message");
    expect(tables.max_leads[0].draft_reply).not.toMatch(/https?:|\.app\b/);

    // Same post again, linked differently: not added twice
    const again = await run([post(1, { url: "https://m.facebook.com/groups/omaha/posts/1?ref=share" })]);
    expect(again[0].result).toBe("duplicate");
    expect(tables.max_leads).toHaveLength(2);
  });

  it("ignores a post naming a ZIP outside every area", async () => {
    const out = await run([post(1, { body: "Moving to 68022 next week, need boxes!" })]);
    expect(out[0].result).toBe("outside_area");
    expect(tables.max_leads ?? []).toHaveLength(0);
  });

  it("drops ads and stale posts", async () => {
    const out = await run([post(1, { body: "We rent moving totes, book now!" }), post(2, { postedAt: "2026-12-01T00:00:00Z" })]);
    expect(out.map((o) => o.result)).toEqual(["not_a_lead", "not_a_lead"]);
  });

  it("stops at the daily cap", async () => {
    const out = await run(Array.from({ length: 32 }, (_, i) => post(i)));
    expect(out.filter((o) => o.result === "added")).toHaveLength(30);
    expect(out.filter((o) => o.result === "over_cap")).toHaveLength(2);
  });

  it("writes nothing on a dry run", async () => {
    const out = await run([post(1), listing(1)], undefined, true);
    expect(out.map((o) => o.result)).toEqual(["would_add", "would_add"]);
    expect(tables.max_leads ?? []).toHaveLength(0);
  });
});

describe("listing agents", () => {
  it("adds the agent to Sales with drafts, once per 30 days however many posts", async () => {
    const out = await run([listing(1), listing(2, { profileUrl: null, email: "jamie@prairie.test" }), listing(3, { agentName: "Far Away", email: "far@x.test", profileUrl: null, zip: "68022" })]);
    expect(out.map((o) => o.result)).toEqual(["added", "agent_cooldown", "outside_area"]);
    const lead = tables.max_leads[0];
    expect(lead).toMatchObject({ business_id: "omaha", kind: "listing_agent", agent_email: "jamie@prairie.test", brokerage: "Prairie Realty", source: "instagram", source_url: "https://instagram.com/p/L1" });
    expect(String(lead.draft_email)).toContain("https://storage-network.app/realtors?from=omaha-totes");
    expect(lead.contact_id).toBeTruthy();
    expect(tables.tote_business_contacts[0]).toMatchObject({ business_id: "omaha", kind: "realtor", stage: "lead", source: "just_listed_agent", email: "jamie@prairie.test" });
    expect(send).not.toHaveBeenCalled();

    // A later batch: still within the cooldown
    expect((await run([listing(9, { email: null })]))[0].result).toBe("agent_cooldown");
  });

  it("skips agents on the do-not-email list", async () => {
    tables.email_suppressions = [{ email: "jamie@prairie.test" }];
    expect((await run([listing(1)]))[0].result).toBe("opted_out");
  });

  it("needs the agent's name", async () => {
    expect((await run([listing(1, { agentName: null })]))[0]).toMatchObject({ result: "bad_input", reason: "agentName" });
  });

  it("emails the agent from the business when auto-send is on", async () => {
    const out = await run([listing(1)], [biz({ max_leads_auto_send: true })]);
    expect(out[0].result).toBe("added");
    const p = send.mock.calls[0][0];
    expect(p).toMatchObject({ to: "jamie@prairie.test", senderName: "Omaha Totes", replyTo: "owner@omahatotes.test", subject: "Congrats on 1 Main St" });
    expect((p.headers as Record<string, string>)["List-Unsubscribe"]).toContain("/api/max-leads/unsubscribe?t=");
    expect(tables.max_leads[0].status).toBe("contacted");
  });
});

describe("audience finds", () => {
  const find = (n: number, over: Partial<RawFind> = {}): RawFind => ({
    kind: "audience",
    audience: "renovating",
    source: "nextdoor",
    url: `https://nextdoor.com/p/R${n}`,
    title: "Kitchen remodel starting in January",
    body: "Anyone know a good contractor? We have to empty the whole kitchen and dining room first.",
    postedAt: "2026-12-15T09:00:00Z",
    city: "Omaha",
    state: "NE",
    ...over,
  });

  it("stores them with the audience, how to reach them and a draft, and returns the lead id", async () => {
    const out = await run([find(1)]);
    expect(out[0]).toMatchObject({ result: "added", leadId: expect.any(String) });
    const row = tables.max_leads[0];
    expect(row).toMatchObject({ kind: "audience", audience: "renovating", approach: "reply", business_id: "omaha" });
    expect(row.draft_reply).toContain("Omaha Totes");
  });

  it("allows older posts than moving posts (two weeks), but not stale ones", async () => {
    const out = await run([find(1, { postedAt: "2026-12-08T09:00:00Z" }), find(2, { postedAt: "2026-11-20T09:00:00Z" })]);
    expect(out.map((o) => o.result)).toEqual(["added", "not_a_lead"]);
  });

  it("needs a known audience, and partners need an organization", async () => {
    const out = await run([
      find(1, { audience: "astronauts" }),
      find(2, { audience: "property_managers", title: null, body: null, orgName: null, postedAt: "2025-01-01T00:00:00Z" }),
      find(3, { audience: "property_managers", orgName: "Dundee Flats", postedAt: "2025-01-01T00:00:00Z" }),
    ]);
    expect(out.map((o) => o.result)).toEqual(["bad_input", "bad_input", "added"]);
    expect(tables.max_leads[0]).toMatchObject({ approach: "partner", org_name: "Dundee Flats" });
  });
});

describe("outside clients", () => {
  const client = biz({ id: "outside", name: "Totes Outside", slug: "max-totes-outside", max_only: true, external_url: "https://totesoutside.test", max_leads_auto_send: true });

  it("names them in comments, with no links, and never pushes", async () => {
    const { pushToToteOwner } = await import("@/lib/server/push");
    vi.mocked(pushToToteOwner).mockClear();
    await run([post(1)], [client]);
    expect(tables.max_leads[0].draft_reply).toContain("Totes Outside");
    expect(tables.max_leads[0].draft_reply).not.toMatch(/https?:|totesoutside\.test|storage-network\.app/);
    expect(pushToToteOwner).not.toHaveBeenCalled();
  });

  it("never emails realtors or adds them to contacts", async () => {
    await run([listing(1)], [client]);
    expect(send).not.toHaveBeenCalled();
    expect(tables.max_leads[0]).toMatchObject({ agent_email: null, draft_email: null, draft_subject: null });
    expect(tables.tote_business_contacts ?? []).toHaveLength(0);
  });
});
