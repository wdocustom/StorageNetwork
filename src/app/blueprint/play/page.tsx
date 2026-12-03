// The Business Blueprint for people who bought it on its own. Owners of a
// tote rental business use it from their dashboard instead, where steps
// check themselves off.

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { getAuthenticatedUser } from "@/lib/auth";
import { getMyToteBusiness } from "@/app/actions/tote-business";
import BlueprintPanel from "@/app/rentals/(authed)/dashboard/BlueprintPanel";

export const metadata: Metadata = { title: "My Business Blueprint | Storage Network", robots: { index: false } };

export default async function BlueprintPlayPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/blueprint/play");
  if (await getMyToteBusiness()) {
    const { session_id } = await searchParams;
    redirect(`/rentals/dashboard?tab=blueprint${session_id ? `&session_id=${encodeURIComponent(session_id)}` : ""}`);
  }
  return (
    <div className={`${legible.className} min-h-screen bg-slate-950 text-white`}>
      <header className="border-b border-slate-800">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/blueprint" aria-label="Storage Network">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto" />
          </Link>
          <Link href="/rentals" className="rounded-xl bg-[#FFC42E] px-4 py-2.5 text-sm font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
            Start my tote business
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <BlueprintPanel lid="#FFC42E" />
      </main>
    </div>
  );
}
