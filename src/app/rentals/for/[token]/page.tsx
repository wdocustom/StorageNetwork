import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { legible } from "@/app/fonts/legible";
import { viewLeadPack } from "@/lib/server/lead-packs";
import { leadPackCount, shortPackName } from "@/lib/lead-pack";
import { introSpotsLeftCached } from "@/lib/server/intro-spots";
import LeadPackView from "./LeadPackView";

// ═══════════════════════════════════════════════════════════════════════════
// /rentals/for/<token>: a free sample of local leads we found for a tote
// rental business (from Grokbot, src/lib/lead-pack.ts), laid out so they can
// use it today, with a mockup of their booking site on Storage Network and
// their plans (./PackPlans). A plan goes to signup through ./go, which counts it.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const pack = await viewLeadPack(token, false).catch(() => null);
  if (!pack) return { title: "Storage Network", robots: { index: false, follow: false } };
  const n = leadPackCount(pack);
  const title = `${n} ${pack.business.area} leads for ${shortPackName(pack)}`;
  const description = `A free sample from Storage Network: local partners and people moving, picked for ${shortPackName(pack)}. Ready to reach out to.`;
  return {
    title: `${title} | Storage Network`,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", siteName: "Storage Network" },
    twitter: { card: "summary_large_image", title, description },
  };
}


const BOT = /bot|crawl|spider|preview|facebookexternalhit|meta-externalagent|slack|whatsapp|telegram|discord|embedly|skype/i;

export default async function LeadPackPage({ params }: Props) {
  const { token } = await params;
  const ua = (await headers()).get("user-agent") ?? "";
  const pack = await viewLeadPack(token, !BOT.test(ua)).catch(() => null);
  if (!pack) return <Expired />;
  const introOpen = (await introSpotsLeftCached()) > 0;
  return <LeadPackView pack={pack} token={token} introOpen={introOpen} />;
}

function Expired() {
  return (
    <div className={`${legible.className} flex min-h-screen items-center bg-[#0E1A2B] px-4 text-white`}>
      <div className="mx-auto max-w-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto" />
        <h1 className="mt-10 text-4xl font-extrabold leading-tight">This lead pack has expired.</h1>
        <p className="mt-3 text-xl text-[#C3CEDD]">Lead packs stay up for 45 days. See what Storage Network does for tote rental businesses.</p>
        <Link href="/rentals" className="mt-7 inline-flex min-h-14 items-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B]">
          See Storage Network
        </Link>
      </div>
    </div>
  );
}
