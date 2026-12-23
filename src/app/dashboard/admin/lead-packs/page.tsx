export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { adminListLeadPacks, isLeadPacksAdmin } from "@/app/actions/admin-lead-packs";
import LeadPacksClient from "./LeadPacksClient";

export default async function LeadPacksAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isLeadPacksAdmin())) redirect("/dashboard");
  const packs = await adminListLeadPacks();

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-4xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <h1 className="text-3xl font-black sm:text-4xl">Free lead packs</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          A one-time sample of local partners for a tote rental business we&apos;d like to bring on: agents, organizers and stagers, movers and remodelers, apartments and
          student housing. We read their website, search their area, and check every lead&apos;s website before it goes in. You get a private page to send them (45 days).
          Nothing is sent to anyone. Once they sign up, add their address here and Grokbot carries on for them.
        </p>
        <LeadPacksClient initial={packs} />
      </div>
    </div>
  );
}
