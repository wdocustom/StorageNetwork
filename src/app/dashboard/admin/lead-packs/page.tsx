export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { adminListLeadPacks, adminListProspects, isLeadPacksAdmin } from "@/app/actions/admin-lead-packs";
import LeadPacksClient from "./LeadPacksClient";
import ProspectsClient from "./ProspectsClient";

export default async function LeadPacksAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isLeadPacksAdmin())) redirect("/dashboard");
  const [packs, prospects] = await Promise.all([adminListLeadPacks(), adminListProspects()]);

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-4xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <h1 className="text-3xl font-black sm:text-4xl">Platform outreach</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          Bringing tote rental businesses onto Storage Network. Grokbot reports each business before it messages them; we build their free lead pack within the hour,
          then Grokbot offers it, sends the link when they say yes, and checks in once if they opened it. Businesses already on Storage Network, and areas one of
          them already serves, are skipped.
        </p>
        <ProspectsClient initial={prospects} />
        <h2 className="mt-14 text-2xl font-black">Free lead packs</h2>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          A one-time sample of local partners for a tote rental business we&apos;d like to bring on: agents, organizers and stagers, movers and remodelers, apartments and
          student housing. We read their website, search their area, and check every lead&apos;s website before it goes in. You get a private page to send them (45 days).
          Nothing is sent to anyone. When they sign up from the pack it links to their business on its own; if they sign up another way, add their address here. Grokbot carries on for them.
        </p>
        <LeadPacksClient initial={packs} />
      </div>
    </div>
  );
}
