export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import { adminPlaybookChanges } from "@/app/actions/admin-playbook";
import PlaybookClient from "./PlaybookClient";

export default async function PlaybookAdminPage() {
  await requireAdminPage("/dashboard/admin/playbook");
  return (
    <AdminPage title="What Grokbot changed">
      <Intro>Changes it made to who it looks for and what it says. Each one starts on its next run, and undo puts back what was there before.</Intro>
      <PlaybookClient initial={await adminPlaybookChanges()} />
    </AdminPage>
  );
}
