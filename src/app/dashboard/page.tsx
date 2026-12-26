import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { AlertCircle, BookOpen, CalendarOff, DollarSign, Eye, Package, Plus, Settings, type LucideIcon } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { currencySymbol } from "@/lib/geo/currency";
import { getServiceClient } from "@/lib/supabase-server";
import { loadToday } from "@/lib/server/dashboard-today";
import { getAppUrl, getInstallerLink } from "@/lib/utils";
import { todayInstallDateKey } from "@/utils/installDate";
import SetupChecklist from "@/components/dashboard/SetupChecklist";
import LiveLeaderboard from "@/components/dashboard/LiveLeaderboard";
import NetworkPassiveIncome from "@/components/dashboard/NetworkPassiveIncome";
import PromoBanner from "@/components/dashboard/PromoBanner";
import TodayJobs from "@/components/dashboard/TodayJobs";
import TodayQuotes from "@/components/dashboard/TodayQuotes";
import ShareLink from "@/components/dashboard/ShareLink";
import RackDrawing from "@/components/build/RackDrawing";
import { listQuoteRequests } from "@/app/actions/quote-requests";
import { loadVisitCount } from "@/lib/server/visits";
import PageHeader from "@/components/dashboard/PageHeader";
import ToteRentalsTile from "@/components/dashboard/ToteRentalsTile";
import DesignerTile from "@/components/dashboard/DesignerTile";
import { PushPrompt } from "@/components/dashboard/PushNotifications";
import BuilderToday from "@/components/dashboard/builder/BuilderToday";
import { ACCOUNT_ROLE_COLUMNS, isStructureBuilder } from "@/lib/account-home";

// ═══════════════════════════════════════════════════════════════════════════
// Today — the dashboard home. Rendered on the server from one parallel load
// (lib/server/dashboard-today), so it arrives with real numbers.
//
//   account alerts (only when something blocks getting paid or booked)
//   → new quote → what needs doing → quotes to follow up → booking link
//   → tiles, sized by how often they're opened → network
//
// Jobs, Quote and Marketing have tabs, so the tiles are for what doesn't.
// The setup checklist comes right after New quote until there are jobs.
// ═══════════════════════════════════════════════════════════════════════════

interface Alert {
  text: string;
  cta: string;
  href: string;
  tone: "red" | "amber";
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  // Shed and coop builders: their own Today (components/dashboard/builder)
  const { data: roles } = await getServiceClient().from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", user.id).maybeSingle();
  if (isStructureBuilder(roles)) {
    const { billing, sent } = await searchParams;
    after(async () => {
      await getServiceClient().from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", user.id);
    });
    return <BuilderToday userId={user.id} banner={billing === "success" ? "billing" : sent === "1" ? "sent" : null} />;
  }
  // Just opted into tote racks from the builder dashboard
  const racksOn = (await searchParams).racks === "1";

  // Last-login stamp after the response is sent — it never delays the page.
  after(async () => {
    await getServiceClient().from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", user.id);
  });

  const [{ profile, trial, setup, nudge, revenue, jobsDone, jobs, quotes }, requested] = await Promise.all([loadToday(user.id), listQuoteRequests().catch(() => null)]);

  const welcomeName = profile?.business_name || profile?.first_name || "Partner";
  const leadLink = profile ? getInstallerLink(profile) : "";

  // One list instead of a stack of banners; worst first.
  const alerts: Alert[] = [];
  if (trial.trialExpired && !trial.softLocked) {
    alerts.push({ text: "Your trial has ended, so your booking link is paused.", cta: "Subscribe", href: "/upgrade", tone: "red" });
  } else if (trial.softLocked) {
    alerts.push({
      text: `Your trial has ended. Finish your ${trial.activeJobsCount} open ${trial.activeJobsCount === 1 ? "job" : "jobs"}; new bookings are paused.`,
      cta: "Subscribe",
      href: "/upgrade",
      tone: "amber",
    });
  } else if (trial.onTrial && trial.jobCapReached) {
    alerts.push({ text: "You've used your 3 trial jobs. Subscribe to take new bookings.", cta: "Subscribe", href: "/upgrade", tone: "amber" });
  }
  if (profile && !profile.stripe_account_id) {
    alerts.push({ text: "Connect Stripe so you can get paid.", cta: "Connect", href: "/dashboard/profile?view=payouts", tone: "amber" });
  }
  if (profile && (!profile.city || !profile.state)) {
    alerts.push({ text: "Add your city and state so customers can find you.", cta: "Update", href: "/dashboard/profile?view=details", tone: "red" });
  }

  const settingUp = !!setup && !setup.allComplete && !setup.dismissed;
  // The nudges about quotes and jobs are lists on this page already
  const idea = nudge && ["no_social", "share_success"].includes(nudge.id) ? { text: nudge.title, href: nudge.ctaHref } : { text: "Write a post to share it with", href: "/dashboard/marketing?view=write" };
  // New here: setting up comes first. With jobs on, the jobs do.
  const checklist = profile && settingUp && (
    <div data-tour="setup-checklist" className="empty:hidden">
      <SetupChecklist userId={profile.id} bookingLink={leadLink} initialStatus={setup} />
    </div>
  );
  const money = `${currencySymbol(profile?.currency)}${revenue.toLocaleString()}`;

