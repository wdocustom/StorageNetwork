import "server-only";
import { after } from "next/server";
import zipcodes from "@/lib/zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { regionSlug } from "@/lib/server/region-pages";
import { isDemoSlug } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// IndexNow (Bing, Yandex, Seznam, Naver…; Bing's index feeds Copilot and
// ChatGPT search): tell search engines a page changed instead of waiting
// for a crawl. Google doesn't take IndexNow; it reads the sitemap's lastmod.
//
// Needs INDEXNOW_KEY (8–128 letters, digits or dashes); the key is served
// as plain text at /<key>.txt (next.config.mjs rewrites it to
// app/indexnow-key.txt), which proves we own the host. Without the key, or
// outside production, nothing is sent.
// ═══════════════════════════════════════════════════════════════════════════

const HOST = "storage-network.app";
const BASE = `https://${HOST}`;
const ENDPOINT = "https://api.indexnow.org/indexnow";

export function indexNowKey(): string | null {
  const k = process.env.INDEXNOW_KEY?.trim();
  return k && /^[A-Za-z0-9-]{8,128}$/.test(k) ? k : null;
}

/** Submit main-domain URLs. Never throws. */
export async function submitToIndexNow(urls: string[]): Promise<void> {
  const key = indexNowKey();
  const list = Array.from(new Set(urls.filter((u) => u.startsWith(`${BASE}/`) || u === BASE))).slice(0, 10_000);
  if (!key || !list.length || process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV !== "production") return;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: HOST, key, keyLocation: `${BASE}/${key}.txt`, urlList: list }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok && res.status !== 202) console.error("[IndexNow] submit failed:", res.status);
  } catch (err) {
    console.error("[IndexNow] submit failed:", err);
  }
}

/**
 * A rental business's public pages changed (it went live, or changed its
 * profile, prices or service area): its profile, every city page it's on,
 * and the city directory. Live, non-demo businesses only. Runs after the
 * response, so the owner's save isn't slowed.
 */
export function announceToteBusiness(businessId: string): void {
  const run = async () => {
    const { data } = await getServiceClient().from("tote_businesses").select("slug, status, service_zips").eq("id", businessId).maybeSingle();
    if (!data || data.status !== "live" || isDemoSlug(data.slug as string)) return;
    const cities = new Set<string>();
    for (const zip of (data.service_zips as string[] | null) ?? []) {
      const info = zipcodes.lookup(zip);
      if (info) cities.add(regionSlug(info.city, info.state));
    }
    await submitToIndexNow([`${BASE}/providers/${data.slug}`, `${BASE}/tote-rentals`, ...[...cities].map((c) => `${BASE}/tote-rentals/${c}`)]);
  };
  try {
    after(run);
  } catch {
    // Outside a request (scripts, tests): run it now, unawaited
    void run().catch(() => {});
  }
}
