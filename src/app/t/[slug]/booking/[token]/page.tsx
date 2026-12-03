// A customer's own tote rental: <slug>.storage-network.app/booking/<token>,
// linked from every email about it. No account: the token is the key.

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCustomerBooking } from "@/app/actions/tote-reviews";
import CustomerShell from "../../CustomerShell";
import CustomerBookingView from "./CustomerBookingView";

type Props = { params: Promise<{ slug: string; token: string }> };

export const metadata: Metadata = { title: "Your tote rental", robots: { index: false, follow: false } };

export default async function CustomerBookingPage({ params }: Props) {
  const { slug, token } = await params;
  const c = await getCustomerBooking(slug, token);
  if (!c) notFound();
  return (
    <CustomerShell business={c.business}>
      <CustomerBookingView data={c} token={token} />
    </CustomerShell>
  );
}
