import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A made-up database, Cloudflare and internet
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
function from(table: string) {
  const tests: ((r: Row) => boolean)[] = [];
  let patch: Row | null = null;
  let del = false;
  const run = () => {
    const rows = tables[table].filter((r) => tests.every((t) => t(r)));
    if (del) tables[table] = tables[table].filter((r) => !rows.includes(r));
    if (patch) {
      const d = patch.custom_domain;
      if (d && tables[table].some((r) => r.custom_domain === d && !rows.includes(r))) return { data: null, error: { code: "23505", message: "dup" } };
      rows.forEach((r) => Object.assign(r, patch));
    }
    return { data: rows.map((r) => ({ ...r })), error: null as null | { code: string; message: string } };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    update: (p: Row) => ((patch = p), q),
    delete: () => ((del = true), q),
    insert: async (r: Row) => (tables[table].push({ status: "pending", root_ok: false, missed_at: null, nudged_at: null, checked_at: null, ...r }), { error: null }),
    maybeSingle: async () => {
      const r = run();
      return { data: r.data?.[0] ?? null, error: r.error };
    },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
}
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from }) }));

import { checkDomain, lookUpDomain, slugForHost, startDomain, stopDomain } from "./site-domains";

const dnsRecords: Record<string, { type: number; data: string }[]> = {};
let hostnames: { id: string; hostname: string; status: string; ssl: { status: string } }[] = [];
let resolversUp = true;
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
const TYPE: Record<string, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6 };

const A = { id: "a", slug: "sample-totes" };
const live = () => hostnames.forEach((h) => ((h.status = "active"), (h.ssl.status = "active")));
const biz = (id: string) => tables.tote_businesses.find((b) => b.id === id)!;
const dom = (id: string) => tables.tote_business_domains.find((b) => b.business_id === id)!;

