export const dynamic = "force-dynamic";

import Link from "next/link";
import { Search } from "lucide-react";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { adminOverview } from "@/lib/server/admin-overview";
import { STEPS, STEP_LABEL } from "@/lib/outreach-steps";
import { AdminPage, NavRow, Panel, Rows, smallPrimary } from "@/components/admin/ui";

// Admin home: what's waiting on you, then the people, the outreach, and the rest.
export default async function AdminHome() {
  await requireAdminPage("/dashboard/admin");
  const { needs, incomplete, people, outreach } = await adminOverview();
  const who: [string, string, number][] = [
    ["Installers", "/dashboard/admin/people?who=installer", people.installer],
    ["Tote rental businesses", "/dashboard/admin/tote-businesses", people.rental],
    ["Realtors", "/dashboard/admin/people?who=realtor", people.realtor],
    ["Affiliates", "/dashboard/admin/affiliates", people.affiliate],
    ["Promoters", "/dashboard/admin/promoters", people.promoter],
  ];

  return (
    <AdminPage title="Admin" back="/dashboard/more">
      <Panel title={needs.length ? "Needs you" : undefined}>
        {needs.length > 0 ? (
          <Rows>
            {needs.map((n) => (
              <NavRow key={n.key} href={n.href} title={n.title} detail={n.detail} />
            ))}
          </Rows>
        ) : (
          !incomplete && (
            <div className="p-4">
              <p className="text-lg font-extrabold">Nothing needs you right now</p>
              <p className="text-slate-400">Applications, questions, missed payments and failed payouts show up here.</p>
            </div>
          )
        )}
        {incomplete && <p className="px-4 py-3 text-sm font-medium text-yellow-400">Part of this didn&apos;t load, so something may be missing. Refresh to try again.</p>}
      </Panel>

      <Panel title="People">
        <form action="/dashboard/admin/people" className="flex gap-2 px-4 pb-3 pt-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Find anyone</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input name="q" type="search" placeholder="Name, business, email or city" className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-3 text-base text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none" />
          </label>
          <button className={smallPrimary}>Find</button>
        </form>
        <Rows>
          {who.map(([title, href, n]) => (
            <NavRow key={href} href={href} title={title} value={n} />
          ))}
          <NavRow href="/dashboard/admin/max-clients" title="Leads Only clients" detail="They keep their own site, we find the customers" />
        </Rows>
      </Panel>

      <Panel title="Outreach">
        <p className="px-4 text-sm text-slate-400">Rental businesses Grokbot is bringing onto Storage Network</p>
        <div className="grid grid-cols-3 gap-2 p-4 pt-3">
          {STEPS.map((s) => (
            <Link key={s} href={`/dashboard/admin/lead-packs?step=${s}`} className="rounded-xl bg-slate-800 px-2.5 py-2.5 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
              <span className="block text-xl font-extrabold tabular-nums">{outreach[s]}</span>
              <span className="block text-sm text-slate-300">{STEP_LABEL[s]}</span>
            </Link>
          ))}
        </div>
        <Rows>
          <NavRow href="/dashboard/admin/lead-packs?view=make" title="Make a lead pack" detail="From a screenshot or a business name" />
          <NavRow href="/dashboard/admin/playbook" title="What Grokbot changed" detail="Who it looks for and what it says, with undo" />
        </Rows>
      </Panel>

      <Panel title="Money">
        <Rows>
          <NavRow href="/dashboard/admin/money" title="Payouts" detail="What's been paid to installers, affiliates and promoters" />
          <NavRow href="/dashboard/admin/installer-referrals" title="Installer referral links" detail="For an installer sending jobs to you" />
        </Rows>
      </Panel>

      <Panel title="Plans and content">
        <Rows>
          <NavRow href="/dashboard/admin/plan-help" title="Plan buyer questions" />
          <NavRow href="/dashboard/admin/plan-reviews" title="Plan reviews" />
          <NavRow href="/dashboard/admin/moving-guides" title="Moving guides" />
          <NavRow href="/dashboard/admin/success-stories" title="Success stories" />
          <NavRow href="/dashboard/admin/repeat-order-campaign" title="Repeat order email" />
        </Rows>
      </Panel>

      <Panel>
        <Rows>
          <NavRow href="/dashboard/platform-analytics" title="Platform analytics" detail="Visits, bookings and plan sales" />
        </Rows>
      </Panel>
    </AdminPage>
  );
}
