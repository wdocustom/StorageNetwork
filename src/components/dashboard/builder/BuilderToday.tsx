import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronRight, ExternalLink, Inbox, MapPin, PencilRuler } from "lucide-react";
import PageHeader from "@/components/dashboard/PageHeader";
import TodayJobs from "@/components/dashboard/TodayJobs";
import ToteRacksOptIn from "@/components/dashboard/builder/ToteRacksOptIn";
import { SubscribeButton, ManageBillingButton } from "@/app/dashboard/designer/DesignerOfferActions";
import { listStructureProjects } from "@/app/actions/structure-projects";
import { getServiceClient } from "@/lib/supabase-server";
import { designerStanding } from "@/lib/server/designer-access";
import { designsSentTo } from "@/lib/server/build-requests";
import { currencySymbol } from "@/lib/geo/currency";
import { todayInstallDateKey } from "@/utils/installDate";
import { DESIGNER_ADDON, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";
import { PROJECT_STATUS_LABEL, type ProjectStatus } from "@/lib/structures/projects";
import type { TodayJob } from "@/lib/server/dashboard-today";

// ═══════════════════════════════════════════════════════════════════════════
// Today, for a shed and coop builder (structure_only): everything the
// business runs on, nothing about tote racks but the way to add them.
//
//   not subscribed yet → finish signing up (the subscription)
//   subscribed         → alerts · design one · numbers · jobs · projects
//                        · build area · tote racks opt-in
// ═══════════════════════════════════════════════════════════════════════════

const STATUS_TONE: Record<ProjectStatus, string> = {
  draft: "bg-slate-800 text-slate-300",
  sent: "bg-sky-400/15 text-sky-300",
  booking: "bg-amber-400/15 text-amber-300",
  booked: "bg-emerald-400/15 text-emerald-300",
};

const BUILDER_REACH_MILES = 40;

export default async function BuilderToday({ userId, banner }: { userId: string; banner: "billing" | "sent" | null }) {
  const db = getServiceClient();
  const [standing, { data: profile }, { data: active }, { data: booked }] = await Promise.all([
    designerStanding(),
    db.from("profiles").select("business_name, first_name, stripe_account_id, structure_zip, currency").eq("id", userId).maybeSingle(),
    db
      .from("leads")
      .select("id, customer_name, status, scheduled_at, balance_due")
      .eq("installer_id", userId)
      .eq("deposit_paid", true)
      .not("status", "in", '("paid","completed","cancelled","archived","pending_payment","expired")'),
    db.from("leads").select("estimated_price").eq("installer_id", userId).eq("deposit_paid", true).not("status", "in", '("cancelled","archived")'),
  ]);
  const name = profile?.business_name?.trim() || profile?.first_name?.trim() || "Your business";
  const access = standing?.access === true;

  const header = <PageHeader title={name} subtitle="Shed and coop builder" />;

  if (!access) {
    return (
      <div className="min-h-screen bg-slate-950">
        {header}
        <main className="px-4 py-5 sm:px-6">
          <div className="mx-auto w-full max-w-3xl space-y-4">
            <section className="overflow-hidden rounded-3xl border border-yellow-400/40 bg-gradient-to-br from-yellow-400/[0.1] to-slate-900 p-5 sm:p-7">
              <p className="text-xs font-bold uppercase tracking-widest text-yellow-300">One step left</p>
              <h2 className="mt-1 text-2xl font-extrabold text-white">Start your builder subscription</h2>
              <p className="mt-1 text-stone-300">The designer, quote links, materials lists, build guides and homeowner requests open as soon as it starts.</p>
              <p className="mt-4 text-white">
                {standing?.introEligible ? (
                  <>
                    <b className="text-3xl font-extrabold">{dollars(designerIntroPriceCents)}</b>
                    <span className="text-stone-300">
                      /month for {DESIGNER_ADDON.intro.months} months, then {dollars(DESIGNER_ADDON.priceCents)}. Cancel anytime.
                    </span>
                  </>
                ) : (
                  <>
                    <b className="text-3xl font-extrabold">{dollars(DESIGNER_ADDON.priceCents)}</b>
                    <span className="text-stone-300">/month. Cancel anytime.</span>
                  </>
                )}
              </p>
              <SubscribeButton label="Start my subscription" className="mt-5 sm:max-w-xs" />
            </section>
            <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-semibold text-stone-200 hover:border-slate-700">
              See the page your customers get <ExternalLink className="h-4 w-4 text-stone-500" />
            </a>
          </div>
        </main>
      </div>
    );
  }

  const [list, requests] = await Promise.all([listStructureProjects().catch(() => null), designsSentTo(userId, db).catch(() => 0)]);
  const projects = list?.ok ? list.projects : [];
  const sent = projects.filter((p) => p.status !== "draft").length;
  const bookedTotal = Math.round(((booked ?? []) as { estimated_price: number | null }[]).reduce((sum, l) => sum + (Number(l.estimated_price) || 0), 0));
  const jobs = (active ?? []) as TodayJob[];
  const money = `${currencySymbol(profile?.currency)}${bookedTotal.toLocaleString()}`;

  return (
    <div className="min-h-screen bg-slate-950">
      {header}
      <main className="px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-3xl space-y-4">
          {banner && (
            <p className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              {banner === "billing" ? "You're in. Design your first shed or coop and send your customer the link." : "The homeowner's design is in your projects. Open it to price it and send it."}
            </p>
          )}

          {standing?.status === "past_due" && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/[0.06] px-4 py-3">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span className="min-w-0 flex-1 text-sm text-stone-200">Your last payment didn&apos;t go through. Stripe will try again; update your card to keep your tools.</span>
              <ManageBillingButton />
            </div>
          )}

          {profile && !profile.stripe_account_id && (
            <Link href="/dashboard/profile?view=payouts" className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="min-w-0 flex-1 text-sm text-stone-200">Connect Stripe so customer deposits reach your bank.</span>
              <span className="text-xs font-bold text-amber-300">Connect</span>
            </Link>
          )}

          {/* The main thing: design one */}
          <section className="flex flex-col gap-4 rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-extrabold text-white">Quote a shed or coop</h2>
              <p className="mt-0.5 text-sm text-stone-300">Design it, add the customer and your price, then send the link. They book with your deposit.</p>
            </div>
            <Link
              href="/plans/structures"
              className="inline-flex min-h-12 flex-none items-center justify-center gap-2 rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 shadow-[0_8px_24px_-8px_rgba(250,204,21,0.7)] transition hover:bg-yellow-300 active:scale-[0.98]"
            >
              <PencilRuler className="h-5 w-5" aria-hidden /> New design
            </Link>
          </section>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat value={money} label="Booked" />
            <Stat value={projects.length} label="Projects" />
            <Stat value={sent} label="Quotes sent" />
            <Stat value={jobs.length} label="Active jobs" />
          </div>

          <TodayJobs jobs={jobs} serverToday={todayInstallDateKey()} />

          <section className="rounded-2xl border border-slate-800 bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">Your projects</h2>
              {projects.length > 0 && (
                <Link href="/plans/structures" className="text-[11px] font-semibold text-stone-400 transition hover:text-yellow-400">
                  Open the designer
                </Link>
              )}
            </div>
            {requests > 0 && (
              <p className="flex items-center gap-2 border-b border-slate-800 px-4 py-2.5 text-xs text-sky-200">
                <Inbox className="h-4 w-4 shrink-0 text-sky-300" />
                {requests} {requests === 1 ? "homeowner has" : "homeowners have"} sent you a design. They&apos;re in your projects.
              </p>
            )}
            {projects.length === 0 ? (
              <p className="px-4 py-5 text-sm text-stone-300">No projects yet. Your first design shows up here once you save it.</p>
            ) : (
              <ul className="divide-y divide-slate-800">
                {projects.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <Link href={`/plans/structures?project=${p.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-800/50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-white">{p.name}</span>
                        <span className="block truncate text-xs text-stone-400">
                          {[p.customerName, p.headline].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {p.price ? <span className="text-sm font-bold tabular-nums text-white">{currencySymbol(profile?.currency)}{p.price.toLocaleString()}</span> : null}
                      <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline ${STATUS_TONE[p.status]}`}>{PROJECT_STATUS_LABEL[p.status]}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-stone-600" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {profile?.structure_zip && (
            <section className="flex gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-yellow-300" />
              <p className="text-sm text-stone-300">
                Homeowners within {BUILDER_REACH_MILES} miles of <b className="text-white">{profile.structure_zip}</b> who ask for a builder on Storage Network can send their designs to you.
              </p>
            </section>
          )}

          <ToteRacksOptIn />

          <div className="flex flex-wrap gap-2 pb-4">
            <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-800 px-3 text-xs font-semibold text-stone-300 hover:bg-slate-900">
              Sample customer page <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {standing?.via === "subscription" && <ManageBillingButton />}
          </div>
        </div>
      </main>
    </div>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 px-3 py-3 text-center">
      <p className="text-lg font-black tabular-nums text-white">{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">{label}</p>
    </div>
  );
}