beforeEach(() => {
  vi.stubEnv("CLOUDFLARE_DOMAINS_TOKEN", "test");
  vi.stubEnv("CLOUDFLARE_DOMAINS_ZONE_ID", "zone");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  tables.tote_businesses = ["sample-totes", "other-totes"].map((slug, i) => ({ id: "ab"[i], slug, plan: "own_brand", max_marketing_status: null, max_only: false, custom_domain: null }));
  tables.tote_business_domains = [];
  hostnames = [];
  resolversUp = true;
  for (const k of Object.keys(dnsRecords)) delete dnsRecords[k];
  dnsRecords["sampletotes.com"] = [
    { type: 6, data: "ns1. x." },
    { type: 2, data: "ns07.domaincontrol.com." },
  ];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const u = new URL(input);
    if (u.hostname === "api.cloudflare.com") {
      const id = u.pathname.split("/custom_hostnames/")[1];
      if (init?.method === "GET") return json({ success: true, result: hostnames.filter((h) => h.hostname === u.searchParams.get("hostname")) });
      if (init?.method === "DELETE") hostnames = hostnames.filter((h) => h.id !== id);
      if (init?.method === "POST") {
        const h = { id: String(hostnames.length + 1), hostname: JSON.parse(String(init.body)).hostname, status: "pending", ssl: { status: "initializing" } };
        hostnames.push(h);
        return json({ success: true, result: h });
      }
      return json({ success: true, result: hostnames.find((h) => h.id === id) ?? null });
    }
    if (u.searchParams.has("type")) {
      if (!resolversUp) throw new Error("down");
      const name = u.searchParams.get("name")!;
      const type = TYPE[u.searchParams.get("type")!];
      const Answer = (dnsRecords[name] ?? []).filter((r) => r.type === type).map((r) => ({ name: `${name}.`, ...r }));
      const Authority = !Answer.length && name.endsWith("sampletotes.com") ? [{ name: "sampletotes.com.", type: 6, data: "" }] : [{ name: "com.", type: 6, data: "" }];
      return json({ Status: 0, Answer, Authority });
    }
    throw new Error(`no answer from ${u.hostname}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("connecting a domain", () => {
  it("finds the domain and who manages it", async () => {
    expect(await lookUpDomain("sampletotes.com")).toEqual({ ok: true, found: { zone: "sampletotes.com", exact: null, provider: "godaddy", company: "GoDaddy", signIn: false, hasSite: false } });
    expect(await lookUpDomain("rent.sampletotes.com")).toMatchObject({ found: { zone: "sampletotes.com", exact: "rent.sampletotes.com" } });
    expect((await lookUpDomain("nosuchname.com")).ok).toBe(false);
  });

  it("goes live once the record points here and Cloudflare is ready", async () => {
    const r = await startDomain(A, "sampletotes.com", "main");
    expect(r).toMatchObject({ ok: true, domain: { host: "www.sampletotes.com", target: "sample-totes.storage-network.app", status: "pending", problem: "no_record" } });
    expect(hostnames.map((h) => h.hostname)).toEqual(["www.sampletotes.com"]);
    dnsRecords["www.sampletotes.com"] = [{ type: 5, data: "Sample-Totes.storage-network.app." }];
    expect(await checkDomain("a")).toMatchObject({ status: "pending", problem: "finishing" });
    expect(biz("a").custom_domain).toBeNull();
    live();
    expect(await checkDomain("a")).toMatchObject({ status: "live", problem: null });
    expect(biz("a").custom_domain).toBe("www.sampletotes.com");
    expect(await slugForHost("sampletotes.com")).toBe("sample-totes");
    expect(await slugForHost("www.sampletotes.com")).toBe("sample-totes");
    expect(await slugForHost("book.sampletotes.com")).toBeNull();
  });

  it("turns on with its first visitor", async () => {
    await startDomain(A, "sampletotes.com", "book");
    dnsRecords["book.sampletotes.com"] = [{ type: 5, data: "sample-totes.storage-network.app." }];
    live();
    dom("a").checked_at = null;
    expect(await slugForHost("book.sampletotes.com")).toBe("sample-totes");
  });

  it("does nothing for someone who claims a domain that points at another business", async () => {
    dnsRecords["www.sampletotes.com"] = [{ type: 5, data: "sample-totes.storage-network.app." }];
    await startDomain({ id: "b", slug: "other-totes" }, "sampletotes.com", "main");
    live();
    expect(await checkDomain("b")).toMatchObject({ status: "pending", problem: "wrong_record" });
    // The owner isn't blocked by it, and leaving doesn't pull the owner's hostname
    await startDomain(A, "sampletotes.com", "main");
    expect(await checkDomain("a")).toMatchObject({ status: "live" });
    await stopDomain("b");
    expect(hostnames).toHaveLength(1);
    expect(await startDomain({ id: "b", slug: "other-totes" }, "sampletotes.com", "main")).toMatchObject({ ok: false });
  });

  it("only stops using a domain that has clearly moved away, after a while", async () => {
    dnsRecords["www.sampletotes.com"] = [{ type: 5, data: "sample-totes.storage-network.app." }];
    await startDomain(A, "sampletotes.com", "main");
    live();
    await checkDomain("a");
    resolversUp = false;
    expect(await checkDomain("a")).toMatchObject({ status: "live", problem: null });
    resolversUp = true;
    dnsRecords["www.sampletotes.com"] = [{ type: 5, data: "elsewhere.example." }];
    expect(await checkDomain("a")).toMatchObject({ status: "live", problem: "moved" });
    expect(biz("a").custom_domain).toBe("www.sampletotes.com");
    dom("a").missed_at = new Date(Date.now() - 4 * 3_600_000).toISOString();
    expect(await checkDomain("a")).toMatchObject({ status: "pending" });
    expect(biz("a").custom_domain).toBeNull();
  });

  it("removes everything it added", async () => {
    dnsRecords["www.sampletotes.com"] = [{ type: 5, data: "sample-totes.storage-network.app." }];
    await startDomain(A, "sampletotes.com", "main");
    live();
    await checkDomain("a");
    await stopDomain("a");
    expect(hostnames).toHaveLength(0);
    expect(tables.tote_business_domains).toHaveLength(0);
    expect(biz("a").custom_domain).toBeNull();
    expect(await slugForHost("www.sampletotes.com")).toBeNull();
  });
});
