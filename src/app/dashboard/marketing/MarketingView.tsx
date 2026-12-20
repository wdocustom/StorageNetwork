"use client";

import { useRef, useState } from "react";
import { logActivityClient } from "@/lib/activity-client";
import { Copy, Check, ExternalLink, PenLine } from "lucide-react";
import AIScriptGenerator, { type ScriptPlatform } from "@/components/dashboard/AIScriptGenerator";
import { ASSET_FORGE_ENABLED } from "@/config/features";
import dynamic from "next/dynamic";
import IGSalesImages from "@/components/dashboard/IGSalesImages";
import InstallerPostTemplates from "@/components/dashboard/InstallerPostTemplates";
import PageHeader from "@/components/dashboard/PageHeader";
import { useHideAdmin } from "@/lib/customer-view";
import CloseQuotes from "@/components/dashboard/CloseQuotes";
import type { MarketingExtras, MarketingProfile, OpenQuote, RecentJob } from "@/lib/server/marketing";
import { QUALITY_ANGLE, type Installer } from "@/lib/marketing-playbook";
import SeasonCard from "@/components/dashboard/marketing/SeasonCard";
import WhyMineCard from "@/components/dashboard/marketing/WhyMineCard";
import ToteRentalCard from "@/components/dashboard/marketing/ToteRentalCard";
import LeadSources from "@/components/dashboard/marketing/LeadSources";
import { IconTile } from "@/components/dashboard/marketing/ui";

// Loaded only when switched on, so its code isn't shipped otherwise.
const AssetForge = dynamic(() => import("@/components/dashboard/AssetForge"));
// The playbook's step sheets are below the fold; load them after first paint.
const Playbook = dynamic(() => import("@/components/dashboard/marketing/Playbook"), {
  loading: () => <div className="h-72 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />,
});

// The page (page.tsx) loads everything on the server and hands it in.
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
  const [copied, setCopied] = useState(false);
  // Admin "view as installer" (lib/customer-view): hide the admin-only sections.
  const showAdmin = profile.is_admin && !useHideAdmin();
  const me = profile.business_name || profile.first_name || "your installer";
  const installer: Installer = {
    name: profile.business_name || profile.first_name || "me",
    firstName: profile.first_name,
    city: profile.city,
    state: profile.state,
    link: bookingLink,
    areas: extras.areas,
  };
  // A one-tap post from the cards above/below the generator: hand it the
  // angle, then bring it into view.
  const generatorRef = useRef<HTMLElement>(null);
  const [preset, setPreset] = useState<{ key: number; topic: string; platform?: ScriptPlatform } | null>(null);
  const runPreset = (topic: string, platform?: ScriptPlatform) => {
    setPreset({ key: Date.now(), topic, platform });
    generatorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  function copyLink() {
    navigator.clipboard.writeText(bookingLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    logActivityClient({ action: "copy_link", pagePath: "/dashboard/marketing" });
  }

  return (
    <div className="min-h-screen bg-slate-950">
      {/* ── Header ──────────────────────────────────────────────── */}
      <PageHeader title="Marketing" subtitle="Close your quotes, then get found locally" />

      <main className="mx-auto max-w-lg space-y-4 p-4 pt-5 md:max-w-3xl lg:max-w-4xl">
        {/* ── Booking Link Strip ────────────────────────────────── */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-blue-400">
            {bookingLink}
          </p>
          <button
            onClick={copyLink}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-yellow-400 px-3 py-2 text-xs font-bold uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300"
          >
            {copied ? <><Check className="h-3.5 w-3.5" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
          </button>
          <a
            href={bookingLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center rounded-lg border border-slate-700 p-2 text-stone-400 transition-colors hover:bg-slate-800 hover:text-white"
            title="Open booking link"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>

        {/* ── Close the quotes already sent (closest money first) ── */}
        <CloseQuotes quotes={quotes} me={me} baseUrl={baseUrl} />

        {/* ── This month: a one-tap seasonal post ─────────────── */}
        <SeasonCard onGenerate={(season) => runPreset(season.prompt)} />

        {/* ── AI Script Generator ─────────────────────────────── */}
        <section ref={generatorRef} className="scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <IconTile>
              <PenLine className="h-5 w-5" />
            </IconTile>
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 text-lg font-extrabold leading-tight text-white">
                AI Script Generator
                <span className="rounded-full bg-yellow-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-400">AI</span>
              </h2>
              <p className="mt-0.5 text-sm text-slate-400">
                A post, reply or follow-up for any platform.
                {profile.city && profile.state && (
                  <span className="ml-1 font-semibold text-emerald-400">
                    Localized to {profile.city}, {profile.state}.
                  </span>
                )}
              </p>
            </div>
          </div>

          <AIScriptGenerator
            bookingLink={bookingLink}
            city={profile.city}
            state={profile.state}
            zip={profile.service_zip}
            businessName={profile.business_name}
            userId={profile.id}
            recentJobs={jobs}
            areas={extras.areas}
            preset={preset}
          />
        </section>

        {/* ── Get found locally (beyond Marketplace) ────────────── */}
        <Playbook installer={installer} initial={extras.playbook} hasPartners={extras.hasPartners} hasDiscountCodes={extras.hasDiscountCodes} />

        {/* ── Why mine costs more ───────────────────────────────── */}
        <WhyMineCard installer={installer} onQualityPost={() => runPreset(QUALITY_ANGLE.prompt)} />

        {/* ── Tote rental business ──────────────────────────────── */}
        <ToteRentalCard business={extras.toteBusiness} />

        {/* ── Where leads came from ─────────────────────────────── */}
        <LeadSources sources={extras.sources} />

        {/* ── AI Asset Forge (switched off, see config/features) ── */}
        {ASSET_FORGE_ENABLED && <AssetForge />}

        {/* ── Admin-Only: IG Templates ──────────────────────────── */}
        {showAdmin && (
          <InstallerPostTemplates
            businessName={profile.business_name}
            city={profile.city}
            state={profile.state}
            bookingLink={bookingLink}
          />
        )}

        {/* ── Admin-Only: Platform Promo Images ────────────────── */}
        {showAdmin && <IGSalesImages />}
      </main>
    </div>
  );
}
