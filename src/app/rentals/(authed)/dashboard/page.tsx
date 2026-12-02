export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMyBuilderServiceArea, getMyCityPages, getMyToteBusiness, getStorefrontLinks, listMyBookings, listMyPackages } from "@/app/actions/tote-business";
import RentalsDashboard from "./RentalsDashboard";

export const metadata: Metadata = { title: "Rental dashboard | Storage Network", robots: { index: false } };

export default async function RentalsDashboardPage() {
  const business = await getMyToteBusiness();
  if (!business) redirect("/rentals/join");
  const [packages, bookings, links, builderArea, cityPages] = await Promise.all([
    listMyPackages(),
    listMyBookings(),
    getStorefrontLinks(business.slug),
    getMyBuilderServiceArea(),
    getMyCityPages().catch(() => []),
  ]);
  return <RentalsDashboard initialBusiness={business} initialPackages={packages} initialBookings={bookings} links={links} builderArea={builderArea} initialCityPages={cityPages} />;
}
