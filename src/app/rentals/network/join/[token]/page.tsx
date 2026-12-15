// A location's invite to join a tote rental network: who's inviting, on
// what terms, and the way in (new booking site, or join with an existing one).

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getNetworkInvite } from "@/app/actions/tote-network";
import InviteJoin from "./InviteJoin";

export const metadata: Metadata = { title: "Join the network | Storage Network", robots: { index: false } };

export default async function NetworkInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await getNetworkInvite(token);
  if (!invite) notFound();
  return <InviteJoin token={token} invite={invite} />;
}
