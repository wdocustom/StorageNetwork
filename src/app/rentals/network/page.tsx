// A tote rental network: a parent company and its locations.
//   no network yet → the pitch and the start form (signed in or not)
//   has one       → the network dashboard

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { getAuthenticatedUser } from "@/lib/auth";
import { getNetworkDashboard } from "@/app/actions/tote-network";
import NetworkStart from "./NetworkStart";
import NetworkDashboard from "./NetworkDashboard";

export const metadata: Metadata = {
  title: "Run your tote rental network | Storage Network",
  description: "Every location gets its own booking site under your brand, and your cut of each booking is paid to you automatically.",
  alternates: { canonical: "/rentals/network" },
};

export default async function NetworkPage() {
  const dash = await getNetworkDashboard();
  if (dash) return <NetworkDashboard initial={dash} />;
  const user = await getAuthenticatedUser().catch(() => null);
  return <NetworkStart signedIn={!!user} />;
}
