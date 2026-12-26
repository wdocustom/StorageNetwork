export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import CampaignClient from "./CampaignClient";

export default async function RepeatOrderCampaignAdminPage() {
  await requireAdminPage("/dashboard/admin/repeat-order-campaign");
  return (
    <AdminPage title="Repeat order email">
      <Intro>One email to past customers, pointing them back to their installer. Do a dry run, send yourself a test, then send in small batches.</Intro>
      <CampaignClient />
    </AdminPage>
  );
}
