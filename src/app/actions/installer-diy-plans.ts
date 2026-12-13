"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Installer Guides → DIY tote rack plans
//
// The public plans store (/plans) sells lifetime "design any size" plans by
// email: All-Access (27-gal tote racks) and Mini Tote Rack Plans. Installers
// see them in Guides: what they own (matched by their confirmed account
// email) opens the designer in "included" mode and their plan library; what
// they don't own links to the store, with checkout locked to the account
// email (utm_source=installer_guides) so it shows up here after paying.
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { confirmedAccountEmail } from "@/lib/server/confirmed-email";
import { checkPlanDevice } from "@/lib/server/plan-device";
import { checkDIYPlanAccess } from "@/app/actions/diy-plan-checkout";
import { TOTE_PLAN_ALL_ACCESS, TOTE_PLAN_ID, TOTE_PLAN_MINI, TOTE_RACKS_PATH } from "@/lib/tote-plans";

const SOURCE = "utm_source=installer_guides";

export interface InstallerDiyProduct {
  id: "full" | "mini";
  name: string;
  tagline: string;
  /** Plans made so far (owned) */
  plans: number;
  owned: boolean;
  /** Owned: the designer, every plan included. Not owned: the store. */
  designHref: string;
  /** Not owned: price in cents */
  price: number;
}

export type InstallerDiyResult =
  | {
      ok: true;
      email: string;
      libraryHref: string | null;
      /** Paid Pro and admins: every plan is free in the designer already */
      includedWith: "pro" | "admin" | null;
      products: InstallerDiyProduct[];
    }
  | { ok: false; error: string };

export async function getInstallerDiyPlans(): Promise<InstallerDiyResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to see your plans." };
  try {
    const email = await confirmedAccountEmail(user.id);
    if (!email) return { ok: false, error: "Confirm your account email to see plans bought with it." };

    const { data } = await getServiceClient()
      .from("public_plan_purchases")
      .select("access_token, plan_id, purchased_at")
      .eq("email", email)
      .in("plan_id", [TOTE_PLAN_ID, TOTE_PLAN_MINI.id])
      .order("purchased_at", { ascending: true });
    const rows = (data ?? []) as { access_token: string; plan_id: string }[];
    const full = rows.filter((r) => r.plan_id === TOTE_PLAN_ID);
    const mini = rows.filter((r) => r.plan_id === TOTE_PLAN_MINI.id);
    const anyToken = rows[0]?.access_token ?? null;

    // Signed in with the confirmed email that bought them: this browser is
    // theirs, so the plan pages open without the emailed device code.
    if (anyToken) await checkPlanDevice(email, { trusted: true });

    const products: InstallerDiyProduct[] = [
      {
        id: "full",
        name: "27-gal tote racks",
        tagline: "Unlimited sizes",
        plans: full.length,
        owned: full.length > 0,
        designHref: full[0] ? `${TOTE_RACKS_PATH}?member=${full[0].access_token}&${SOURCE}` : `${TOTE_RACKS_PATH}?${SOURCE}`,
        price: TOTE_PLAN_ALL_ACCESS.price,
      },
      {
        id: "mini",
        name: "Mini tote racks",
        tagline: "6.5 qt totes, any size",
        plans: mini.length,
        owned: mini.length > 0,
        // A big-rack plan link gets the owner price on the mini plans
        designHref: anyToken ? `/plans/mini?member=${anyToken}&${SOURCE}` : `/plans/mini?${SOURCE}`,
        price: full.length > 0 ? TOTE_PLAN_MINI.ownerPrice : TOTE_PLAN_MINI.price,
      },
    ];
    const free = await checkDIYPlanAccess();
    const includedWith = free.hasFreeAccess ? (free.reason ?? "pro") : null;
    return { ok: true, email, includedWith, libraryHref: anyToken ? `/plans/library?token=${anyToken}` : null, products };
  } catch (err) {
    console.error("[InstallerDiyPlans]", err);
    return { ok: false, error: "We couldn't load your plans. Please refresh." };
  }
}
