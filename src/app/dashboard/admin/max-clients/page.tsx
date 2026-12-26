export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import { listMaxClients } from "@/app/actions/admin-max-clients";
import MaxClientsClient from "./MaxClientsClient";

export default async function MaxClientsAdminPage() {
  await requireAdminPage("/dashboard/admin/max-clients");
  return (
    <AdminPage title="Leads Only clients">
      <Intro>Rental businesses that keep their own website while we find them customers. Grokbot starts on their area on its next run, and the people it hands off go to their email and their private page.</Intro>
      <MaxClientsClient initial={await listMaxClients()} />
    </AdminPage>
  );
}
