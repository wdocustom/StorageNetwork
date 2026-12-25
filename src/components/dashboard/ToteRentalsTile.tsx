import Link from "next/link";
import { ChevronRight, Package } from "lucide-react";
import { INSTALLER_TOTE_PRICE_CENTS, formatCents } from "@/lib/tote-business";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Installer home → "Tote rentals" tile, for installers who also run a tote
// rental business. One tap to the rental dashboard, with what's waiting.
// Installers without one see the offer, once their own setup is done (or two
// weeks in, whichever is first): racks come first for someone brand new.
// ═══════════════════════════════════════════════════════════════════════════

export default async function ToteRentalsTile({ userId, offer }: { userId: string; offer: boolean }) {
  const db = getServiceClient();
  const { data: biz } = await db.from("tote_businesses").select("id, name, status").eq("owner_id", userId).maybeSingle();
  if (!biz) {
    if (!offer) {
      const { data: p } = await db.from("profiles").select("created_at").eq("id", userId).maybeSingle();
      if (!p || Date.now() - Date.parse(p.created_at as string) < 14 * 86_400_000) return null;
    }
    return (
      <Link
        href="/dashboard/tote-rentals"
        data-tour="tote-rentals-tile"
        className="flex items-center gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/[0.06] px-4 py-3 transition hover:border-yellow-400/60"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
          <Package className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold text-white">Rent moving totes too</span>
          <span className="block text-xs text-stone-300">Free to set up. {formatCents(INSTALLER_TOTE_PRICE_CENTS)}/month once you go live.</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-stone-500" />
      </Link>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const [{ count: requests }, { data: next }] = await Promise.all([
    // An unfinished card checkout isn't a booking (same as the rentals dashboard)
    db.from("tote_business_bookings").select("id", { count: "exact", head: true }).eq("business_id", biz.id).eq("status", "requested").neq("payment_status", "pending"),
    db
      .from("tote_business_bookings")
      .select("delivery_date")
      .eq("business_id", biz.id)
      .eq("status", "confirmed")
      .gte("delivery_date", today)
      .order("delivery_date")
      .limit(1)
      .maybeSingle(),
  ]);

  const live = biz.status === "live";
  const line = (requests ?? 0) > 0
    ? `${requests} new ${requests === 1 ? "request" : "requests"}`
    : next
      ? `Next drop-off ${new Date(`${next.delivery_date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}`
      : live
        ? "No upcoming moves"
        : "Finish setup and go live";

  return (
    <Link
      href="/rentals/dashboard"
      data-tour="tote-rentals-tile"
      className="flex items-center gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/[0.06] px-4 py-3 transition hover:border-yellow-400/60"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
        <Package className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-extrabold text-white">Tote rentals</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${live ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>
            {live ? "Live" : "Draft"}
          </span>
        </span>
        <span className={`block truncate text-xs ${(requests ?? 0) > 0 ? "font-bold text-yellow-400" : "text-stone-400"}`}>{line}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-stone-500" />
    </Link>
  );
}
