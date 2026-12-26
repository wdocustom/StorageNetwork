export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { getServiceClient } from "@/lib/supabase-server";
import { allRows } from "@/lib/server/buyer-campaign";
import { getAdminReferralBounties } from "@/app/actions/partner";
import { getPlanSplitsAdmin } from "@/app/actions/plan-split-earnings";
import { splitLabel } from "@/lib/plan-split-label";
import { personName } from "@/lib/admin-people";
import { money } from "@/lib/admin-needs";
import { AdminPage, NavRow, Panel, Rows, adminDay } from "@/components/admin/ui";
import RetryPayout from "./RetryPayout";

const STATUS: Record<string, { text: string; cls: string }> = {
  paid: { text: "Paid", cls: "text-emerald-400" },
  pending: { text: "On the way", cls: "text-yellow-400" },
  processing: { text: "On the way", cls: "text-yellow-400" },
  failed: { text: "Didn't go through", cls: "text-red-300" },
  refunded: { text: "Refunded", cls: "text-slate-400" },
};
const REASON: Record<string, string> = {
  no_connected_stripe_account: "They haven't connected Stripe. Try again once they have.",
  cross_border_manual_payout: "They're outside the US, so this one has to be sent by hand.",
};

type Line = { id: string; who: string; whoId: string; what: string; cents: number; status: string; at: string; why: string | null; retry: boolean };

function Lines({ rows }: { rows: Line[] }) {
  return (
    <ul className="divide-y divide-slate-800">
      {rows.map((r) => (
        <li key={r.id} className="px-4 py-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <a href={`/dashboard/admin/people/${r.whoId}`} className="font-bold hover:underline">
                {r.who}
              </a>
              <p className="text-sm text-slate-400">
                {r.what}, {adminDay(r.at)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-bold tabular-nums">{money(r.cents)}</p>
              <p className={`text-sm ${STATUS[r.status]?.cls ?? "text-slate-400"}`}>{STATUS[r.status]?.text ?? r.status}</p>
            </div>
          </div>
          {r.status === "failed" && (
            <div className="mt-2">
              {r.why && <p className="mb-2 break-words text-sm text-slate-300">{REASON[r.why] ?? r.why}</p>}
              {r.retry && <RetryPayout id={r.id} />}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function MoneyPage() {
  await requireAdminPage("/dashboard/admin/money");
  const db = getServiceClient();
  type Aff = { id: string; affiliate_id: string; amount_cents: number; status: string; failure_reason: string | null; kind: string; created_at: string };
  type Pro = { id: string; promoter_id: string; commission_cents: number; status: string; failure_reason: string | null; created_at: string };
  const [splits, bounties, aff, pro] = await Promise.all([
    getPlanSplitsAdmin(),
    getAdminReferralBounties(),
    allRows<Aff>((a, b) => db.from("affiliate_payouts").select("id, affiliate_id, amount_cents, status, failure_reason, kind, created_at").order("id").range(a, b)),
    allRows<Pro>((a, b) => db.from("promoter_payouts").select("id, promoter_id, commission_cents, status, failure_reason, created_at").order("id").range(a, b)),
  ]);
  const ids = [...new Set([...aff.map((r) => r.affiliate_id), ...pro.map((r) => r.promoter_id)])];
  const { data: people } = ids.length ? await db.from("profiles").select("id, first_name, last_name, business_name, email").in("id", ids) : { data: [] };
  const who = new Map((people ?? []).map((p) => [p.id as string, personName(p as Parameters<typeof personName>[0])]));

  const lines: Line[] = [
    ...(splits?.rows ?? []).map((r) => ({
      id: r.id,
      who: r.recipientName,
      whoId: r.recipient_id,
      what: r.reason === "referral" ? "Plan sale they referred" : `Their design in a plan: ${splitLabel(r.reason, r.bestsellers)}`,
      cents: r.amount_cents,
      status: r.status,
      at: r.created_at,
      why: r.failure_reason,
      retry: true,
    })),
    ...aff.map((r) => ({ id: r.id, who: who.get(r.affiliate_id) ?? "Affiliate", whoId: r.affiliate_id, what: r.kind === "signup_bonus" ? "Affiliate signup bonus" : "Affiliate earnings", cents: r.amount_cents, status: r.status, at: r.created_at, why: r.failure_reason, retry: false })),
    ...pro.map((r) => ({ id: r.id, who: who.get(r.promoter_id) ?? "Promoter", whoId: r.promoter_id, what: "Plan sold by a promoter", cents: r.commission_cents, status: r.status, at: r.created_at, why: r.failure_reason, retry: false })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const partial = splits === null;
  const failed = lines.filter((l) => l.status === "failed");
  const rest = lines.filter((l) => l.status !== "failed");
  const sum = (f: (l: Line) => boolean) => lines.filter(f).reduce((s, l) => s + l.cents, 0);
  const referrers = bounties.referrers ?? [];

  return (
    <AdminPage title="Payouts">
      {partial && <p className="rounded-2xl bg-slate-900 p-4 text-slate-300">Payouts from plan sales only show on the owner&apos;s account.</p>}
      <section className="flex gap-8 rounded-2xl bg-slate-900 p-4">
        <div>
          <p className="text-2xl font-extrabold tabular-nums">{money(sum((l) => l.status === "paid"))}</p>
          <p className="text-slate-400">Paid out</p>
        </div>
        <div>
          <p className={`text-2xl font-extrabold tabular-nums ${failed.length ? "text-yellow-400" : ""}`}>{money(sum((l) => ["pending", "processing", "failed"].includes(l.status)))}</p>
          <p className="text-slate-400">Still owed</p>
        </div>
      </section>

      {failed.length > 0 && (
        <Panel title="Didn't go through">
          <Lines rows={failed} />
        </Panel>
      )}
      <Panel title="Sent">
        {rest.length ? <Lines rows={rest.slice(0, 100)} /> : <p className="px-4 pb-4 text-slate-400">Nothing yet. Installers earn from plan sales, and affiliates and promoters from the people they bring in.</p>}
        {rest.length > 100 && <p className="border-t border-slate-800 px-4 py-3 text-sm text-slate-400">Showing the latest 100 of {rest.length}.</p>}
      </Panel>

      <Panel title="Jobs installers passed on">
        {!bounties.success ? (
          <p className="px-4 pb-4 text-red-300">These didn&apos;t load. Refresh to try again.</p>
        ) : referrers.length === 0 ? (
          <p className="px-4 pb-4 text-slate-400">None yet. When an installer sends a job to another one, their bounty shows here.</p>
        ) : (
          <Rows>
            {referrers.map((r) => (
              <NavRow
                key={r.installer_id}
                href={`/dashboard/admin/people/${r.installer_id}`}
                title={r.business || r.name}
                detail={`${r.total_referrals} ${r.total_referrals === 1 ? "job" : "jobs"} passed on${r.pending_count ? `, about ${money(Math.round(r.total_pending_value * 100))} waiting on ${r.pending_count}` : ""}`}
                value={`${money(Math.round(r.total_earned * 100))} earned`}
                tone={r.total_earned ? "good" : "quiet"}
              />
            ))}
          </Rows>
        )}
      </Panel>
    </AdminPage>
  );
}
