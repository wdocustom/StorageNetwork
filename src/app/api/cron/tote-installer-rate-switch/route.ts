import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { stripeConfig } from "@/lib/stripe/http";
import { INSTALLER_TOTE_PRICE_CENTS } from "@/lib/tote-business";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ═══════════════════════════════════════════════════════════════════════════
// /api/cron/tote-installer-rate-switch — daily
//
// Moves tote businesses onto the $59/month installer rate on the date set in
// tote_businesses.installer_rate_from (migration 192). Used for installers
// who subscribed at a regular plan price before they were installers: they
// keep their 50%-off intro months, then switch.
//
// With a subscription: its plan item moves to $59/month from the next
// invoice (no proration), any leftover intro discount is removed, and the
// subscription is tagged rate=installer. Without one: the business is just
// marked, so its checkout uses the installer rate. Either way installer_rate
// is set and installer_rate_from cleared, so it runs once.
// The tote manager add-on is its own subscription and isn't touched.
// ═══════════════════════════════════════════════════════════════════════════

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ success: false, error: "Stripe not configured." }, { status: 500 });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());

  const db = getServiceClient();
  const { data: due, error } = await db
    .from("tote_businesses")
    .select("id, stripe_subscription_id, subscription_status")
    .not("installer_rate_from", "is", null)
    .lte("installer_rate_from", new Date().toISOString())
    .limit(50);
  if (error || !due) return NextResponse.json({ success: false, error: error?.message }, { status: 500 });

  const switched: string[] = [];
  const errors: string[] = [];
  for (const b of due) {
    try {
      const subId = b.stripe_subscription_id as string | null;
      if (subId && b.subscription_status !== "canceled") {
        const sub = await stripe.subscriptions.retrieve(subId);
        const item = sub.items.data[0];
        if (!item) throw new Error("subscription has no items");
        const product = typeof item.price.product === "string" ? item.price.product : item.price.product.id;
        await stripe.subscriptions.update(subId, {
          items: [{ id: item.id, price_data: { currency: "usd", product, unit_amount: INSTALLER_TOTE_PRICE_CENTS, recurring: { interval: "month" } } }],
          proration_behavior: "none",
          discounts: [],
          metadata: { ...sub.metadata, rate: "installer" },
        });
      }
      const { error: upErr } = await db
        .from("tote_businesses")
        .update({ installer_rate: true, installer_rate_from: null, intro_ends_at: null, billing: "monthly", updated_at: new Date().toISOString() })
        .eq("id", b.id);
      if (upErr) throw new Error(upErr.message);
      switched.push(b.id as string);
    } catch (e) {
      errors.push(`${b.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const result = { success: errors.length === 0, due: due.length, switched, errors: errors.length ? errors : undefined };
  console.log("[ToteInstallerRateSwitch] done:", result);
  return NextResponse.json(result, { status: errors.length ? 500 : 200 });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
