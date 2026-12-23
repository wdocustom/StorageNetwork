import type { Metadata } from "next";
import Link from "next/link";
import { getOwnerClaim } from "@/app/actions/tote-owner-claim";
import ClaimClient from "./ClaimClient";

// /rentals/claim/<token>: the one-time link that hands a business we set up
// to its owner (src/app/actions/tote-owner-claim.ts).

export const dynamic = "force-dynamic";
// Shared in a DM or text, the link shows this card (not the site's default
// "custom tote storage" one): the business's name and what the link does.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const claim = await getOwnerClaim(token).catch(() => null);
  const title = claim ? `${claim.name} is ready for you` : "Your tote rental business";
  const description = claim
    ? `Your booking site and dashboard are set up on Storage Network. Make your account to take over ${claim.name}.`
    : "Your tote rental booking site and dashboard on Storage Network.";
  return {
    title: `${title} | Storage Network`,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", siteName: "Storage Network" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const claim = await getOwnerClaim(token).catch(() => null);
  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <div className="mx-auto max-w-md">
        {claim ? (
          <ClaimClient token={token} claim={claim} />
        ) : (
          <>
            <h1 className="text-3xl font-black leading-tight">This link has expired or was already used.</h1>
            <p className="mt-3 text-slate-300">
              Already set up? <Link href="/login?redirect=/rentals/dashboard" className="font-semibold text-yellow-400 underline">Sign in</Link>. Otherwise ask us for a new link.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
