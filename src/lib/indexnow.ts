// ═══════════════════════════════════════════════════════════════════════════
// IndexNow — tell Bing (whose index grounds Copilot and ChatGPT search),
// Yandex, Seznam and Naver which pages changed instead of waiting for a crawl.
// The key is public by design: engines verify it at /<key>.txt (public/).
// scripts/indexnow.mjs uses the same key for manual pings.
// ═══════════════════════════════════════════════════════════════════════════

import { CATEGORIES_WITH_OWN_PAGES, categoryPath, planPagePathsAll, visibleCategories } from "@/lib/catalog";
import { PAGE_UPDATED } from "@/lib/sitemap-dates";

export const INDEXNOW_HOST = "storage-network.app";
export const INDEXNOW_KEY = "376a5f40d65401f57410d6ba4dde902f";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pages whose content date (sitemap-dates.ts) falls within the last `days`
 * days, as site paths. "/plans/[category]/[item]" expands to every plan page
 * and "/plans/[category]" to the shared category pages; the
 * become-installer template is left out (58 near-identical pages).
 */
export function recentlyUpdatedPaths(now: Date, days: number): string[] {
  const since = now.getTime() - days * DAY_MS;
  const paths: string[] = [];
  for (const [page, date] of Object.entries(PAGE_UPDATED)) {
    if (Date.parse(`${date}T00:00:00Z`) < since) continue;
    if (page === "/plans/[category]/[item]") paths.push(...planPagePathsAll());
    else if (page === "/plans/[category]") paths.push(...visibleCategories().filter((c) => !CATEGORIES_WITH_OWN_PAGES.includes(c.slug)).map(categoryPath));
    else if (page !== "/become-installer") paths.push(page);
  }
  return paths;
}

/** Any engine that takes a ping shares it with the others. The shared address
 *  turns Cloudflare's servers away (429), so the engines' own come next. */
const ENDPOINTS = ["https://api.indexnow.org/indexnow", "https://www.bing.com/indexnow", "https://yandex.com/indexnow", "https://search.seznam.cz/indexnow"];

/** Send full URLs to the first engine that accepts them. `tried` is each answer, in order. */
export async function sendIndexNow(urlList: string[], key: string): Promise<{ status: number; ok: boolean; tried: string[] }> {
  const body = JSON.stringify({ host: INDEXNOW_HOST, key, keyLocation: `https://${INDEXNOW_HOST}/${key}.txt`, urlList });
  const tried: string[] = [];
  let status = 0;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body, signal: AbortSignal.timeout(8000) });
      status = res.status;
    } catch {
      status = 0;
    }
    tried.push(`${new URL(url).host} ${status || "no answer"}`);
    if (status === 200 || status === 202) return { status, ok: true, tried };
  }
  return { status, ok: false, tried };
}

/** Site paths, with the site's own key */
export const submitIndexNow = (paths: string[]) =>
  sendIndexNow(
    paths.map((p) => `https://${INDEXNOW_HOST}${p}`),
    INDEXNOW_KEY,
  );
