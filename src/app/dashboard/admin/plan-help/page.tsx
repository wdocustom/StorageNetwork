export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import PlanHelpAdmin from "./PlanHelpAdmin";

// "Text a builder" conversations from plan buyers. The text the owner gets
// opens one here (?thread=…). Replies email the buyer.
export default async function PlanHelpAdminPage({ searchParams }: { searchParams: Promise<{ thread?: string }> }) {
  const { thread } = await searchParams;
  await requireAdminPage(`/dashboard/admin/plan-help${thread ? `?thread=${encodeURIComponent(thread)}` : ""}`);
  return (
    <AdminPage title="Plan buyer questions">
      <Intro>Most get an answer on their own. The ones handed to you wait here, and you get a text. Your reply goes to their build plan and their email.</Intro>
      <PlanHelpAdmin initialThread={thread ?? null} />
    </AdminPage>
  );
}
