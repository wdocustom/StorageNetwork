import "server-only";

import { createPrivateKey, sign } from "node:crypto";
import { connectQuery, connectUrl, readSettings, servicesFor, settingsUrl, supportUrl, type ConnectService, type ConnectSettings } from "@/lib/domain-connect";
import type { SiteDomain } from "@/lib/site-domain";

// Asking a domain's company whether its owner can connect by signing in there
// (src/lib/domain-connect.ts has the rules).

const TIMEOUT_MS = 5_000;

const get = (url: string) => fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });

/** `text`: the domain's _domainconnect TXT records */
export async function connectSettings(zone: string, text: string[]): Promise<ConnectSettings | null> {
  for (const t of text.slice(0, 2)) {
    const url = settingsUrl(t, zone);
    if (!url) continue;
    try {
      const res = await get(url);
      const s = res.ok ? readSettings(await res.json(), zone) : null;
      if (s) return s;
    } catch {
      // A stale record, or the company isn't answering: by hand, then
    }
  }
  return null;
}

/** The signing key (docs/custom-domains.md): PKCS#8, as base64 on one line or as a PEM */
function privateKey() {
  const raw = process.env.DOMAIN_CONNECT_PRIVATE_KEY?.trim();
  if (!raw) return null;
  try {
    return raw.includes("BEGIN") ? createPrivateKey(raw.replaceAll("\\n", "\n")) : createPrivateKey({ key: Buffer.from(raw, "base64"), format: "der", type: "pkcs8" });
  } catch {
    console.error("[domain-connect] DOMAIN_CONNECT_PRIVATE_KEY can't be read");
    return null;
  }
}

/** The best template of ours this company has accepted */
export async function acceptedService(s: ConnectSettings, d: { host: string; zone: string }): Promise<ConnectService | null> {
  if (!s.signIn || !privateKey()) return null;
  const services = servicesFor(d);
  const ok = await Promise.all(services.map((x) => get(supportUrl(s.api, x)).then((r) => r.ok).catch(() => false)));
  return services.find((_, i) => ok[i]) ?? null;
}

/** Where to send the owner: signed, so nobody can change where the domain ends up */
export function signedConnectUrl(s: ConnectSettings, service: ConnectService, d: Pick<SiteDomain, "host" | "zone" | "target">, back: string): string | null {
  const key = privateKey();
  if (!key || !s.signIn) return null;
  const query = connectQuery(d, service, back);
  return connectUrl(s.signIn, service, query, sign("RSA-SHA256", Buffer.from(query), key).toString("base64"));
}
