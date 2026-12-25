"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Marketing: what brings in the next job, closest money first.
//
//   share the link → quotes not booked yet → write something → get found
//
// Everything longer than a card opens full screen (?view=…), so the page
// itself stays short and the phone's back button always works.
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Boxes, ChevronRight, Hammer, MessageCircle, PenLine, Scale } from "lucide-react";
import { ASSET_FORGE_ENABLED } from "@/config/features";
import { INSTALLER_TOTE_PRICE_CENTS } from "@/lib/tote-business";
import { useHideAdmin } from "@/lib/customer-view";
import { PLAYBOOK_IDS, seasonFor, type Installer, type PlaybookId } from "@/lib/marketing-playbook";
import type { MarketingExtras, MarketingProfile, OpenQuote, RecentJob } from "@/lib/server/marketing";
import PageHeader from "@/components/dashboard/PageHeader";
import FullView, { useView } from "@/components/dashboard/FullView";
import { OpenRow } from "@/components/dashboard/ui";
import { CHANNELS, ChannelGuide, GetFoundList } from "@/components/dashboard/marketing/GetFound";
import LeadSources from "@/components/dashboard/marketing/LeadSources";
import LinkCard from "@/components/dashboard/marketing/LinkCard";
import PostWriter, { type Topic } from "@/components/dashboard/marketing/PostWriter";
import QuietLeads from "@/components/dashboard/marketing/QuietLeads";
import QuoteFollowUps from "@/components/dashboard/marketing/QuoteFollowUps";
import WhyMine from "@/components/dashboard/marketing/WhyMine";

// Loaded only for those who see them
const AssetForge = dynamic(() => import("@/components/dashboard/AssetForge"));
const InstallerPostTemplates = dynamic(() => import("@/components/dashboard/InstallerPostTemplates"));
const IGSalesImages = dynamic(() => import("@/components/dashboard/IGSalesImages"));

const VIEWS = ["write", "quiet", "price", "found", ...PLAYBOOK_IDS] as const;

