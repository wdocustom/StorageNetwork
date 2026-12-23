import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { displayName, subscriptionAllowsLive, type ToteBusinessPlan } from "@/lib/tote-business";
import { SETUP_EMAIL_MAX_DAYS, setupEmailDue, type SetupEmailRow } from "@/lib/tote-setup-emails";
import { emailToteSetup } from "@/lib/server/tote-business-emails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// /api/cron/tote-setup-emails — daily
//
// New tote rental businesses that set up a site but haven't gone live:
// day 1 (preview link, one next step), day 3 (the launch call), day 7 (last
// note). Rules in src/lib/tote-setup-emails.ts. Stops when they go live,
// start a plan or unsubscribe (/api/unsubscribe-setup).
// ═══════════════════════════════════════════════════════════════════════════

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = getServiceClient();
  const now = Date.now();
  const { data, error } = await db
    .from("tote_businesses")
    .select("id, plan, name, slug, city, home_zip, logo_url, subscription_status, intro_ends_at, created_at, status, setup_email_step, setup_email_at, setup_emails_off, contact_email, network_id, max_only")
    .eq("status", "draft")
    .lt("setup_email_step", 3)
    .eq("setup_emails_off", false)
    .gte("created_at", new Date(now - SETUP_EMAIL_MAX_DAYS * 86_400_000).toISOString())
    .limit(200);
  if (error || !data) return NextResponse.json({ success: false, error: error?.message }, { status: 500 });

  let sent = 0;
  const errors: string[] = [];
  for (const b of data) {
    const step = setupEmailDue(b as unknown as SetupEmailRow, now);
    if (!step || subscriptionAllowsLive((b.subscription_status as string) ?? "none")) continue;
    // Claim it first, so overlapping runs send one email
    const { data: claimed } = await db
      .from("tote_businesses")
      .update({ setup_email_step: step, setup_email_at: new Date(now).toISOString() })
      .eq("id", b.id)
      .eq("setup_email_step", step - 1)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    try {
      // The launch call email is no use to someone who already has one booked
      if (step === 2) {
        const { count } = await db.from("demo_bookings").select("id", { count: "exact", head: true }).eq("business_id", b.id).eq("status", "confirmed");
        if (count) continue;
      }
      await emailToteSetup(b.contact_email as string, step, {
        id: b.id as string,
        slug: b.slug as string,
        name: displayName({ plan: b.plan as ToteBusinessPlan, name: b.name as string, city: b.city as string | null }),
        hasArea: !!b.home_zip,
        needsLogo: b.plan === "own_brand" && !b.logo_url,
        introEndsAt: b.intro_ends_at as string | null,
      });
      sent++;
    } catch (err) {
      errors.push(`${b.id}: ${err instanceof Error ? err.message : String(err)}`);
      await db.from("tote_businesses").update({ setup_email_step: step - 1, setup_email_at: b.setup_email_at }).eq("id", b.id);
    }
  }
  return NextResponse.json({ success: true, checked: data.length, sent, errors });
}

// The scheduler (cloudflare/worker.ts) sends GET.
export async function GET(req: NextRequest) {
  return POST(req);
}
