export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { getServiceClient } from "@/lib/supabase-server";
import { listAffiliateApplications } from "@/app/actions/affiliate-program";
import { personName } from "@/lib/admin-people";
import { formatAgreementConfig, type AgreementConfig } from "@/types/affiliate";
import { ApplicationRows } from "@/components/admin/applications";
import { AdminPage, NavRow, Panel, Rows } from "@/components/admin/ui";

export default async function AffiliatesPage() {
  await requireAdminPage("/dashboard/admin/affiliates");
  const [apps, agreements] = await Promise.all([
    listAffiliateApplications({ status: "all" }),
    getServiceClient().from("affiliate_agreements").select("id, status, agreement_config, profiles:affiliate_id(id, first_name, last_name, business_name, email)").neq("status", "terminated").order("created_at", { ascending: false }),
  ]);
  const waiting = apps.rows.filter((r) => r.status === "pending");
  const before = apps.rows.filter((r) => r.status !== "pending" && r.status !== "approved");
  type Who = Parameters<typeof personName>[0] & { id: string };
  const active = (agreements.data ?? []) as unknown as { id: string; status: string; agreement_config: AgreementConfig; profiles: Who | null }[];
  const failed = apps.error || agreements.error;

  return (
    <AdminPage title="Affiliates" subtitle="They bring installers onto Storage Network">
      {failed && <p className="rounded-2xl bg-red-500/15 p-4 text-red-300">Part of this page didn&apos;t load. Refresh to try again.</p>}
      {waiting.length > 0 && (
        <Panel title="Waiting for your answer">
          <ApplicationRows rows={waiting.map((r) => ({ ...r, line: String(r.application_data?.why ?? "").slice(0, 110) }))} base="/dashboard/admin/affiliates" />
        </Panel>
      )}
      <Panel title="Your affiliates">
        {active.length ? (
          <Rows>
            {active.map((a) => (
              <NavRow
                key={a.id}
                href={`/dashboard/admin/people/${a.profiles?.id ?? ""}`}
                title={a.profiles ? a.profiles.business_name || personName(a.profiles) : "Someone"}
                detail={formatAgreementConfig(a.agreement_config)}
                value={a.status === "active" ? "Active" : a.status === "proposed" ? "Not accepted yet" : "Paused"}
                tone={a.status === "active" ? "good" : "warn"}
              />
            ))}
          </Rows>
        ) : (
          <p className="px-4 pb-4 text-slate-400">None yet. Installers apply from their Invite installers page, and you set what each one earns.</p>
        )}
      </Panel>
      {before.length > 0 && (
        <Panel title="Turned down or withdrawn">
          <ApplicationRows rows={before} base="/dashboard/admin/affiliates" />
        </Panel>
      )}
    </AdminPage>
  );
}
