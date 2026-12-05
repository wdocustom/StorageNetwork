import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Installer Guides purchases (ladder jig plans, chair plans / template /
// bundle): what each paid checkout unlocks on the buyer's profile.
//
// The Guides pages record these when Stripe redirects back (verify*Purchase).
// The Stripe webhook records them too, so a buyer who closes the tab or loses
// the redirect still gets what they paid for. Both set the same flags, so
// whichever runs second is a no-op.
// ═══════════════════════════════════════════════════════════════════════════

const UNLOCKS: Record<string, Record<string, true>> = {
  jig_plan: { jig_plan_purchased: true },
  chair_plan: { chair_plan_purchased: true },
  chair_bundle: { chair_plan_purchased: true, chair_template_purchased: true },
  chair_template: { chair_template_purchased: true },
};

/** Profile flags a paid installer Guides checkout unlocks, or null if it isn't one. */
export function installerPurchaseUnlocks(type: string | undefined): Record<string, true> | null {
  return (type && UNLOCKS[type]) || null;
}

/** Record a paid installer Guides checkout on the buyer's profile. Returns whether it applied. */
export async function recordInstallerDigitalPurchase(session: {
  id: string;
  payment_status: string | null;
  metadata: Record<string, string> | null;
}): Promise<boolean> {
  const unlocks = installerPurchaseUnlocks(session.metadata?.type);
  const userId = session.metadata?.user_id;
  if (!unlocks || !userId || session.payment_status !== "paid") return false;
  const { error } = await getServiceClient().from("profiles").update(unlocks).eq("id", userId);
  if (error) {
    console.error("[InstallerPurchase] couldn't record", session.metadata?.type, "for", userId, session.id, error.message);
    return false;
  }
  return true;
}