  return (
    <div className="min-h-screen bg-slate-950">
      {/* ── Header ── */}
      <PageHeader
        title={welcomeName}
        actions={
          <>
            {trial.onTrial && (
              <Link href="/upgrade" className="rounded-full bg-slate-800 px-3 py-1.5 text-xs font-bold text-yellow-400">
                {trial.jobCapReached ? "Trial used up" : `Trial, ${trial.jobsRemaining} ${trial.jobsRemaining === 1 ? "job" : "jobs"} left`}
              </Link>
            )}
            <Link
              href="/dashboard/profile"
              data-tour="settings"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </>
        }
      />

      <main className="px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-3xl space-y-5">
          {/* ── Account alerts ── */}
          {alerts.length > 0 && (
            <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
              {alerts.map((a) => (
                <li key={a.text} className="flex items-center gap-3 px-4 py-3">
                  <AlertCircle className={`h-4 w-4 shrink-0 ${a.tone === "red" ? "text-red-400" : "text-amber-400"}`} />
                  <p className="min-w-0 flex-1 text-sm text-slate-200">{a.text}</p>
                  <Link
                    href={a.href}
                    className="shrink-0 flex min-h-10 items-center rounded-lg bg-slate-800 px-3.5 text-sm font-bold text-white hover:bg-slate-700"
                  >
                    {a.cta}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {racksOn && (
            <p className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              Tote racks are on. Your shed and coop designer is still here on Today, and tote rack jobs near you come in under Jobs.
            </p>
          )}

          {/* ── Launch pricing (only for installers who aren't Pro yet) ── */}
          {profile && !profile.is_pro && !trial.onTrial && <PromoBanner hasStripeConnected={!!profile.stripe_account_id} />}

          {/* ── The main thing ── */}
          <Link href="/dashboard/build" className="flex items-center gap-4 overflow-hidden rounded-3xl bg-yellow-400 p-5 text-slate-950 transition hover:bg-yellow-300 active:scale-[0.99]">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-2xl font-black leading-tight">
                <Plus className="h-6 w-6 shrink-0" strokeWidth={3} aria-hidden /> New quote
              </span>
              <span className="mt-1 block font-semibold leading-snug">Pick a rack, see the price, send the link</span>
            </span>
            <span className="-my-2 w-28 shrink-0 rounded-xl bg-slate-950 p-2.5 sm:w-36 [&_svg]:h-16 sm:[&_svg]:h-20" aria-hidden>
              <RackDrawing cols={4} rows={2} width={86.5} height={42} totes wheels top toteType="HDX" />
            </span>
          </Link>

          {jobs.length === 0 && checklist}

          <TodayJobs jobs={jobs} requests={requested?.requests} serverToday={todayInstallDateKey()} />

          <TodayQuotes quotes={quotes} me={profile?.first_name || welcomeName} baseUrl={getAppUrl()} />

          {jobs.length > 0 && checklist}

          {/* ── Until it's on or dismissed ── */}
          <PushPrompt />

          {leadLink && <ShareLink link={leadLink} idea={idea} />}

          {/* ── Everything else, by how often it's opened ── */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Tile href="/dashboard/sales" icon={DollarSign} title="Sales">
                {jobsDone > 0 ? `${money}, ${jobsDone} ${jobsDone === 1 ? "job" : "jobs"}` : "None yet"}
              </Tile>
              <Tile href="/dashboard/analytics" icon={Eye} title="Page visits">
                {profile ? (
                  <Suspense fallback="Last 30 days">
                    <Views userId={profile.id} slug={profile.slug} />
                  </Suspense>
                ) : (
                  "Set up your page"
                )}
              </Tile>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <SmallTile href="/dashboard/guides" icon={BookOpen} title="Plans" />
              <SmallTile href="/dashboard/schedule" icon={CalendarOff} title="Schedule" />
              <SmallTile href="/dashboard/inventory" icon={Package} title="Inventory" />
            </div>
          </div>

          <div className="space-y-2">
            {/* Installers who also run a tote rental business */}
            <Suspense fallback={null}>
              <ToteRentalsTile userId={user.id} offer={!settingUp} />
            </Suspense>
            {/* Open the shed and coop designer, or the offer to add it */}
            {profile && (
              <Suspense fallback={null}>
                <DesignerTile userId={user.id} />
              </Suspense>
            )}
            {profile && <LiveLeaderboard userId={profile.id} />}
            {profile && <NetworkPassiveIncome userId={profile.id} />}
          </div>
        </div>
      </main>
    </div>
  );
}

async function Views({ userId, slug }: { userId: string; slug: string | null }) {
  const count = await loadVisitCount(userId, slug).catch(() => null);
  if (!count) return "Last 30 days";
  const { visits, before } = count;
  return `${visits.toLocaleString()} in 30 days${before && visits > before ? `, up from ${before.toLocaleString()}` : ""}`;
}

const tile = "bg-slate-900 transition hover:bg-slate-800/70 active:scale-[0.99]";

function Tile({ href, icon: Icon, title, children }: { href: string; icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`${tile} min-w-0 rounded-2xl p-4`}>
      <span className="flex items-center gap-2 font-extrabold text-white">
        <Icon className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden /> {title}
      </span>
      <span className="mt-1 block text-sm text-slate-400">{children}</span>
    </Link>
  );
}

function SmallTile({ href, icon: Icon, title }: { href: string; icon: LucideIcon; title: string }) {
  return (
    <Link href={href} className={`${tile} flex min-h-[4.5rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1`}>
      <Icon className="h-5 w-5 text-slate-300" aria-hidden />
      <span className="max-w-full truncate text-[13px] font-semibold text-white">{title}</span>
    </Link>
  );
}
