export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMyBuilderServiceArea, getMyCityPages, getMyToteBusiness, getStorefrontLinks, listMyBookings, listMyPackages } from "@/app/actions/tote-business";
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
  const [packages, bookings, links, builderArea, cityPages, profile, network] = await Promise.all([
    listMyPackages(),
    listMyBookings(),
    getStorefrontLinks(business.slug),
    getMyBuilderServiceArea(),
    getMyCityPages().catch(() => []),
    user ? getServiceClient().from("profiles").select("slug, service_zip").eq("id", user.id).maybeSingle().then((r) => r.data) : null,
    business.network_id ? getMyNetworkMembership().catch(() => null) : null,
  ]);
  return <RentalsDashboard initialBusiness={business} initialPackages={packages} initialBookings={bookings} links={links} previewKey={signStorefrontPreview(business.id)} builderArea={builderArea} initialCityPages={cityPages} installer={!!profile && isInstaller(profile)} network={network} />;
}
