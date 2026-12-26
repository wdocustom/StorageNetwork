export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { getApplicationDetail } from "@/app/actions/affiliate-program";
import { AUDIENCE, About, applicantName } from "@/components/admin/applications";
import { AdminPage } from "@/components/admin/ui";
import Decide from "./Decide";

export default async function AffiliateApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdminPage(`/dashboard/admin/affiliates/${id}`);
  const { detail } = await getApplicationDetail(id);
  if (!detail) notFound();
  const said = (k: string) => String(detail.application_data?.[k] ?? "");
  const name = applicantName(detail.applicant);
  const open = detail.existing_agreement;

  return (
    <AdminPage title={name} subtitle="Wants to be an affiliate" back="/dashboard/admin/affiliates">
      <About
        applicant={{ ...detail.applicant, id: detail.applicant_id }}
        answers={[
          ["Why they want to", said("why")],
          ["How they'll find installers", said("how_to_recruit")],
          ["Their following", AUDIENCE[said("audience_size")] ?? said("audience_size")],
        ]}
        submitted={detail.submitted_at}
        status={detail.status}
        reviewed={detail.reviewed_at}
        notes={detail.review_notes}
      />
      {detail.status === "pending" &&
        (open ? (
          <p className="rounded-2xl bg-slate-900 p-4 text-slate-300">They already have an agreement. End it on their page first, then come back to this one.</p>
        ) : (
          <Decide applicationId={id} name={name} />
        ))}
    </AdminPage>
  );
}
