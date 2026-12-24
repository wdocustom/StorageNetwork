import "server-only";

import { acceptedService, connectSettings, signedConnectUrl } from "@/lib/server/domain-connect";
import { CONNECT_BACK } from "@/lib/domain-connect";
import { getAppUrl } from "@/lib/url-helper";
import { getServiceClient } from "@/lib/supabase-server";
import { TtlCache } from "@/lib/cache";
import { hasOwnLook } from "@/lib/site-look";
import { TOTE_BUSINESS_ROOT_DOMAIN, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  SITE_SLUG_HEADER,
  hostnameState,
  hostsFor,
  isPlatformHost,
  providerById,
  providerFromNs,
  readDomain,
  rootStep,
  wantsRoot,
  type CustomHostname,
  type DomainProblem,
  type SiteDomain,
} from "@/lib/site-domain";

// ═══════════════════════════════════════════════════════════════════════════
// Businesses' own domains: the lookups and Cloudflare's side.
// Rules: src/lib/site-domain.ts. Turning it on: docs/custom-domains.md.
//
// A domain goes live only once its public record points at that business's own
// storage-network.app address. That record is the proof it's theirs: claiming
// someone else's domain here does nothing.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const TIMEOUT_MS = 6_000;
/** Ask Cloudflare to look again at most this often */
const NUDGE_MS = 90_000;
/** A connected domain that stopped pointing here gets this long to come back */
const MISSED_MS = 3 * 3_600_000;

/** Read by the worker entry too, under this name ("site-domain:<host>") */
const slugs = new TtlCache<string>(5 * 60_000, "site-domain");

export async function forgetSiteDomain(host: string | null | undefined): Promise<void> {
  if (!host) return;
  await Promise.all([host, host.replace(/^www\./, "")].map((h) => slugs.invalidate(h)));
}

const zoneId = () => process.env.CLOUDFLARE_DOMAINS_ZONE_ID;
const cfToken = () => process.env.CLOUDFLARE_DOMAINS_TOKEN;

/** Until both are set (docs/custom-domains.md), owners don't see the option */
export const domainsOn = () => !!zoneId() && !!cfToken();

export const mayUseDomain = (b: { plan: ToteBusinessPlan; max_marketing_status?: string | null; max_only?: boolean | null }) => hasOwnLook(b) && !b.max_only;

// ── Cloudflare custom hostnames ──────────────────────────────────────────

