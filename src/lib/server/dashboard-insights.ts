import "server-only";

import { getServiceClient } from "@/lib/supabase-server";

// Today → "Your page": people who opened the installer's profile page in the
// last 30 days, against the 30 before. Streams in; never holds the page.

const DAY = 24 * 60 * 60 * 1000;
export const INSIGHT_DAYS = 30;

/** The profile page as visitors reach it; links pasted from some apps carry an invisible word joiner. */
function profilePaths(slug: string): string[] {
  return [`/p/${slug}`, `/p/${slug}%E2%81%A0`];
}

export async function loadProfileViews(slug: string): Promise<{ views: number; before: number }> {
  const db = getServiceClient();
  const now = Date.now();
  const since = new Date(now - INSIGHT_DAYS * DAY).toISOString();
  const prevSince = new Date(now - 2 * INSIGHT_DAYS * DAY).toISOString();
  const count = async (from: string, to?: string) => {
    let q = db.from("platform_page_views").select("id", { count: "exact", head: true }).in("page_path", profilePaths(slug)).gte("created_at", from).not("is_bot", "is", true);
    if (to) q = q.lt("created_at", to);
    return (await q).count ?? 0;
  };
  const [views, before] = await Promise.all([count(since), count(prevSince, since)]);
  return { views, before };
}
