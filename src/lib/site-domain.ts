// ═══════════════════════════════════════════════════════════════════════════
// A rental business's own domain on its booking site ("www.acmetotes.com"
// next to "acme.storage-network.app"). Both addresses open the same site.
//
// The owner adds one CNAME record pointing at their storage-network.app
// address. Requests for their domain then reach our Cloudflare zone, and the
// worker entry (cloudflare/worker.ts) hands them to the app as requests for
// their storage-network.app address, so nothing past it needs to know.
//
// Shared rules, client and server safe, no I/O (site-domain.test.ts). The
// lookups are in src/lib/server/site-domains.ts.
// ═══════════════════════════════════════════════════════════════════════════

import { TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";

/** Set by the worker entry on requests to a business's own domain, and only there */
export const SITE_HOST_HEADER = "x-site-host";
/** On every response from a business's own domain: how we check it reaches us */
export const SITE_SLUG_HEADER = "x-booking-site";

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const DOMAIN_RE = new RegExp(`^(?:${LABEL}\\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$`);

/** Our own addresses: they go to the app as they are */
export function isPlatformHost(host: string): boolean {
  const h = host.toLowerCase().split(":")[0];
  return (
    h === TOTE_BUSINESS_ROOT_DOMAIN ||
    h.endsWith(`.${TOTE_BUSINESS_ROOT_DOMAIN}`) ||
    h.endsWith(".workers.dev") ||
    h === "localhost" ||
    !DOMAIN_RE.test(h)
  );
}

/** What someone types or pastes ("https://www.Acme.com/book") → "www.acme.com" */
export function readDomain(input: string): string | null {
  const raw = (input ?? "").trim().toLowerCase();
  if (!raw || raw.includes("@") || /\s/.test(raw)) return null;
  let host: string;
  try {
    host = new URL(/^[a-z]+:\/\//.test(raw) ? raw : `https://${raw}`).hostname.replace(/\.$/, "");
  } catch {
    return null;
  }
  // 64: the longest name a certificate takes
  return host.length <= 64 && DOMAIN_RE.test(host) && !isPlatformHost(host) ? host : null;
}

export const withoutWww = (host: string) => host.replace(/^www\./, "");

/** The addresses a connected host may be stored under: acme.com is served by www.acme.com */
export const hostsFor = (host: string): string[] => {
  const h = host.toLowerCase().split(":")[0];
  return h.startsWith("www.") ? [h] : [h, `www.${h}`];
};

// ── The worker entry's part ──────────────────────────────────────────────

/**
 * A request to a business's own domain, as a request to its storage-network.app
 * address. Same-site form posts stay same-site: Next refuses one whose Origin
 * isn't its Host, so an Origin on their domain moves along with the host, and
 * any other Origin is left to be refused.
 */
export function toBookingSite(request: Request, slug: string): Request {
  const url = new URL(request.url);
  const from = url.host;
  const to = `${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`;
  url.protocol = "https:";
  url.port = "";
  url.hostname = to;
  const headers = new Headers(request.headers);
  headers.set("host", to);
  headers.delete("x-forwarded-host");
  const origin = headers.get("origin");
  if (origin && origin.replace(/^https?:\/\//, "") === from) headers.set("origin", `https://${to}`);
  headers.set(SITE_HOST_HEADER, from.split(":")[0]);
  return new Request(url.toString(), new Request(request, { headers }));
}

/** The app's answer, back on their domain: a redirect inside the site stays there */
export function fromBookingSite(res: Response, slug: string, host: string): Response {
  const out = new Response(res.body, res);
  const to = out.headers.get("location");
  const site = `https://${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`;
  if (to && (to === site || to.startsWith(`${site}/`))) out.headers.set("location", `https://${host}${to.slice(site.length) || "/"}`);
  out.headers.set(SITE_SLUG_HEADER, slug);
  return out;
}

// ── Where they manage the domain ─────────────────────────────────────────

export interface DomainProvider {
  id: string;
  name: string;
  url: string;
  /** Endings of its name servers */
  ns: string[];
}

export const PROVIDERS: DomainProvider[] = [
  { id: "godaddy", name: "GoDaddy", url: "https://www.godaddy.com", ns: ["domaincontrol.com"] },
  { id: "namecheap", name: "Namecheap", url: "https://www.namecheap.com", ns: ["registrar-servers.com", "namecheaphosting.com"] },
  { id: "squarespace", name: "Squarespace", url: "https://www.squarespace.com", ns: ["squarespacedns.com", "googledomains.com"] },
  { id: "ionos", name: "IONOS", url: "https://www.ionos.com", ns: ["ui-dns.com", "ui-dns.org", "ui-dns.net", "ui-dns.biz", "ui-dns.de"] },
  { id: "wix", name: "Wix", url: "https://www.wix.com", ns: ["wixdns.net"] },
  { id: "cloudflare", name: "Cloudflare", url: "https://dash.cloudflare.com", ns: ["ns.cloudflare.com"] },
  { id: "porkbun", name: "Porkbun", url: "https://porkbun.com", ns: ["porkbun.com"] },
  { id: "bluehost", name: "Bluehost", url: "https://www.bluehost.com", ns: ["bluehost.com"] },
  { id: "hostgator", name: "HostGator", url: "https://www.hostgator.com", ns: ["hostgator.com"] },
  { id: "siteground", name: "SiteGround", url: "https://www.siteground.com", ns: ["siteground.net", "sgvps.net"] },
  { id: "hostinger", name: "Hostinger", url: "https://www.hostinger.com", ns: ["dns-parking.com", "hostinger.com"] },
  { id: "networksolutions", name: "Network Solutions", url: "https://www.networksolutions.com", ns: ["worldnic.com"] },
  { id: "namecom", name: "Name.com", url: "https://www.name.com", ns: ["name.com"] },
  { id: "dreamhost", name: "DreamHost", url: "https://www.dreamhost.com", ns: ["dreamhost.com"] },
  { id: "wordpress", name: "WordPress.com", url: "https://wordpress.com", ns: ["wordpress.com"] },
  { id: "vercel", name: "Vercel", url: "https://vercel.com", ns: ["vercel-dns.com"] },
];

export function providerFromNs(ns: string[]): DomainProvider | null {
  const names = ns.map((n) => n.toLowerCase().replace(/\.$/, ""));
  return PROVIDERS.find((p) => p.ns.some((end) => names.some((n) => n === end || n.endsWith(`.${end}`)))) ?? null;
}

export const providerById = (id: string | null | undefined) => PROVIDERS.find((p) => p.id === id) ?? null;

// ── What the owner adds ──────────────────────────────────────────────────

/** "www" for www.acme.com on acme.com; "@" for the domain itself */
export const recordName = (host: string, zone: string) => (host === zone ? "@" : host.slice(0, -(zone.length + 1)));

/** The main address was picked: acme.com should end up on www.acme.com */
export const wantsRoot = (d: { host: string; zone: string }) => d.host === `www.${d.zone}`;

/** What to do about acme.com itself: Cloudflare takes a second record there, everyone else forwards it */
export const rootStep = (provider: string | null): "record" | "forward" => (provider === "cloudflare" ? "record" : "forward");

/** Why a domain isn't connected yet, in the owner's words */
export const PROBLEMS = {
  no_record: "We don't see the record yet. New records usually show up within a few minutes, sometimes a few hours.",
  wrong_record: "There's a record for this address, but it points somewhere else. Change it to the value shown here.",
  proxied: "Almost there. In Cloudflare, set this record's proxy status to “DNS only” (the gray cloud).",
  finishing: "Your record is right. We're setting up the secure connection, usually a few minutes.",
  blocked: "Your domain company isn't letting us set up the secure connection. Contact us and we'll sort it out with you.",
  taken: "This domain is already connected to another business here. If it's yours, contact us.",
  moved: "Your domain has stopped pointing here. Check that the record below is still in place.",
  lookup: "We couldn't check just now. We'll try again shortly.",
} as const;
export type DomainProblem = keyof typeof PROBLEMS;

export interface SiteDomain {
  zone: string;
  host: string;
  target: string;
  provider: string | null;
  status: "pending" | "live";
  problem: DomainProblem | null;
  root_ok: boolean;
}

/** The message for whoever looks after their website */
export function helperMessage(d: Pick<SiteDomain, "zone" | "host" | "target" | "provider">): string {
  const lines = [
    `Hi! Please connect ${d.host} to our booking site. It takes about five minutes in the DNS settings for ${d.zone}.`,
    "",
    "1. Add this record. If there's already one with the same name, change it instead:",
    "   Type: CNAME",
    `   Name: ${recordName(d.host, d.zone)}`,
    `   Value: ${d.target}`,
    ...(d.provider === "cloudflare" ? ["   Proxy status: DNS only"] : []),
  ];
  if (wantsRoot(d)) {
    lines.push(
      "",
      ...(rootStep(d.provider) === "record"
        ? ["2. Do the same for the domain itself, in place of any A or AAAA records on it:", "   Type: CNAME", "   Name: @", `   Value: ${d.target}`, "   Proxy status: DNS only"]
        : [`2. Forward ${d.zone} to https://${d.host} (permanent, 301).`]),
    );
  }
  lines.push("", "Please leave the name servers and the email (MX and TXT) records as they are. Thank you!");
  return lines.join("\n");
}

// ── Reading Cloudflare's answer ──────────────────────────────────────────

export interface CustomHostname {
  id: string;
  hostname: string;
  status?: string;
  ssl?: { status?: string; validation_errors?: { message?: string }[] } | null;
}

/** Cloudflare's two checks: it has the name, and the certificate is out */
export function hostnameState(h: CustomHostname | null): "active" | "waiting" | "blocked" {
  if (!h) return "waiting";
  if (h.status === "active" && h.ssl?.status === "active") return "active";
  if (h.status === "blocked" || (h.ssl?.validation_errors ?? []).some((e) => /\bcaa\b/i.test(e.message ?? ""))) return "blocked";
  return "waiting";
}
