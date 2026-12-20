import "server-only";
import type { RawPost } from "@/lib/max-leads";

// ═══════════════════════════════════════════════════════════════════════════
// Public Reddit posts in city subreddits (r/Omaha, r/CouncilBluffs) that
// mention moving, boxes or packing, from the last week. Scoring and
// routing happen in the engine; this only collects.
//
// With REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (a "script" or "web" app
// at reddit.com/prefs/apps) it uses Reddit's API; without them, the public
// search JSON, which Reddit may refuse from cloud servers. MAX_LEADS_REDDIT=off
// turns it off. Read-only: we never post.
// ═══════════════════════════════════════════════════════════════════════════

const UA = "web:storage-network-max-leads:v1.0";
const QUERY = '"moving boxes" OR "free boxes" OR "moving totes" OR "packing" OR "moving next" OR "need boxes" OR "moving supplies" OR "moving soon"';

/** "Council Bluffs" → "CouncilBluffs" */
export const subredditFor = (city: string) => city.replace(/[^A-Za-z0-9]/g, "");

type Child = { data?: { permalink?: string; title?: string; selftext?: string; author?: string; created_utc?: number; subreddit?: string; id?: string; over_18?: boolean; stickied?: boolean } };

async function token(fetcher: typeof fetch): Promise<string | null> {
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  const res = await fetcher("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`Reddit token ${res.status}`);
  return ((await res.json()) as { access_token?: string }).access_token ?? null;
}

export function redditEnabled(): boolean {
  return (process.env.MAX_LEADS_REDDIT ?? "on").toLowerCase() !== "off";
}

/**
 * Recent posts from these cities' subreddits, tagged with the city they
 * came from. One request for all of them.
 */
export async function fetchRedditPosts(cities: { city: string; state: string }[], fetcher: typeof fetch = fetch): Promise<RawPost[]> {
  const bySub = new Map(cities.map((c) => [subredditFor(c.city).toLowerCase(), c]));
  const subs = [...bySub.keys()].filter(Boolean);
  if (!subs.length) return [];
  const bearer = await token(fetcher);
  const params = new URLSearchParams({ q: QUERY, restrict_sr: "on", sort: "new", t: "week", limit: "100", raw_json: "1" });
  const base = bearer ? "https://oauth.reddit.com" : "https://www.reddit.com";
  const res = await fetcher(`${base}/r/${subs.join("+")}/search${bearer ? "" : ".json"}?${params}`, {
    headers: { "User-Agent": UA, Accept: "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
  });
  if (!res.ok) throw new Error(`Reddit search ${res.status}`);
  const json = (await res.json()) as { data?: { children?: Child[] } };
  return (json.data?.children ?? []).flatMap(({ data: d }): RawPost[] => {
    if (!d?.permalink || !d.created_utc || d.over_18 || d.stickied) return [];
    const from = bySub.get((d.subreddit ?? "").toLowerCase());
    return [
      {
        source: "reddit",
        url: `https://www.reddit.com${d.permalink}`,
        id: d.id ?? null,
        title: d.title ?? null,
        body: (d.selftext ?? "").slice(0, 2000) || null,
        author: d.author ? `u/${d.author}` : null,
        postedAt: new Date(d.created_utc * 1000).toISOString(),
        city: from?.city ?? null,
        state: from?.state ?? null,
      },
    ];
  });
}
