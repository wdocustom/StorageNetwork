import type { Metadata } from "next";
import RentalsJoinClient from "./RentalsJoinClient";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import { BLUEPRINT_OFFER, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";

// Cached for everyone and re-rendered at most every 5 minutes (the intro
// offer and the Blueprint offer can end), so it opens fast in Facebook's and
// Instagram's in-app browsers. Who's signed in is asked by the page after
// load (getJoinState).
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Start your tote rental storefront | Storage Network",
  description: "Your own booking site for moving tote rentals, under your business name. Packages, dates and bookings in one dashboard.",
  alternates: { canonical: "/rentals/join" },
  // Shared links show this (the card image is /rentals' opengraph-image)
  openGraph: {
    title: "Start your tote rental business | Storage Network",
    description: "We do the busywork, you deliver totes. Set up your booking site in minutes: packages, dates, payments and bookings in one dashboard.",
    url: "/rentals/join",
    type: "website",
    siteName: "Storage Network",
  },
  twitter: {
    card: "summary_large_image",
    title: "Start your tote rental business | Storage Network",
    description: "We do the busywork, you deliver totes. Set up your booking site in minutes: packages, dates, payments and bookings in one dashboard.",
  },
};

export default async function RentalsJoinPage() {
  const introOpen = (await introSpotsLeftCached()) > 0;
  return <RentalsJoinClient introOpen={introOpen} blueprintOffer={blueprintFreeForBusinesses() ? BLUEPRINT_OFFER : null} />;
}
