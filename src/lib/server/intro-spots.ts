import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { getServiceClient } from "@/lib/supabase-server";
import { INTRO_SPOTS, INTRO_SPOTS_SINCE } from "@/lib/tote-business";

const TAG = "intro-spots";

async function count(): Promise<number> {
  const { count, error } = await getServiceClient()
    .from("tote_businesses")
    .select("id", { count: "exact", head: true })
    .not("intro_ends_at", "is", null)
    .gte("created_at", INTRO_SPOTS_SINCE);
  if (error || count === null) throw new Error(error?.message ?? "no count");
  return Math.max(0, INTRO_SPOTS - count);
}

/**
 * Intro-offer spots still open, exactly: INTRO_SPOTS minus the businesses
 * that got the offer since INTRO_SPOTS_SINCE. For signup, which grants the
 * offer. On a lookup error, assume none left (never promise an offer we
 * can't confirm).
 */
export async function introSpotsLeft(): Promise<number> {
  try {
    return await count();
  } catch (err) {
    console.error("[IntroSpots]", err);
    return 0;
  }
}

const cached = unstable_cache(count, [TAG], { revalidate: 300, tags: [TAG] });

/**
 * The same, cached up to 5 minutes, for the sales pages. A database query
 * during render would make them render on every request (no-store fetch);
 * cached, they're served from the page cache. Refreshed the moment a signup
 * takes a spot (introSpotTaken). Errors aren't cached.
 */
export async function introSpotsLeftCached(): Promise<number> {
  try {
    return await cached();
  } catch (err) {
    console.error("[IntroSpots]", err);
    return 0;
  }
}

/** A signup took a spot: the sales pages' count refreshes. */
export function introSpotTaken(): void {
  try {
    revalidateTag(TAG);
  } catch {
    // Outside a request (scripts, tests)
  }
}
