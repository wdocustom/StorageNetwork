export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import { movingGuidesOverview } from "@/app/actions/admin-moving-guides";
import GuidesClient from "./GuidesClient";

export default async function MovingGuidesAdminPage() {
  await requireAdminPage("/dashboard/admin/moving-guides");
  return (
    <AdminPage title="Moving guides" wide>
      <Intro>Written automatically for every market a live rental business delivers to. Leads go to that business. Leads from ZIP codes nobody covers wait here.</Intro>
      <GuidesClient initial={await movingGuidesOverview()} />
    </AdminPage>
  );
}
