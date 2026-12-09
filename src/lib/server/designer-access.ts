import "server-only";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Who may use the full shed and coop designer
//
// A signed-in installer whose account has designer_access (turned on from
// the admin dashboard), or an admin. Everyone else sees the "coming soon"
// page until the public version exists.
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

export async function designerAccount(): Promise<DesignerAccount | null> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return null;
  const db = getServiceClient();
  const { data: p } = await db.from("profiles").select("is_admin, business_name, first_name").eq("id", user.id).maybeSingle();
  if (!p) return null;
  const name = (p.business_name as string | null)?.trim() || (p.first_name as string | null)?.trim() || "Your installer";
  if (p.is_admin === true) return { id: user.id, admin: true, name };
  // Asked on its own, so an account still works if the column isn't there yet
  const { data: flag } = await db.from("profiles").select("designer_access").eq("id", user.id).maybeSingle();
  return flag?.designer_access === true ? { id: user.id, admin: false, name } : null;
}

export const designerOpenToAll = () => process.env.STRUCTURE_DESIGNER_OPEN === "1";
