export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { loadPeople } from "@/lib/server/admin-people";
import { ROLE_LABEL, STATUS_FILTERS, type Role, type StatusFilter } from "@/lib/admin-people";
import PeopleClient from "./PeopleClient";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; who?: string; status?: string }> }) {
  await requireAdminPage("/dashboard/admin/people");
  const { q, who, status } = await searchParams;
  return (
    <PeopleClient
      people={await loadPeople()}
      first={{
        q: typeof q === "string" ? q : "",
        who: typeof who === "string" && who in ROLE_LABEL ? (who as Role) : "all",
        status: typeof status === "string" && status in STATUS_FILTERS ? (status as StatusFilter) : "any",
      }}
    />
  );
}
