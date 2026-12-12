// ═══════════════════════════════════════════════════════════════════════════
// Admin → Plan help. "Text a builder" conversations from DIY plan buyers.
// The owner gets a text when a question is handed to him; the link opens
// that conversation here (?thread=…). Replies email the buyer.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import PlanHelpAdmin from "./PlanHelpAdmin";

export default async function PlanHelpAdminPage({ searchParams }: { searchParams: Promise<{ thread?: string }> }) {
  const { thread } = await searchParams;
  const user = await getAuthenticatedUser();
  if (!user) {
    const back = `/dashboard/admin/plan-help${thread ? `?thread=${encodeURIComponent(thread)}` : ""}`;
    redirect(`/login?redirect=${encodeURIComponent(back)}`);
  }
  const { data: me } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Link
          href="/dashboard/platform-analytics"
          className="mb-6 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Platform analytics
        </Link>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.25em] text-yellow-400">Admin · Plans</p>
        <h1 className="text-3xl font-black">Plan help</h1>
        <p className="mt-2 text-sm text-stone-400">
          &ldquo;Text a builder&rdquo; questions from plan buyers. The AI answers first; anything it hands off waits here, and
          you get a text. Your reply shows in their build plan and is emailed to them.
        </p>
        <div className="mt-8">
          <PlanHelpAdmin initialThread={thread ?? null} />
        </div>
      </div>
    </div>
  );
}
