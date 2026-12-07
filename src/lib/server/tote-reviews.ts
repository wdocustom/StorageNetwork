import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { emailReviewRequest, reviewPageUrl } from "@/lib/server/tote-business-emails";
import { sendSms } from "@/lib/twilio";

// ═══════════════════════════════════════════════════════════════════════════
// Review requests for tote rental bookings: sent once per booking, when the
// customer says they're ready for pickup or the business marks the totes
// picked up (completed), whichever comes first. By email, and by text when
// the customer gave a phone number. The review lands on the platform (the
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
    .select("business_id, access_token, package_name, tote_count, customer_name, customer_email, customer_phone, delivery_date, pickup_date")
    .maybeSingle();
  if (!claimed) return false;
  const { data: biz } = await db
    .from("tote_businesses")
    .select("plan, name, city, slug, logo_url, contact_email, contact_phone")
    .eq("id", claimed.business_id)
    .single();
  if (!biz) return false;
  try {
    await emailReviewRequest(
      { ...biz, name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }), slug: biz.slug as string },
      claimed as Parameters<typeof emailReviewRequest>[1],
    );
    if (claimed.customer_phone) {
      const name = displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null });
      const first = String(claimed.customer_name ?? "").split(" ")[0];
      // The email went; a failed text doesn't undo the request
      await sendSms(
        claimed.customer_phone as string,
        `${name}: thanks for moving with us${first ? `, ${first}` : ""}! How did it go? A quick review helps people nearby find us: ${reviewPageUrl(biz.slug as string, claimed.access_token as string)}`,
      ).catch((err: unknown) => console.error("[ToteReviews] review text failed:", err));
    }
    return true;
  } catch (err) {
    console.error("[ToteReviews] review request failed:", err);
    // Let a later trigger try again.
    await db.from("tote_business_bookings").update({ review_requested_at: null }).eq("id", bookingId);
    return false;
  }
}
