export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { Mail, Phone } from "lucide-react";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { loadPeople } from "@/lib/server/admin-people";
import { getServiceClient } from "@/lib/supabase-server";
import { getRealtorAdminDetail } from "@/app/actions/admin-realtor-management";
import { ROLE_LABEL, personName, planLabel } from "@/lib/admin-people";
import { money } from "@/lib/admin-needs";
import { formatAgreementConfig, formatAgreementDuration, type AgreementConfig } from "@/types/affiliate";
import { AdminPage, Facts, NavRow, Panel, Rows, adminDay, ago, smallBtn, toneText } from "@/components/admin/ui";
import { AccessPanel, AccountPanel, EmailThem, EndAgreement } from "./PersonActions";

const AGREEMENT: Record<string, string> = { active: "Active", proposed: "Sent, not accepted yet", paused: "Paused", terminated: "Ended" };
const GIFT: Record<string, string> = {
  pending_payment: "Not paid for",
  paid: "Paid, not booked yet",
  redeemed: "Being booked",
  scheduled: "Booked",
  assigned: "Installer assigned",
  delivered: "Totes delivered",
  returned: "Finished",
  cancelled: "Cancelled",
};

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireAdminPage(`/dashboard/admin/people/${id}`);
  const people = await loadPeople();
  const p = people.find((x) => x.id === id);
  if (!p) notFound();

  const db = getServiceClient();
  const [emails, affiliate, promoter, code, realtor, invited] = await Promise.all([
    db.from("installer_outreach_emails").select("id, subject, sent_at").eq("installer_id", id).order("sent_at", { ascending: false }).limit(10),
    db.from("affiliate_agreements").select("id, status, agreement_config, duration_months, application_id, accepted_at, created_at").eq("affiliate_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("promoter_agreements").select("id, status, agreement_config, application_id, accepted_at, created_at").eq("promoter_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("profiles").select("promoter_referral_code, referred_by_installer_id").eq("id", id).maybeSingle(),
    p.roles.includes("realtor") ? getRealtorAdminDetail(id) : null,
    db.from("profiles").select("id", { count: "exact", head: true }).eq("referred_by_installer_id", id),
  ]);
  const inviter = code.data?.referred_by_installer_id ? people.find((x) => x.id === code.data!.referred_by_installer_id) : undefined;
  const plan = planLabel(p);
  const installer = p.roles.includes("installer");
  const name = personName(p);
  const aff = affiliate.data;
  const pro = promoter.data;
  const gifts = realtor?.detail?.gifts ?? [];

  return (
    <AdminPage title={name} subtitle={p.business_name && p.business_name !== name ? p.business_name : p.roles.map((r) => ROLE_LABEL[r]).join(", ")} back="/dashboard/admin/people">
      {p.is_suspended && (
        <p className="rounded-2xl bg-red-500/15 p-4 font-semibold text-red-300">
          {p.suspension_reason === "payment" ? "Locked because their subscription payment failed. It opens again when they pay." : "You locked this account. They can't sign in until you unlock it below."}
        </p>
      )}

      <Panel>
        <Facts
          rows={[
            ["Here as", p.roles.map((r) => ROLE_LABEL[r]).join(", ")],
            ["Email", p.email],
            ["Phone", p.phone],
            ["Location", [p.city, p.state].filter(Boolean).join(", ")],
            ["Brokerage", p.brokerage],
            ["License", p.license],
            ["Plan", installer ? <span className={toneText(plan.tone)}>{plan.text}</span> : null],
            ["Paid jobs", installer ? p.jobs : null],
            ["Job score", installer && p.job_score ? p.job_score : null],
            ["Payouts", installer ? (p.payouts ? "Stripe connected" : "Stripe not connected") : null],
            ["Joined", adminDay(p.created_at, true)],
            ["Last seen", ago(p.last_login_at)],
            ["Invited by", inviter ? personName(inviter) : null],
            ["Installers they brought in", invited.count || null],
          ]}
        />
        <div className="flex gap-2 p-4 pt-2">
          {p.email && <EmailThem people={people} id={p.id} />}
          {p.phone && (
            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={`${smallBtn} flex-1`}>
              <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> Call
            </a>
          )}
        </div>
      </Panel>

      {(p.rental || installer) && (
        <Panel>
          <Rows>
            {p.rental && <NavRow href={`/dashboard/admin/tote-businesses/${p.rental.id}`} title={p.rental.name} detail="Their tote rental business" value={p.rental.live ? "Live" : "Not live"} tone={p.rental.live ? "good" : "warn"} />}
            {installer && <NavRow href={p.booking_link} title="See their booking page" />}
          </Rows>
        </Panel>
      )}

      {installer && <AccessPanel person={p} />}

      {aff && (
        <Panel title="Affiliate agreement">
          <Facts
            rows={[
              ["Status", AGREEMENT[aff.status as string] ?? (aff.status as string)],
              ["They earn", formatAgreementConfig(aff.agreement_config as AgreementConfig)],
              ["Lasts", formatAgreementDuration(aff.duration_months as number | null)],
              ["Accepted", adminDay(aff.accepted_at as string | null, true)],
            ]}
          />
          {aff.application_id && <Rows><NavRow href={`/dashboard/admin/affiliates/${aff.application_id}`} title="Read their application" /></Rows>}
          {aff.status !== "terminated" && <EndAgreement kind="affiliate" id={aff.id as string} name={name} />}
        </Panel>
      )}

      {pro && (
        <Panel title="Promoter agreement">
          <Facts
            rows={[
              ["Status", AGREEMENT[pro.status as string] ?? (pro.status as string)],
              ["They earn", `${(pro.agreement_config as { percent?: number } | null)?.percent ?? 0}% of each plan they sell`],
              ["Their link", code.data?.promoter_referral_code ? `/promo/${code.data.promoter_referral_code}` : null],
              ["Accepted", adminDay(pro.accepted_at as string | null, true)],
            ]}
          />
          {pro.application_id && <Rows><NavRow href={`/dashboard/admin/promoters/${pro.application_id}`} title="Read their application" /></Rows>}
          {pro.status !== "terminated" && <EndAgreement kind="promoter" id={pro.id as string} name={name} />}
        </Panel>
      )}

      {p.roles.includes("realtor") && (
        <Panel title="Tote gifts sent">
          {realtor && !realtor.ok ? (
            <p className="px-4 pb-4 text-sm text-red-300">Their gifts didn&apos;t load. Refresh to try again.</p>
          ) : gifts.length === 0 ? (
            <p className="px-4 pb-4 text-slate-400">None yet.</p>
          ) : (
            <>
              <p className="px-4 text-sm text-slate-400">
                {gifts.length} {gifts.length === 1 ? "gift" : "gifts"}, {money(realtor!.detail!.profile.gifts_revenue_cents)} paid
              </p>
              <ul className="mt-2 divide-y divide-slate-800">
                {gifts.map((g) => (
                  <li key={g.id} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{g.recipient_name}</p>
                      <p className="text-sm text-slate-400">{[g.package_name ?? `${g.tote_count} totes`, `${g.duration_days} days`, `bought ${adminDay(g.paid_at ?? g.created_at)}`].join(", ")}</p>
                      <p className="break-words text-sm text-slate-400">{g.recipient_email}</p>
                      {g.installer_label && <p className="break-words text-sm text-slate-400">Delivered by {g.installer_label}</p>}
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <p className="font-bold tabular-nums">{money(g.amount_cents)}</p>
                      <p className={g.status === "cancelled" || g.status === "pending_payment" ? "text-slate-400" : "text-emerald-400"}>{GIFT[g.status] ?? g.status}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}

      {(emails.data ?? []).length > 0 && (
        <Panel title="Emails you sent">
          <ul className="divide-y divide-slate-800">
            {(emails.data ?? []).map((e) => (
              <li key={e.id as string} className="flex items-center gap-3 px-4 py-2.5">
                <Mail className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <span className="min-w-0 flex-1">{e.subject as string}</span>
                <span className="shrink-0 text-sm text-slate-400">{adminDay(e.sent_at as string)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {p.is_admin || p.id === me ? <p className="px-1 text-sm text-slate-400">This is an admin account, so it can&apos;t be locked or deleted here.</p> : <AccountPanel person={p} />}
    </AdminPage>
  );
}
