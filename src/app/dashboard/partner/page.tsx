export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { siteConfig } from "@/config/site";
import { getPartnerDashboard, type ReferralRow } from "@/app/actions/partner";
import PageHeader from "@/components/dashboard/PageHeader";
import GiveInventoryCard from "@/components/dashboard/GiveInventoryCard";
import PartnerLink from "./PartnerLink";

// The partner portal: their link, what it earns them, and who has joined.
// Everything the platform's admin does is in /dashboard/admin.

const STATUS: Record<string, { text: string; cls: string }> = {
  active: { text: "Paying for Pro", cls: "text-emerald-400" },
  pending: { text: "Not on Pro yet", cls: "text-slate-400" },
  inactive: { text: "Stopped Pro", cls: "text-slate-400" },
};
const joined = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
/** Partners are paid in US dollars, wherever they are */
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function Installer({ r }: { r: ReferralRow }) {
  const s = STATUS[r.status] ?? STATUS.pending;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{r.installer_business || r.installer_name}</span>
        <span className="block text-sm text-slate-400">{[r.installer_business ? r.installer_name : null, `joined ${joined(r.created_at)}`].filter(Boolean).join(", ")}</span>
      </span>
      <span className={`shrink-0 text-sm font-semibold ${s.cls}`}>{s.text}</span>
    </li>
  );
}

export default async function PartnerPage() {
  if (!(await getAuthenticatedUser())) redirect("/login?redirect=/dashboard/partner");
  const d = await getPartnerDashboard();

  if (!d.success || !d.partner || !d.commission)
    return (
      <div className="min-h-screen bg-slate-950 text-white">
        <PageHeader title="Partner portal" back="/dashboard/profile" />
        <main className="mx-auto max-w-2xl p-4">
          <div className="rounded-2xl bg-slate-900 p-4">
            <h2 className="text-lg font-extrabold">This page is for partners</h2>
            <p className="mt-1 text-slate-300">{d.error?.startsWith("Your partner record") ? "Your account isn't connected to your partner record yet. Contact us and we'll connect it." : "Want to earn by bringing installers to Storage Network? Start with your invite link."}</p>
            <Link href="/dashboard/referrals" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-yellow-400 px-4 font-extrabold text-slate-950 hover:bg-yellow-300">
              Invite installers
            </Link>
          </div>
        </main>
      </div>
    );

  const active = Number(d.commission.active_count);
  const rate = Number(d.commission.tier_rate);
  const monthly = Number(d.commission.projected_monthly);
  // Paying installers first, then the newest
  const order = ["active", "pending", "inactive"];
  const installers = [...(d.referrals ?? [])].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <PageHeader title="Partner portal" subtitle={d.partner.company} back="/dashboard/profile" />
      <main className="mx-auto max-w-2xl space-y-3 p-4 pb-10">
        <section className="rounded-2xl bg-slate-900 p-4">
          <h2 className="text-slate-300">Your earnings right now</h2>
          <p className="mt-1 text-4xl font-extrabold tabular-nums">
            {usd(monthly)} <span className="text-lg font-semibold text-slate-400">a month</span>
          </p>
          <p className="mt-1 text-slate-300">
            {active === 0 ? "This starts when an installer you invited pays for Pro." : active === 1 ? "1 installer pays for Pro." : `${active} installers pay for Pro, at ${usd(rate)} each.`}
          </p>
          <p className="mt-2 text-sm text-slate-400">You earn $35 a month per paying installer for 1 to 50, and $25 for 51 and up. Installers on the free plan don&apos;t count.</p>
        </section>

        <PartnerLink url={`${siteConfig.baseUrl}/join/${d.partner.slug}`} />

        <section className="overflow-hidden rounded-2xl bg-slate-900">
          <h2 className="px-4 pb-1 pt-3.5 text-lg font-extrabold">Installers you brought in</h2>
          {installers.length ? (
            <ul className="divide-y divide-slate-800">
              {installers.map((r) => (
                <Installer key={r.id} r={r} />
              ))}
            </ul>
          ) : (
            <p className="px-4 pb-4 text-slate-400">Nobody yet. Share your link and they show up here when they join.</p>
          )}
        </section>

        <GiveInventoryCard />
      </main>
    </div>
  );
}
