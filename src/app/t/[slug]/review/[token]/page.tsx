// A customer's review of their tote rental: <slug>.storage-network.app/review/<token>,
// linked from the review request email (a tapped star arrives as ?rating=).

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCustomerBooking } from "@/app/actions/tote-reviews";
import { canReview } from "@/lib/tote-reviews";
import CustomerShell from "../../CustomerShell";
import ReviewForm from "../../ReviewForm";

type Props = { params: Promise<{ slug: string; token: string }>; searchParams: Promise<{ rating?: string }> };

export const metadata: Metadata = { title: "Leave a review", robots: { index: false, follow: false } };

export default async function ReviewPage({ params, searchParams }: Props) {
  const { slug, token } = await params;
  const c = await getCustomerBooking(slug, token);
  if (!c) notFound();
  const tapped = Math.round(Number((await searchParams).rating));
  const first = c.booking.customer_name.split(" ")[0];
  return (
    <CustomerShell business={c.business}>
      <h1 className="text-[34px] font-extrabold leading-tight tracking-tight sm:text-[42px]">How did your move go, {first}?</h1>
      <p className="mb-6 mt-2 text-lg text-[#3F5068]">
        {c.booking.tote_count} totes from {c.business.name}. A few words help other people moving nearby.
      </p>
      {canReview(c) ? (
        <ReviewForm
          slug={c.business.slug}
          token={token}
          businessName={c.business.name}
          googleUrl={c.business.google_url}
          customerName={c.booking.customer_name}
          existing={c.review}
          startRating={tapped >= 1 && tapped <= 5 ? tapped : undefined}
        />
      ) : (
        <p className="rounded-[var(--r)] bg-white p-6 text-[#3F5068] ring-1 ring-[var(--line)]">
          {c.booking.status === "cancelled" ? "This rental was cancelled." : "You can leave a review once your totes are packed or picked up."}
        </p>
      )}
    </CustomerShell>
  );
}
