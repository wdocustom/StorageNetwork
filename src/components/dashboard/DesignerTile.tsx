import Link from "next/link";
import { ChevronRight, Lock, Warehouse } from "lucide-react";
import { getServiceClient } from "@/lib/supabase-server";
import { standingOf } from "@/lib/server/designer-access";
import { DESIGNER_ADDON } from "@/lib/structures/designer-offer";

// ═══════════════════════════════════════════════════════════════════════════
// Installer home → "Shed and coop designer" tile.
// On: one tap into the designer, with their projects. Off: locked, one tap
// to the offer (/dashboard/designer).
// ═══════════════════════════════════════════════════════════════════════════

export default async function DesignerTile({ userId }: { userId: string }) {
  const db = getServiceClient();
  const { data: p } = await db
    .from("profiles")
    .select("is_admin, business_name, first_name, designer_access, designer_subscription_status, designer_subscribed_at, designer_stripe_customer_id")
    .eq("id", userId)
    .maybeSingle();
  if (!p) return null;
  const standing = standingOf(p);

  let line: string;
  if (standing.access) {
    const { data: projects } = await db.from("structure_projects").select("lead_id, shared_at").eq("installer_id", userId).is("archived_at", null).limit(500);
    const n = projects?.length ?? 0;
    const booking = projects?.filter((x) => x.lead_id).length ?? 0;
    line = n === 0 ? "Design one and send your customer a link" : `${n} ${n === 1 ? "project" : "projects"}${booking ? `, ${booking} booking` : ""}`;
  } else {
    line = standing.introEligible ? `New add-on: ${DESIGNER_ADDON.intro.percentOff}% off your first ${DESIGNER_ADDON.intro.months} months` : "Add-on: design in 3D, send a link, get booked";
  }

  return (
    <Link
      href={standing.access ? "/plans/structures" : "/dashboard/designer"}
      className="flex items-center gap-3 rounded-2xl border border-sky-400/30 bg-sky-400/[0.06] px-4 py-3 transition hover:border-sky-400/60"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-400 text-slate-950">
        <Warehouse className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-extrabold text-white">Sheds and coops in 3D</span>
          {!standing.access && (
            <span className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              <Lock className="h-3 w-3" /> Add-on
            </span>
          )}
        </span>
        <span className={`block truncate text-xs ${standing.access ? "text-stone-400" : "font-bold text-sky-300"}`}>{line}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-stone-500" />
    </Link>
  );
}
