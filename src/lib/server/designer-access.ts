import "server-only";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { designerSubscriptionOpen } from "@/lib/structures/designer-offer";

// ═══════════════════════════════════════════════════════════════════════════
// Who may use the full shed and coop designer (projects, customer links)
//
//   • an installer subscribed to the designer add-on ($79/month), or
//   • one an admin switched on (designer_access: access without paying), or
//   • an admin.
//
// Everyone else gets the public designer.
//
// STRUCTURE_DESIGNER_OPEN=1 (server env only) opens the designer, without
// projects, to anyone: for local work and previews, never set in production.
// ═══════════════════════════════════════════════════════════════════════════

export interface DesignerAccount {
  id: string;
  admin: boolean;
  /** Business name, else first name: what the customer sees */
  name: string;
}

export interface DesignerStanding {
  access: boolean;
  via: "admin" | "comp" | "subscription" | null;
  /** The add-on's Stripe status, as last synced */
  status: string;
  /** Never subscribed before: the intro discount applies */
  introEligible: boolean;
  /** For "Manage billing" */
  customerId: string | null;
}

type Row = {
  is_admin: boolean | null;
  business_name: string | null;
  first_name: string | null;
  designer_access?: boolean | null;
  designer_subscription_status?: string | null;
  designer_subscribed_at?: string | null;
  designer_stripe_customer_id?: string | null;
};

export function standingOf(p: Row): DesignerStanding {
  const status = p.designer_subscription_status ?? "none";
  const via = p.is_admin === true ? "admin" : p.designer_access === true ? "comp" : designerSubscriptionOpen(status) ? "subscription" : null;
  return { access: via !== null, via, status, introEligible: !p.designer_subscribed_at, customerId: p.designer_stripe_customer_id ?? null };
}

async function profileOf(userId: string): Promise<Row | null> {
  const db = getServiceClient();
  const { data } = await db
    .from("profiles")
    .select("is_admin, business_name, first_name, designer_access, designer_subscription_status, designer_subscribed_at, designer_stripe_customer_id")
    .eq("id", userId)
    .maybeSingle();
  if (data) return data as Row;
  // Before the add-on columns exist, admins still get in
  const { data: base } = await db.from("profiles").select("is_admin, business_name, first_name").eq("id", userId).maybeSingle();
  return (base as Row | null) ?? null;
}

/** The signed-in installer's standing with the add-on, or null when signed out */
export async function designerStanding(): Promise<(DesignerStanding & { userId: string; name: string }) | null> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return null;
  const p = await profileOf(user.id);
  if (!p) return null;
  return { ...standingOf(p), userId: user.id, name: p.business_name?.trim() || p.first_name?.trim() || "Your business" };
}

export async function designerAccount(): Promise<DesignerAccount | null> {
  const s = await designerStanding();
  return s?.access ? { id: s.userId, admin: s.via === "admin", name: s.name } : null;
}

export const designerOpenToAll = () => process.env.STRUCTURE_DESIGNER_OPEN === "1";
