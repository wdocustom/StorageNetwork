import type { Metadata } from "next";
import Link from "next/link";
import { getOwnerClaim } from "@/app/actions/tote-owner-claim";
import ClaimClient from "./ClaimClient";

// /rentals/claim/<token>: the one-time link that hands a business we set up
// to its owner (src/app/actions/tote-owner-claim.ts).

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your tote rental business | Storage Network", robots: { index: false, follow: false } };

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
