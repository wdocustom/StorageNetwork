import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { emailReviewRequest } from "@/lib/server/tote-business-emails";

// ═══════════════════════════════════════════════════════════════════════════
// Review requests for tote rental bookings: sent once per booking, when the
// customer says they're ready for pickup or the business marks the totes
// picked up (completed), whichever comes first, by email. The review lands on the platform (the
// business's booking site and profile); the thank-you after it offers the
// business's Google profile to everyone who reviews.
// ═══════════════════════════════════════════════════════════════════════════

/** Send the booking's review request if it hasn't gone out. Returns whether this call sent it. */
export async function sendReviewRequestOnce(bookingId: string): Promise<boolean> {
  const db = getServiceClient();
  // Claim it first, so two triggers at once send one email.
  const { data: claimed } = await db
    .from("tote_business_bookings")
    .update({ review_requested_at: new Date().toISOString() })
    .eq("id", bookingId)
    .is("review_requested_at", null)
    .neq("status", "cancelled")
    .select("business_id, access_token, package_name, tote_count, customer_name, customer_email, delivery_date, pickup_date")
    .maybeSingle();
  if (!claimed) return false;
  const { data: biz } = await db
    .from("tote_businesses")
    .select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone")
    .eq("id", claimed.business_id)
    .single();
  if (!biz) return false;
  try {
    await emailReviewRequest(
      { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }), slug: biz.slug as string },
      claimed as Parameters<typeof emailReviewRequest>[1],
    );
    return true;
  } catch (err) {
    console.error("[ToteReviews] review request failed:", err);
    // Let a later trigger try again.
    await db.from("tote_business_bookings").update({ review_requested_at: null }).eq("id", bookingId);
    return false;
  }
}