async function cf<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = process.env.CLOUDFLARE_API_BASE || "https://api.cloudflare.com/client/v4";
  const res = await fetch(`${base}/zones/${zoneId()}/custom_hostnames${path}`, {
    method,
    headers: { authorization: `Bearer ${cfToken()}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { success?: boolean; result?: T; errors?: { code?: number; message?: string }[] } | null;
  if (!res.ok || json?.success === false) throw new Error(`Cloudflare ${method} ${res.status}: ${json?.errors?.map((e) => `${e.code} ${e.message}`).join("; ") ?? "no details"}`);
  return json?.result as T;
}

const SSL = { method: "http", type: "dv", settings: { min_tls_version: "1.2" } };

async function findHostname(host: string): Promise<CustomHostname | null> {
  const list = await cf<CustomHostname[]>("GET", `?hostname=${encodeURIComponent(host)}`);
  return (list ?? []).find((h) => h.hostname === host) ?? null;
}

/** Cloudflare's record of a host, added if it isn't there (it drops ones that wait over a week) */
async function ensureHostname(host: string, nudge: boolean): Promise<CustomHostname> {
  const found = await findHostname(host);
  if (!found) return cf<CustomHostname>("POST", "", { hostname: host, ssl: SSL });
  if (nudge && hostnameState(found) !== "active") return cf<CustomHostname>("PATCH", `/${found.id}`, { ssl: SSL });
  return found;
}

/** Let go of a host, unless another business is setting up (or using) the same one */
async function dropHostname(host: string, exceptBusiness: string): Promise<void> {
  const { data } = await db().from("tote_business_domains").select("business_id").in("host", hostsFor(host)).neq("business_id", exceptBusiness).limit(1);
  if (data?.length) return;
  const h = await findHostname(host);
  if (h) await cf("DELETE", `/${h.id}`);
}

// ── Public DNS ───────────────────────────────────────────────────────────

type DnsAnswer = { Status: number; Answer?: { name: string; type: number; data: string }[]; Authority?: { name: string; type: number; data: string }[] };
const TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, TXT: 16 } as const;
const clean = (n: string) => n.toLowerCase().replace(/\.$/, "");

async function ask(resolver: string, name: string, type: keyof typeof TYPES): Promise<DnsAnswer | null> {
  try {
    const res = await fetch(`${resolver}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const j = (await res.json()) as DnsAnswer;
    // 0: answered, 3: no such name. Anything else is no answer.
    return res.ok && (j.Status === 0 || j.Status === 3) ? j : null;
  } catch {
    return null;
  }
}

/** Two resolvers: one that looked before the record was added keeps saying "nothing there" for a while. Null: neither answered. */
async function dns(name: string, type: keyof typeof TYPES): Promise<DnsAnswer[] | null> {
  const resolvers = (process.env.DNS_RESOLVERS || "https://cloudflare-dns.com/dns-query,https://dns.google/resolve").split(",");
  const got = (await Promise.all(resolvers.map((r) => ask(r, name, type)))).filter((a): a is DnsAnswer => !!a);
  return got.length ? got : null;
}

const records = (answers: DnsAnswer[], type: keyof typeof TYPES) => [...new Set(answers.flatMap((a) => (a.Answer ?? []).filter((r) => r.type === TYPES[type]).map((r) => clean(r.data))))];

/** What the company managing a domain offers for connecting to it */
async function companyFor(zone: string) {
  const text = await dns(`_domainconnect.${zone}`, "TXT");
  return text ? connectSettings(zone, records(text, "TXT")) : null;
}

/** Does the public record for this host point at this address? */
async function pointsHere(host: string, target: string): Promise<{ ok: true } | { ok: false; problem: DomainProblem }> {
  const cname = await dns(host, "CNAME");
  if (!cname) return { ok: false, problem: "lookup" };
  const to = records(cname, "CNAME");
  if (to.includes(target)) return { ok: true };
  if (to.length) return { ok: false, problem: "wrong_record" };
  const a = await dns(host, "A");
  if (!a) return { ok: false, problem: "lookup" };
  if (!records(a, "A").length) return { ok: false, problem: "no_record" };
  // Behind the orange cloud the record itself is hidden
  const ns = await dns(host.replace(/^www\./, ""), "NS");
  return { ok: false, problem: ns && providerFromNs(records(ns, "NS"))?.id === "cloudflare" ? "proxied" : "wrong_record" };
}

// ── Setting one up ───────────────────────────────────────────────────────

export interface DomainLookup {
  zone: string;
  /** They typed an address on their domain (book.acme.com): use exactly that */
  exact: string | null;
  provider: string | null;
  /** That company's name, when we know it */
  company: string | null;
  /** They can connect by signing in there (src/lib/domain-connect.ts) */
  signIn: boolean;
  /** Something answers at the main address now: a website it would replace */
  hasSite: boolean;
}

export async function lookUpDomain(input: string): Promise<{ ok: true; found: DomainLookup } | { ok: false; error: string }> {
  const host = readDomain(input);
  if (!host) return { ok: false, error: "Enter just the domain, like yourbusiness.com" };
  const soa = await dns(host, "SOA");
  if (!soa) return { ok: false, error: "We couldn't look that up just now. Try again in a minute." };
  // Whoever answers for the name says which domain it belongs to
  const zone = soa.flatMap((a) => [...(a.Answer ?? []), ...(a.Authority ?? [])]).filter((r) => r.type === TYPES.SOA).map((r) => clean(r.name)).find((z) => z.includes(".") && (host === z || host.endsWith(`.${z}`)));
  if (!zone) return { ok: false, error: `We couldn't find ${host}. Check the spelling, or buy the domain first.` };
  const exact = host === zone || host === `www.${zone}` ? null : host;
  const [ns, a, w, company] = await Promise.all([dns(zone, "NS"), dns(zone, "A"), dns(`www.${zone}`, "A"), companyFor(zone)]);
  const known = ns ? providerFromNs(records(ns, "NS")) : null;
  return {
    ok: true,
    found: {
      zone,
      exact,
      provider: known?.id ?? null,
      company: known?.name ?? company?.name ?? null,
      // The plainest template is the one every accepting company has
      signIn: !!company && !!(await acceptedService(company, { zone, host: exact ?? `www.${zone}` })),
      hasSite: [a, w].some((x) => !!x && records(x, "A").length > 0),
    },
  };
}

const COLS = "business_id, zone, host, target, provider, status, problem, root_ok, missed_at, nudged_at, checked_at, live_at";
interface Row extends SiteDomain {
  business_id: string;
  missed_at: string | null;
  nudged_at: string | null;
  checked_at: string | null;
}

const shown = (r: Row): SiteDomain => ({ zone: r.zone, host: r.host, target: r.target, provider: r.provider, status: r.status, problem: r.problem, root_ok: r.root_ok });

async function rowFor(businessId: string): Promise<Row | null> {
  const { data, error } = await db().from("tote_business_domains").select(COLS).eq("business_id", businessId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Row | null;
}

export async function domainFor(businessId: string): Promise<SiteDomain | null> {
  const r = await rowFor(businessId);
  return r && shown(r);
}

/** Start setting up: "main" is the whole domain, "book" keeps their website and adds book.<domain> */
export async function startDomain(b: { id: string; slug: string }, input: string, use: "main" | "book"): Promise<{ ok: true; domain: SiteDomain } | { ok: false; error: string }> {
  const r = await lookUpDomain(input);
  if (!r.ok) return r;
  const { zone, exact, provider } = r.found;
  const host = exact ?? `${use === "main" ? "www" : "book"}.${zone}`;
  if (host.length > 64 || isPlatformHost(host)) return { ok: false, error: "That domain won't work here. Try another." };
  const { data: used } = await db().from("tote_businesses").select("id").eq("custom_domain", host).neq("id", b.id).maybeSingle();
  if (used) return { ok: false, error: "That domain is already connected to another business here. If it's yours, contact us." };
  await stopDomain(b.id);
  const { error } = await db().from("tote_business_domains").insert({ business_id: b.id, zone, host, target: `${b.slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`, provider, problem: "no_record" });
  if (error) return { ok: false, error: "Couldn't save that. Try again." };
  // Known to Cloudflare from the start, so it's ready when the record appears
  await ensureHostname(host, false).catch((e) => console.error("[site-domain] add:", e));
  return { ok: true, domain: (await checkDomain(b.id))! };
}

export interface DomainSignIn {
  /** The company's name, when we know it */
  company: string | null;
  /** Sign in there and approve; null when it hasn't accepted our template */
  url: string | null;
  /** Straight to this domain's settings there, for doing it by hand */
  panel: string | null;
}

/** How the owner can finish at the company that manages their domain */
export async function domainSignIn(businessId: string): Promise<DomainSignIn | null> {
  const r = await rowFor(businessId);
  if (!r) return null;
  const known = providerById(r.provider);
  const c = await companyFor(r.zone);
  if (!c) return { company: known?.name ?? null, url: null, panel: null };
  const service = await acceptedService(c, r);
  return { company: known?.name ?? c.name, url: service && signedConnectUrl(c, service, r, `${getAppUrl()}${CONNECT_BACK}`), panel: c.panel };
}

export async function stopDomain(businessId: string): Promise<void> {
  const r = await rowFor(businessId);
  if (!r) return;
  await db().from("tote_businesses").update({ custom_domain: null }).eq("id", businessId);
  await db().from("tote_business_domains").delete().eq("business_id", businessId);
  await forgetSiteDomain(r.host);
  for (const h of rootHosts(r)) await dropHostname(h, businessId).catch((e) => console.error("[site-domain] remove:", e));
}

/** The hosts Cloudflare should know: the domain itself too, where a record can point it here */
const rootHosts = (r: Pick<Row, "host" | "zone" | "provider">) => (wantsRoot(r) && rootStep(r.provider) === "record" ? [r.host, r.zone] : [r.host]);

/** Does an address open their site, or (for acme.com) forward to the one that does? */
async function reaches(from: string, slug: string, forwardsTo: string | null): Promise<boolean> {
  for (const scheme of ["https", "http"]) {
    try {
      let url = `${scheme}://${from}/`;
      for (let hop = 0; hop < 4; hop++) {
        const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
        if (res.headers.get(SITE_SLUG_HEADER) === slug) return true;
        const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
        if (!to) break;
        const next = new URL(to, url);
        if (next.hostname === forwardsTo) return true;
        if (next.hostname !== from) break;
        url = next.toString();
      }
    } catch {
      // Not answering that way: try the other
    }
  }
  return false;
}

/** Look again: the record, then Cloudflare, then whether it can go (or stay) live */
export async function checkDomain(businessId: string): Promise<SiteDomain | null> {
  const r = await rowFor(businessId);
  if (!r) return null;
  const { data: b } = await db().from("tote_businesses").select("slug, plan, max_marketing_status, max_only, custom_domain").eq("id", businessId).maybeSingle();
  if (!b) return null;
  const now = Date.now();
  const at = new Date(now).toISOString();
  const set: Partial<Row> & { live_at?: string } = { checked_at: at };

  const record = await pointsHere(r.host, r.target);
  if (!mayUseDomain(b as Parameters<typeof mayUseDomain>[0])) {
    // Back on the plan that runs under our name
    set.status = "pending";
    set.problem = null;
  } else if (record.ok) {
    set.missed_at = null;
    try {
      const nudge = r.status !== "live" && (!r.nudged_at || now - Date.parse(r.nudged_at) > NUDGE_MS);
      if (nudge) set.nudged_at = at;
      const states = await Promise.all(rootHosts(r).map((h) => ensureHostname(h, nudge).then(hostnameState)));
      if (states[0] === "active") {
        set.status = "live";
        set.problem = null;
        if (r.status !== "live") set.live_at = at;
      } else if (r.status !== "live") {
        set.problem = states[0] === "blocked" ? "blocked" : "finishing";
      }
    } catch (e) {
      console.error("[site-domain] cloudflare:", e);
      if (r.status !== "live") set.problem = "finishing";
    }
  } else if (r.status !== "live") {
    set.problem = record.problem;
  } else if (record.problem !== "lookup" && (await reaches(r.host, b.slug as string, null))) {
    // Turning on Cloudflare's proxy hides the record, and the site still opens
    set.missed_at = null;
    set.problem = null;
  } else if (record.problem !== "lookup") {
    // Connected, and now pointing elsewhere: give it a while, then stop using it
    set.problem = "moved";
    if (!r.missed_at) set.missed_at = at;
    else if (now - Date.parse(r.missed_at) > MISSED_MS) set.status = "pending";
  }

  const status = set.status ?? r.status;
  const domain = status === "live" ? r.host : null;
  if (domain !== b.custom_domain) {
    const { error } = await db().from("tote_businesses").update({ custom_domain: domain }).eq("id", businessId);
    if (error) {
      // Unique: another business got there first
      if (error.code !== "23505") throw new Error(error.message);
      set.status = "pending";
      set.problem = "taken";
      delete set.live_at;
    }
    await forgetSiteDomain(r.host);
  }
  if ((set.status ?? r.status) === "live" && wantsRoot(r)) set.root_ok = await reaches(r.zone, b.slug as string, r.host);
  await db().from("tote_business_domains").update(set).eq("business_id", businessId);
  return shown({ ...r, ...set });
}

/**
 * Whose site a visitor's address opens, for the worker entry. A domain being
 * set up is checked on the spot, so its first visitor turns it on.
 */
export async function slugForHost(input: string): Promise<string | null> {
  const host = readDomain(input);
  if (!host) return null;
  const hosts = hostsFor(host);
  const find = async () => {
    const { data, error } = await db().from("tote_businesses").select("slug").in("custom_domain", hosts).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.slug as string | undefined) ?? null;
  };
  let slug = await find();
  if (!slug && domainsOn()) {
    const { data } = await db().from("tote_business_domains").select("business_id, checked_at").in("host", hosts).limit(5);
    const due = (data ?? []).filter((d) => !d.checked_at || Date.now() - Date.parse(d.checked_at as string) > 10_000);
    for (const d of due) await checkDomain(d.business_id as string).catch((e) => console.error("[site-domain] check:", e));
    if (due.length) slug = await find();
  }
  if (slug) await slugs.set(host, slug);
  return slug;
}

/** Hourly: domains still being set up, and connected ones about once a day */
export async function checkDueDomains(limit = 10): Promise<{ checked: number; live: number }> {
  if (!domainsOn()) return { checked: 0, live: 0 };
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const [waiting, due, missed] = await Promise.all([
    db().from("tote_business_domains").select("business_id").eq("status", "pending").gt("created_at", ago(45 * 86_400_000)).order("checked_at", { nullsFirst: true }).limit(limit),
    db().from("tote_business_domains").select("business_id").eq("status", "live").lt("checked_at", ago(20 * 3_600_000)).order("checked_at").limit(limit),
    db().from("tote_business_domains").select("business_id").eq("status", "live").not("missed_at", "is", null).limit(limit),
  ]);
  const ids = [...new Set([...(missed.data ?? []), ...(waiting.data ?? []), ...(due.data ?? [])].map((d) => d.business_id as string))].slice(0, limit);
  const done = await Promise.all(ids.map((id) => checkDomain(id).catch((e) => (console.error("[site-domain] check:", e), null))));
  return { checked: ids.length, live: done.filter((d) => d?.status === "live").length };
}
