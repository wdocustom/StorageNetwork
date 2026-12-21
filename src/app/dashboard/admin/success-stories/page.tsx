export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { adminStoryBusinesses, isSuccessStoriesAdmin } from "@/app/actions/admin-success-stories";
import StoriesClient from "./StoriesClient";

export default async function SuccessStoriesAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isSuccessStoriesAdmin())) redirect("/dashboard");
  const businesses = await adminStoryBusinesses();

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-5xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <h1 className="text-3xl font-black sm:text-4xl">Success stories</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          Write a story for a tote rental business and add screenshots. The numbers (bookings, revenue, visitors, outreach) fill in
          from their account. Stories stay drafts until you publish them at{" "}
          <Link href="/success-stories" className="text-yellow-400 hover:underline">
            /success-stories
          </Link>
          . Never name customers or realtors without their OK.
        </p>
        <StoriesClient initial={businesses} />
      </div>
    </div>
  );
}
