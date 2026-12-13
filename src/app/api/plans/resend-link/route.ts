import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { getPlanById } from "@/lib/plans-config";
import {
  sendLadderJigAccessEmail,
  sendPlanAccessEmail,
  sendPurchaseLinksEmail,
  sendTotePlanAccessEmail,
} from "@/lib/emails/plansTemplates";
import { otherPurchaseItems, otherPurchasesFor, sameEmail, whereEmail } from "@/lib/server/plan-buyer";
import { libraryHref } from "@/lib/plan-library";
import { LADDER_JIG_PLAN_ID } from "@/lib/ladder-jig";
import { TOTE_PLAN_ID, isTotePlanTier, parseTotePlanDesign } from "@/lib/tote-plans";

// "Resend my link": every purchase made with an email. Plans in
// public_plan_purchases get their own access email again; $29 shed and coop
// designs and Custom Builder plans come together in one email with their
// links and My Builds. Plan-filtered requests (planId) resend that plan only.

export async function POST(request: NextRequest) {
  try {
    const { email, planId } = await request.json() as { email: string; planId?: string };
    if (typeof email !== "string" || !email.trim()) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    const supabase = getServiceClient();

    // Find all purchases for this email (optionally filtered by plan)
    let query = whereEmail(
      supabase.from("public_plan_purchases").select("access_token, email, plan_id, tier, build_config"),
      "email",
      email,
    );

    if (planId) query = query.eq("plan_id", planId);

    const [{ data }, others] = await Promise.all([
      query,
      planId ? Promise.resolve({ designs: [], builder: [] }) : otherPurchasesFor(email.trim()),
    ]);
    const purchases = (data ?? []).filter((p) => sameEmail(p.email, email));

    // Never reveals whether the email has purchases: always success.
    const to = email.toLowerCase().trim();

    const links = otherPurchaseItems(others);
    if (links.length) {
      const anyToken = others.designs[0]?.token ?? others.builder[0]?.access_token;
      await sendPurchaseLinksEmail(to, links, libraryHref(anyToken));
    }

    // Send one email per purchased plan; record the ones that went out.
    for (const purchase of purchases) {
      let sent: { success: boolean } | null = null;
      if (purchase.plan_id === LADDER_JIG_PLAN_ID) {
        sent = await sendLadderJigAccessEmail(to, purchase.access_token);
      } else if (purchase.plan_id === TOTE_PLAN_ID) {
        const design = parseTotePlanDesign(purchase.build_config);
        if (design && isTotePlanTier(purchase.tier)) {
          sent = await sendTotePlanAccessEmail(to, design, purchase.tier, purchase.access_token);
        }
      } else {
        const plan = getPlanById(purchase.plan_id);
        if (plan) sent = await sendPlanAccessEmail(to, plan, purchase.access_token);
      }
      if (sent?.success) {
        await supabase.from("public_plan_purchases").update({ email_sent: true }).eq("access_token", purchase.access_token);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[PlansResendLink]", err);
    return NextResponse.json({ error: "Failed to resend link." }, { status: 500 });
  }
}