export default function MarketingView({
  profile,
  bookingLink,
  baseUrl,
  quotes,
  jobs,
  extras,
}: {
  profile: MarketingProfile;
  bookingLink: string;
  baseUrl: string;
  quotes: OpenQuote[];
  jobs: RecentJob[];
  extras: MarketingExtras;
}) {
  // Admin "view as installer" (lib/customer-view): hide the admin-only sections.
  const showAdmin = !useHideAdmin() && profile.is_admin;
  const { view, open, close } = useView(VIEWS);
  const [topic, setTopic] = useState<Topic>("season");
  const [progress, setProgress] = useState(extras.playbook);

  const installer: Installer & { business: string | null } = {
    name: profile.business_name || profile.first_name || "me",
    firstName: profile.first_name,
    city: profile.city,
    state: profile.state,
    link: bookingLink,
    areas: extras.areas,
    business: profile.business_name,
  };
  const season = seasonFor();
  const next = CHANNELS.find((c) => !progress.done.includes(c.id));
  const guide = CHANNELS.find((c) => c.id === view);

  function write(about: Topic) {
    setTopic(about);
    open("write");
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Marketing" />

      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <LinkCard link={bookingLink} name={profile.business_name || profile.first_name || "Book your garage storage"} />

        <QuoteFollowUps quotes={quotes} me={profile.business_name || profile.first_name || "your installer"} baseUrl={baseUrl} />

        <section aria-labelledby="write" className="overflow-hidden rounded-2xl bg-slate-900">
          <h2 id="write" className="px-4 pb-1 pt-4 text-lg font-extrabold text-white">
            Write something
          </h2>
          <div className="divide-y divide-slate-800">
            {jobs[0] && <OpenRow icon={Hammer} title="A post about your last job" detail={jobs[0].where ? `${jobs[0].built}${jobs[0].where.startsWith("in ") ? " " : ", "}${jobs[0].where}` : jobs[0].built} onClick={() => write(`job:${jobs[0].id}`)} />}
            <OpenRow icon={PenLine} title={jobs[0] ? "Any other post" : "A post for this month"} detail={jobs[0] ? `${season.label}, a product, or your own idea` : season.hook} onClick={() => write("season")} />
            <OpenRow icon={MessageCircle} title="A message to people who went quiet" detail="They asked about a rack and never booked" onClick={() => open("quiet")} />
            <OpenRow icon={Scale} title={"A reply to \u201cI saw one cheaper\u201d"} detail="Ready to send, no discount needed" onClick={() => open("price")} />
          </div>
        </section>

        <section aria-labelledby="found" className="overflow-hidden rounded-2xl bg-slate-900">
          <div className="px-4 pb-1 pt-4">
            <h2 id="found" className="text-lg font-extrabold text-white">
              Get found locally
            </h2>
            <p className="text-slate-300">
              {!next ? "You've done all of them. Go back to any one for the words to copy." : progress.done.length ? `${progress.done.length} of ${CHANNELS.length} done. Next up:` : "Customers who don't know you yet. Start with this one:"}
            </p>
          </div>
          <div className="divide-y divide-slate-800">
            {next && <OpenRow icon={next.icon} title={next.title} detail={next.why} onClick={() => open(next.id)} />}
            <button
              type="button"
              onClick={() => open("found")}
              className="min-h-12 w-full px-4 text-left text-sm font-semibold text-yellow-400 hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
            >
              See all {CHANNELS.length} ways
            </button>
          </div>
        </section>

        <LeadSources sources={extras.sources} />

        <Link href={extras.toteBusiness ? "/rentals/dashboard" : "/dashboard/tote-rentals"} className="flex min-h-16 items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 hover:bg-slate-800">
          <Boxes className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-white">{extras.toteBusiness ? "Your tote rental business" : "Rent moving totes too"}</span>
            <span className="block text-sm text-slate-400">
              {extras.toteBusiness
                ? extras.toteBusiness.live
                  ? "Bookings, totes and marketing for rentals"
                  : "Not live yet. Finish setting it up"
                : `People moving into a new garage need racks next. Free to set up, $${Math.round(INSTALLER_TOTE_PRICE_CENTS / 100)} a month once you go live`}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
        </Link>

        {ASSET_FORGE_ENABLED && <AssetForge />}
        {showAdmin && (
          <>
            <InstallerPostTemplates businessName={profile.business_name} city={profile.city} state={profile.state} bookingLink={bookingLink} />
            <IGSalesImages />
          </>
        )}
      </main>

      {view === "write" && (
        <FullView title="Write a post" onClose={close}>
          <PostWriter installer={installer} zip={profile.service_zip} jobs={jobs} start={topic} />
        </FullView>
      )}
      {view === "quiet" && (
        <FullView title="People who went quiet" onClose={close}>
          <QuietLeads installer={installer} userId={profile.id} />
        </FullView>
      )}
      {view === "price" && (
        <FullView title="When you cost more" onClose={close}>
          <WhyMine installer={installer} onWrite={() => write("quality")} />
        </FullView>
      )}
      {view === "found" && (
        <FullView title="Get found locally" subtitle={progress.done.length ? `${progress.done.length} of ${CHANNELS.length} done` : undefined} onClose={close}>
          <GetFoundList progress={progress} onOpen={(id: PlaybookId) => open(id)} />
        </FullView>
      )}
      {guide && (
        <FullView key={guide.id} title={guide.title} onClose={close}>
          <ChannelGuide
            id={guide.id}
            installer={installer}
            progress={progress}
            setProgress={setProgress}
            hasPartners={extras.hasPartners}
            hasDiscountCodes={extras.hasDiscountCodes}
            onWrite={() => write(jobs[0] ? `job:${jobs[0].id}` : "season")}
            onDone={close}
          />
        </FullView>
      )}
    </div>
  );
}
