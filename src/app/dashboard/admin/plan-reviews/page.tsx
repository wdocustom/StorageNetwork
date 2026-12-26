export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import PlanReviewsAdmin from "./PlanReviewsAdmin";
import NotOpenedBuyers from "./NotOpenedBuyers";

export default async function PlanReviewsAdminPage() {
  await requireAdminPage("/dashboard/admin/plan-reviews");
  return (
    <AdminPage title="Plan reviews">
      <Intro>Reviews of 4 or 5 stars go live on their own. Lower ones wait here so you can help the buyer first.</Intro>
      <PlanReviewsAdmin />
      <h2 className="px-1 pt-6 text-lg font-extrabold">Haven&apos;t opened their plans</h2>
      <NotOpenedBuyers />
    </AdminPage>
  );
}
