export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { isMovingGuidesAdmin, movingGuidesOverview } from "@/app/actions/admin-moving-guides";
import GuidesClient from "./GuidesClient";

export default async function MovingGuidesAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isMovingGuidesAdmin())) redirect("/dashboard");
  const overview = await movingGuidesOverview();

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-5xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.25em] text-yellow-400">Admin · Marketing</p>
        <h1 className="text-3xl font-black sm:text-4xl">Moving guides</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          Articles written automatically for every market a live tote rental business delivers to, checked against live data before they
          publish. Readers&apos; leads go to the local business&apos;s Contacts; leads from uncovered ZIPs wait here until someone covers them.
        </p>
        <GuidesClient initial={overview} />
      </div>
    </div>
  );
}
