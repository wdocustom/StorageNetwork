// ═══════════════════════════════════════════════════════════════════════════
// Realtor dashboard. The main tab is sending gifts and seeing how they went;
// a second tab (?tab=more) has the tote balance (bulk packs) and referrals.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import Link from "next/link";
import { Gift, Package, Camera } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { AnalyticsSection } from "./AnalyticsSection";
import { RecentActivitySection } from "./RecentActivitySection";
import { ReferralsSection } from "./ReferralsSection";
import { ToteInventorySection } from "./ToteInventorySection";
import {
  getRealtorToteInventory,
  listTotePackOptions,
  verifyTotePackPurchase,
} from "@/app/actions/realtor-tote-inventory";

export default async function RealtorDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tote_purchase?: string; session_id?: string; tab?: string }>;
}) {
  const query = await searchParams;
  // Layout already guarantees we're a realtor; this read is just for the
  // friendly greeting + brokerage on the page.
  const user = await getAuthenticatedUser();
  const supabase = getServiceClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name, realtor_brokerage")
    .eq("id", user!.id)
    .single();

  // Returning from Stripe Checkout with ?tote_purchase=success — finalize
  // synchronously here so the inventory tile renders the new balance even
  // if the webhook hasn't fired yet. Idempotent: a second call (webhook)
  // returns alreadyFinalized=true.
  if (query.tote_purchase === "success" && query.session_id) {
    await verifyTotePackPurchase(query.session_id).catch((err) => {
      console.warn("[Dashboard] tote_purchase finalize on redirect failed:", err);
    });
  }

  const [inventory, packCatalog] = await Promise.all([
    getRealtorToteInventory(),
    listTotePackOptions(),
  ]);

  const greeting = profile?.first_name ? `Welcome, ${profile.first_name}.` : "Welcome.";
  const more = query.tab === "more" || query.tote_purchase === "success";
  const tab = (on: boolean) =>
    `inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-bold ${on ? "bg-white text-slate-950" : "text-stone-300 hover:bg-slate-800"}`;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
        <div className="mb-12 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black sm:text-4xl">{greeting}</h1>
            {profile?.realtor_brokerage && (
              <p className="mt-1 text-sm text-stone-400">{profile.realtor_brokerage}</p>
            )}
          </div>
          <Link
            href="/realtors/dashboard/settings"
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-stone-300 hover:border-slate-600 sm:px-4 sm:text-sm"
          >
            <Camera className="h-4 w-4" />
            <span className="hidden sm:inline">Your photo</span>
          </Link>
        </div>

        <nav className="mb-8 flex gap-2" aria-label="Dashboard">
          <Link href="/realtors/dashboard" className={tab(!more)} aria-current={!more ? "page" : undefined}>
            Gifts
          </Link>
          <Link href="/realtors/dashboard?tab=more" className={tab(more)} aria-current={more ? "page" : undefined}>
            Tote balance and referrals
          </Link>
        </nav>

        {!more ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <ActionTile icon={Gift} label="Send a gift" description="Pick how many totes and for how long, add a note, and send it to your buyer or seller." href="/realtors/dashboard/gifts/new" primary />
              <ActionTile icon={Package} label="Your gifts" description="See when each gift is scheduled, delivered and picked up." href="/realtors/dashboard/gifts" />
            </div>
            {inventory.balance > 0 && (
              <p className="mt-4 text-sm text-stone-400">
                You have {inventory.balance.toLocaleString()} totes in your balance.{" "}
                <Link href="/realtors/dashboard/gifts/new/inventory" className="font-bold text-yellow-400 hover:underline">
                  Send a gift from your balance
                </Link>
              </p>
            )}

            <div className="mt-12">
              <AnalyticsSection realtorId={user!.id} />
            </div>
            <div className="mt-8">
              <RecentActivitySection realtorId={user!.id} />
            </div>

            <div className="mt-12 rounded-2xl border border-slate-800 bg-slate-900/40 p-8">
              <h2 className="mb-6 text-lg font-bold">How a gift works</h2>
              <ol className="space-y-5">
                <Step n={1} title="You send it" desc="Enter the property ZIP to see the local price, pick how many totes and for how long, add a note and pay." />
                <Step n={2} title="They pick the days" desc="We email them the gift link with your name and note. They confirm with a one-time code and choose drop-off and pickup days." />
                <Step n={3} title="A local tote rental delivers and picks up" desc="The local tote rental business drops the totes off and picks them up. You get an email when it's scheduled and when it's done." />
              </ol>
            </div>
          </>
        ) : (
          <>
            <ToteInventorySection inventory={inventory} packs={packCatalog.packs} custom={packCatalog.custom} />
            <div className="mt-8">
              <ReferralsSection />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ActionTile({
  icon: Icon,
  label,
  description,
  href,
  primary,
  comingSoon,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description: string;
  href: string;
  primary?: boolean;
  comingSoon?: boolean;
}) {
  const className = primary
    ? "group relative flex flex-col gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/5 p-6 transition-all hover:border-yellow-400/60 hover:bg-yellow-400/10"
    : "group relative flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-6 transition-all hover:border-slate-700";

  const body = (
    <>
      <div className="flex items-center gap-3">
        <Icon className={primary ? "h-6 w-6 text-yellow-400" : "h-6 w-6 text-stone-300"} />
        <h3 className="text-lg font-bold">{label}</h3>
        {comingSoon && (
          <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-500">
            Soon
          </span>
        )}
      </div>
      <p className="text-sm leading-relaxed text-stone-400">{description}</p>
    </>
  );

  // While the destination doesn't exist yet (A2), render as a non-clickable
  // tile rather than a dead link.
  if (comingSoon) {
    return <div className={`${className} cursor-not-allowed opacity-70`}>{body}</div>;
  }
  return (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}

function Step({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <li className="flex gap-4">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-yellow-400 text-sm font-bold text-slate-950">
        {n}
      </div>
      <div>
        <p className="font-bold text-white">{title}</p>
        <p className="text-sm text-stone-400">{desc}</p>
      </div>
    </li>
  );
}

