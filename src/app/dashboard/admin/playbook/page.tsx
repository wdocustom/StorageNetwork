export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { adminPlaybookChanges, isPlaybookAdmin } from "@/app/actions/admin-playbook";
import PlaybookClient from "./PlaybookClient";

export default async function PlaybookAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isPlaybookAdmin())) redirect("/dashboard");
  const changes = await adminPlaybookChanges();

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-4xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <h1 className="text-3xl font-black sm:text-4xl">Outreach playbook</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          Changes Grokbot made to who it looks for and what it says. They go live on its next run. Anything offering payment for referrals, a link in a comment, or
          mentioning AI is blocked and never used. Undo puts back what was there before.
        </p>
        <PlaybookClient initial={changes} />
      </div>
    </div>
  );
}
