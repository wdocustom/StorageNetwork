// ═══════════════════════════════════════════════════════════════════════════
// Connecting a domain by signing in to the company that manages it.
//
// Domain Connect is an open standard: the owner signs in on that company's
// own site, sees what will change, approves, and comes back. We never see
// their password. Each company has to accept our templates (domain-connect/)
// first; until one does, its customers get the steps to do by hand, and the
// button appears by itself once it answers yes. docs/custom-domains.md.
//
// Rules only, no I/O (domain-connect.test.ts). Used by
// src/lib/server/domain-connect.ts.
// ═══════════════════════════════════════════════════════════════════════════

import { wantsRoot } from "@/lib/site-domain";
import { TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";

export const CONNECT_PROVIDER_ID = TOTE_BUSINESS_ROOT_DOMAIN;
/** The TXT record on storage-network.app with our public key */
export const CONNECT_KEY_HOST = "_dck1";

/** Where the owner comes back to, on the platform's own address */
export const CONNECT_BACK = "/rentals/dashboard?tab=settings&connected=domain";

/** What the domain's company says about itself */
export interface ConnectSettings {
  name: string;
  /** Where the owner signs in and approves; null: only by hand */
  signIn: string | null;
  api: string;
  /** Straight to this domain's settings there */
  panel: string | null;
}

/** An https address on a named public host, or null */
export function safeUrl(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 500) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The "_domainconnect" record's text → where to ask. Hosts come with or without a path. */
export const settingsUrl = (record: string, domain: string): string | null => {
  const at = record.replace(/^"|"$/g, "").replace(/\/+$/, "");
  return safeUrl(`https://${at}/v2/${encodeURIComponent(domain)}/settings`);
};

export function readSettings(json: unknown, domain: string): ConnectSettings | null {
  const j = (json ?? {}) as Record<string, unknown>;
  const api = safeUrl(j.urlAPI);
  const name = [j.providerDisplayName, j.providerName].find((n): n is string => typeof n === "string" && !!n.trim());
  if (!api || !name) return null;
  const panel = typeof j.urlControlPanel === "string" ? safeUrl(j.urlControlPanel.replaceAll("%domain%", encodeURIComponent(domain))) : null;
  return { name: name.trim().slice(0, 40), signIn: safeUrl(j.urlSyncUX), api, panel };
}

const base = (u: string) => u.replace(/\/+$/, "");
const template = (service: string) => `v2/domainTemplates/providers/${CONNECT_PROVIDER_ID}/services/${service}`;

/** The company answers 200 here once it has accepted the template */
export const supportUrl = (api: string, service: string) => `${base(api)}/${template(service)}`;

export type ConnectService = "booking-site-main" | "booking-site";

/** Best first: the one that also forwards acme.com, when the main address was picked */
export const servicesFor = (d: { host: string; zone: string }): ConnectService[] => (wantsRoot(d) ? ["booking-site-main", "booking-site"] : d.host === d.zone ? [] : ["booking-site"]);

/** What gets signed: everything the company will act on, already encoded */
export function connectQuery(d: { host: string; zone: string; target: string }, service: ConnectService, back: string): string {
  const site = d.target.slice(0, -(TOTE_BUSINESS_ROOT_DOMAIN.length + 1));
  const q: [string, string][] = [["domain", d.zone]];
  if (service === "booking-site") q.push(["host", d.host.slice(0, -(d.zone.length + 1))]);
  q.push(["site", site], ["redirect_uri", back]);
  return q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

/** Cloudflare wants the signature last */
export const connectUrl = (signIn: string, service: ConnectService, query: string, signature: string) =>
  `${base(signIn)}/${template(service)}/apply?${query}&key=${CONNECT_KEY_HOST}&sig=${encodeURIComponent(signature)}`;

/** The public key as the TXT records to publish at _dck1.storage-network.app */
export function keyRecords(publicKeyBase64: string, size = 200): string[] {
  const parts = publicKeyBase64.match(new RegExp(`.{1,${size}}`, "g")) ?? [];
  return parts.map((d, i) => `p=${i + 1},a=RS256,d=${d}`);
}
