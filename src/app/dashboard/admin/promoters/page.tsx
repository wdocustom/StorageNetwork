export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { listPromoterApplications, listPromoters } from "@/app/actions/admin-promoter-management";
import { money } from "@/lib/admin-needs";
import { ApplicationRows } from "@/components/admin/applications";
import { AdminPage, NavRow, Panel, Rows } from "@/components/admin/ui";

export default async function PromotersPage() {
  await requireAdminPage("/dashboard/admin/promoters");
  const [apps, roster] = await Promise.all([listPromoterApplications({ status: "all" }), listPromoters()]);
  const waiting = apps.rows.filter((r) => r.status === "pending");
  const before = apps.rows.filter((r) => r.status !== "pending" && r.status !== "approved");
  const current = roster.rows.filter((r) => r.agreementStatus !== "terminated");
  // Approved, with the agreement sent and not accepted yet
  const out = apps.rows.filter((r) => r.status === "approved" && !roster.rows.some((p) => p.promoterId === r.applicant_id));

  return (
    <AdminPage title="Promoters" subtitle="They sell build plans with their own link">
      {(apps.error || roster.error) && <p className="rounded-2xl bg-red-500/15 p-4 text-red-300">Part of this page didn&apos;t load. Refresh to try again.</p>}
      {waiting.length > 0 && (
        <Panel title="Waiting for your answer">
          <ApplicationRows rows={waiting.map((r) => ({ ...r, line: String(r.application_data?.how_to_promote ?? "").slice(0, 110) }))} base="/dashboard/admin/promoters" />
        </Panel>
      )}
      <Panel title="Your promoters">
        {current.length ? (
          <Rows>
            {current.map((r) => (
              <NavRow
                key={r.agreementId}
                href={`/dashboard/admin/people/${r.promoterId}`}
                title={r.name || r.email || "Someone"}
                detail={`${r.percent ?? 0}% of each sale, ${r.conversionCount === 1 ? "1 sale" : `${r.conversionCount} sales`}`}
                value={r.isSuspended ? "Locked" : `${money(r.lifetimeCommissionCents)} earned`}
                tone={r.isSuspended ? "bad" : r.lifetimeCommissionCents ? "good" : "quiet"}
              />
            ))}
          </Rows>
        ) : (
          <p className="px-4 pb-4 text-slate-400">None yet. People apply from the partners page, and you set what each one earns.</p>
        )}
      </Panel>
      {out.length > 0 && (
        <Panel title="Agreement sent, not accepted yet">
          <ApplicationRows rows={out} base="/dashboard/admin/promoters" />
        </Panel>
      )}
      {before.length > 0 && (
        <Panel title="Turned down or withdrawn">
          <ApplicationRows rows={before} base="/dashboard/admin/promoters" />
        </Panel>
      )}
    </AdminPage>
  );
}
