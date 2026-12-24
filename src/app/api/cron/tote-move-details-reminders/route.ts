import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, type ToteBusinessPlan } from "@/lib/tote-business";
import { emailMoveDetailsReminder } from "@/lib/server/tote-business-emails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// /api/cron/tote-move-details-reminders — daily
//
// Customers book with a package, their dates, name and email; the rest of
// their move details (addresses, phone, times) come from the link in their
// email. (Older bookings had no dates either.) A booking
// still without them a day later gets one reminder (details_reminded_at,
// migration 193). Bookings older than two weeks are left to the business.
// ═══════════════════════════════════════════════════════════════════════════

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = getServiceClient();
  const now = Date.now();
  const { data: due, error } = await db
    .from("tote_business_bookings")
    .select("id, business_id, access_token, package_name, tote_count, customer_name, customer_email, agreement_signed_name, payment_status, delivery_date, pickup_date")
    .is("delivery_address", null)
    .eq("is_seed", false)
    .is("details_reminded_at", null)
    .eq("status", "requested")
    .in("payment_status", ["paid", "unpaid"])
    .lte("created_at", new Date(now - 20 * 3600_000).toISOString())
    .gte("created_at", new Date(now - 14 * 86400_000).toISOString())
    .limit(100);
  if (error || !due) return NextResponse.json({ success: false, error: error?.message }, { status: 500 });

  let sent = 0;
  const errors: string[] = [];
  for (const b of due) {
    // Claim it first, so overlapping runs send one email.
    const { data: claimed } = await db
      .from("tote_business_bookings")
      .update({ details_reminded_at: new Date().toISOString() })
      .eq("id", b.id)
      .is("details_reminded_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const { data: biz } = await db.from("tote_businesses").select("plan, name, city, slug, logo_url, custom_domain, contact_email, contact_phone").eq("id", b.business_id).single();
    if (!biz) continue;
    try {
      await emailMoveDetailsReminder(
        {
          name: displayName({ plan: biz.plan as ToteBusinessPlan, name: biz.name as string, city: biz.city as string | null }),
          slug: biz.slug as string,
          contact_email: biz.contact_email as string | null,
          contact_phone: biz.contact_phone as string | null,
          plan: biz.plan as string,
          logo_url: biz.logo_url as string | null,
        },
        { ...(b as unknown as Parameters<typeof emailMoveDetailsReminder>[1]), paid: b.payment_status === "paid" },
      );
      sent++;
    } catch (err) {
      errors.push(`${b.id}: ${err instanceof Error ? err.message : String(err)}`);
      await db.from("tote_business_bookings").update({ details_reminded_at: null }).eq("id", b.id);
    }
  }
  return NextResponse.json({ success: true, due: due.length, sent, errors });
}

// The scheduler (cloudflare/worker.ts) sends GET.
export async function GET(req: NextRequest) {
  return POST(req);
}
