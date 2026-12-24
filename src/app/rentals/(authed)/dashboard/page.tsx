export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMyBuilderServiceArea, getMyCityPages, getMyToteBusiness, getStorefrontLinks, listMyBookings, listMyPackages } from "@/app/actions/tote-business";
import { readPrefilled } from "@/lib/pack-prefilled";
import type { SalesGlance } from "@/lib/tote-sales";
import RentalsDashboard from "./RentalsDashboard";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { isInstaller } from "@/lib/account-home";
import { signStorefrontPreview } from "@/lib/server/storefront-preview";
import { getMyNetworkMembership } from "@/app/actions/tote-network";

export const metadata: Metadata = { title: "Rental dashboard | Storage Network", robots: { index: false } };

export default async function RentalsDashboardPage() {
  const business = await getMyToteBusiness();
  if (!business) redirect("/rentals/join");
  const user = await getAuthenticatedUser();
  const [packages, bookings, links, builderArea, cityPages, profile, network, pack, contacts, ready] = await Promise.all([
    listMyPackages(),
    listMyBookings(),
    getStorefrontLinks(business.slug),
    getMyBuilderServiceArea(),
    getMyCityPages().catch(() => []),
    user ? getServiceClient().from("profiles").select("slug, service_zip").eq("id", user.id).maybeSingle().then((r) => r.data) : null,
    business.network_id ? getMyNetworkMembership().catch(() => null) : null,
    getServiceClient().from("tote_lead_packs").select("imported_contacts").eq("business_id", business.id).gt("imported_contacts", 0).limit(1).maybeSingle().then((r) => r.data),
    // For the Sales tile: who's due (their own "today" decides), and who's ready to book
    getServiceClient().from("tote_business_contacts").select("next_follow_up, stage").eq("business_id", business.id).limit(1000).then((r) => (r.data ?? []) as SalesGlance["contacts"]),
    getServiceClient().from("max_handoffs").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("status", "new").gte("created_at", new Date(Date.now() - 120 * 86_400_000).toISOString()).then((r) => r.count ?? 0),
  ]);
  const prefilled = await getServiceClient().from("tote_businesses").select("prefilled").eq("id", business.id).maybeSingle().then((r) => readPrefilled(r.data?.prefilled));
  return <RentalsDashboard initialSales={{ contacts, ready }} prefilled={prefilled} initialBusiness={business} initialPackages={packages} initialBookings={bookings} links={links} previewKey={signStorefrontPreview(business.id)} builderArea={builderArea} initialCityPages={cityPages} installer={!!profile && isInstaller(profile)} network={network} leadPack={pack ? { partners: pack.imported_contacts as number } : null} />;
}
