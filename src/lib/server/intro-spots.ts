import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { INTRO_SPOTS, INTRO_SPOTS_SINCE } from "@/lib/tote-business";

/**
 * Intro-offer spots still open: INTRO_SPOTS minus the businesses that got
 * the offer since INTRO_SPOTS_SINCE. On a lookup error, assume none left
 * (never promise an offer we can't confirm).
 */
export async function introSpotsLeft(): Promise<number> {
  const { count, error } = await getServiceClient()
    .from("tote_businesses")
    .select("id", { count: "exact", head: true })
    .not("intro_ends_at", "is", null)
    .gte("created_at", INTRO_SPOTS_SINCE);
  if (error || count === null) {
    console.error("[IntroSpots]", error?.message);
    return 0;
  }
  return Math.max(0, INTRO_SPOTS - count);
}
