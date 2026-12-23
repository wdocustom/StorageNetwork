"use server";

// ═══════════════════════════════════════════════════════════════════════════
// MY BUILDS — every plan a buyer owns, from any one of their access links
//
// Guest buyers have no account: each purchase is an access token emailed to
// them. Any valid token — a tote rack, jig or chair plan, a $29 shed or coop
// design, a Custom Builder plan (lib/server/plan-buyer) — opens the
// library of purchases made with the same email, and each item opens with
// ITS OWN token — so access is exactly what was bought, nothing more.
//
// All-Access: owning any tote plan means unlimited tote plans, so the
// library offers "Build another plan" (buildAnotherHref) and marks free
// plans "Included".
// ═══════════════════════════════════════════════════════════════════════════

import { recordPlanActivity } from "@/lib/server/plan-activity";
import { buyerByToken, otherPurchaseItems, otherPurchasesFor, sameEmail, whereEmail } from "@/lib/server/plan-buyer";
import { STRUCTURES_PATH } from "@/lib/schema/structures";
import { miniOwnerOffer } from "@/lib/plan-library";
import { getServiceClient } from "@/lib/supabase-server";
import { checkPlanDevice } from "@/lib/server/plan-device";
import { getPlanById } from "@/lib/plans-config";
import {
  TOTE_PLAN_ID,
  isTotePlanProduct,
  isTotePlanTier,
  parseTotePlanDesign,
  totePlanName,
  totePlanSummary,
  TOTE_RACKS_PATH,
} from "@/lib/tote-plans";
import { CHAIR_BUILD_PATH, CHAIR_PLAN_ID } from "@/lib/chair/paths";
import { LADDER_JIG_NAME, LADDER_JIG_OWNER_PRICE, LADDER_JIG_PLAN_ID, LADDER_JIG_TAGLINE, LADDER_JIG_PATH } from "@/lib/ladder-jig";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LibraryItem {
  kind: "tote" | "jig" | "chair" | "shed" | "coop" | "custom";
  title: string;
  subtitle: string;
  badge?: string;
  purchasedAt: string;
  href: string;
}

export type LibraryResult =
  | {
      ok: true;
      /** Masked, for "Plans for jo•••@example.com" */
      emailHint: string;
      items: LibraryItem[];
      /** Shown when they own a tote plan but not the jig */
      jigOffer?: { href: string; price: number };
      /** Shown when they own the 27-gallon plans but not the Mini ones */
      miniOffer?: { href: string; price: number };
      /** All-Access owners: the designer in "included" mode */
      buildAnotherHref?: string;
      /** Shed or coop design owners: the designer, for the next one */
      designAnotherHref?: string;
    }
  | { ok: false; error: string; verify?: { token: string; emailHint: string } };

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "your email";
  return `${user.slice(0, 2)}•••@${domain}`;
}

interface Row {
  access_token: string;
  email: string;
  plan_id: string;
  tier: string | null;
  build_config: unknown;
  purchased_at: string;
  included_from: string | null;
}

export async function listMyPlans(token: string): Promise<LibraryResult> {
  if (!token || !UUID_RE.test(token)) return { ok: false, error: "This link is invalid or has expired." };
  try {
    const db = getServiceClient();
    const buyer = await buyerByToken(token);
    if (!buyer) return { ok: false, error: "This link is invalid or has expired." };
    // Only a plan link from a public_plan_purchases row gets the first-device
    // pass: design links are shared on purpose, and builder plans never had it.
    const device = await checkPlanDevice(buyer.email, { noFirstDevice: buyer.source !== "plan" });
    if (!device.ok) {
      if (buyer.owner) await recordPlanActivity(buyer.owner, "open_needs_code", { detail: "library" });
      return {
        ok: false,
        error: "Confirm it's you to open your plans on this device.",
        verify: { token, emailHint: device.emailHint },
      };
    }

    if (buyer.owner) await recordPlanActivity(buyer.owner, "library_open");

    const [{ data }, others] = await Promise.all([
      whereEmail(
        db.from("public_plan_purchases").select("access_token, email, plan_id, tier, build_config, purchased_at, included_from"),
        "email",
        buyer.email,
      ).order("purchased_at", { ascending: false }),
      otherPurchasesFor(buyer.email),
    ]);
    const rows = (data ?? []).filter((r) => sameEmail(r.email, buyer.email));

    const items: LibraryItem[] = [];
    let firstToteToken: string | null = null;
    let ownsJig = false;
    let allAccessToken: string | null = null;
    let ownsMini = false;

    for (const row of (rows ?? []) as Row[]) {
      if (isTotePlanProduct(row.plan_id)) {
        const design = parseTotePlanDesign(row.build_config);
        if (!design || !isTotePlanTier(row.tier)) continue;
        firstToteToken ??= row.access_token;
        if (row.plan_id === TOTE_PLAN_ID) allAccessToken ??= row.access_token;
        else ownsMini = true;
        items.push({
          kind: "tote",
          title: totePlanName(design),
          subtitle: totePlanSummary(design),
          badge: row.included_from ? "Included" : row.plan_id === TOTE_PLAN_ID ? "All-Access" : "Mini",
          purchasedAt: row.purchased_at,
          href: `/plans/build?token=${row.access_token}`,
        });
      } else if (row.plan_id === LADDER_JIG_PLAN_ID) {
        ownsJig = true;
        items.push({
          kind: "jig",
          title: LADDER_JIG_NAME,
          subtitle: LADDER_JIG_TAGLINE,
          badge: "Plans",
          purchasedAt: row.purchased_at,
          href: `${LADDER_JIG_PATH}?token=${row.access_token}`,
        });
      } else {
        const plan = getPlanById(row.plan_id);
        if (!plan) continue;
        items.push({
          kind: "chair",
          title: plan.name,
          subtitle: plan.tagline,
          badge: row.plan_id === CHAIR_PLAN_ID ? "3D guide + plans" : "Build Plans",
          purchasedAt: row.purchased_at,
          // The chair opens its 3D guide (which sends a new device through the code check)
          href: row.plan_id === CHAIR_PLAN_ID ? `${CHAIR_BUILD_PATH}?token=${row.access_token}` : `/plans/access?token=${row.access_token}`,
        });
      }
    }

    items.push(...otherPurchaseItems(others));
    items.sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));

    return {
      ok: true,
      emailHint: maskEmail(buyer.email),
      items,
      ...(others.designs.length ? { designAnotherHref: STRUCTURES_PATH } : {}),
      ...(firstToteToken && !ownsJig
        ? { jigOffer: { href: `${LADDER_JIG_PATH}?owner=${firstToteToken}`, price: LADDER_JIG_OWNER_PRICE } }
        : {}),
      ...(allAccessToken && !ownsMini ? { miniOffer: miniOwnerOffer(allAccessToken) } : {}),
      ...(firstToteToken ? { buildAnotherHref: `${TOTE_RACKS_PATH}?member=${firstToteToken}` } : {}),
    };
  } catch (err) {
    console.error("[PlanLibrary]", err);
    return { ok: false, error: "We couldn't load your plans. Please try again." };
  }
}
