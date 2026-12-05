import type { Metadata } from "next";
import { getAuthenticatedUser } from "@/lib/auth";
import { getMyToteBusiness } from "@/app/actions/tote-business";
import { redirect } from "next/navigation";
import RentalsJoinClient from "./RentalsJoinClient";
import { introSpotsLeft } from "@/lib/server/intro-spots";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Start your tote rental storefront | Storage Network",
  description: "Your own booking site for moving tote rentals, under your business name. Packages, dates and bookings in one dashboard.",
};

export default async function RentalsJoinPage() {
  const user = await getAuthenticatedUser().catch(() => null);
  if (user && (await getMyToteBusiness())) redirect("/rentals/dashboard");
  const introOpen = (await introSpotsLeft().catch(() => 0)) > 0;
  return <RentalsJoinClient signedIn={!!user} introOpen={introOpen} />;
}
