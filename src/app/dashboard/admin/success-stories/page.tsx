export const dynamic = "force-dynamic";

import Link from "next/link";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import { adminStoryBusinesses } from "@/app/actions/admin-success-stories";
import StoriesClient from "./StoriesClient";

export default async function SuccessStoriesAdminPage() {
  await requireAdminPage("/dashboard/admin/success-stories");
  return (
    <AdminPage title="Success stories" wide>
      <Intro>
        Write one for a rental business and add screenshots. Their numbers fill in on their own, and nothing shows on the{" "}
        <Link href="/success-stories" className="text-yellow-400 hover:underline">
          public page
        </Link>{" "}
        until you publish it. Don&apos;t name customers or realtors without their OK.
      </Intro>
      <StoriesClient initial={await adminStoryBusinesses()} />
    </AdminPage>
  );
}
