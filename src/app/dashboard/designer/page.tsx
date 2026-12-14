import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ExternalLink } from "lucide-react";
import PageHeader from "@/components/dashboard/PageHeader";
import { getServiceClient } from "@/lib/supabase-server";
import { designerStanding } from "@/lib/server/designer-access";
import { designsSentTo } from "@/lib/server/build-requests";
import { ACCOUNT_ROLE_COLUMNS, isInstaller, isStructureBuilder } from "@/lib/account-home";
import DesignerOffer from "./DesignerOffer";
import { ManageBillingButton } from "./DesignerOfferActions";

// ═══════════════════════════════════════════════════════════════════════════
// /dashboard/designer — the shed and coop designer add-on
//
// Not on yet: the offer. A live 3D coop, what the installer sends and what
// the customer gets (a sample page), the price, and what being part of the
// Storage Network installer network means for these jobs. One button to
// Stripe checkout.
// On: how they have it, open the designer, their projects, billing.
// ═══════════════════════════════════════════════════════════════════════════

export const metadata = { title: "Shed and coop designer | Storage Network" };
export const dynamic = "force-dynamic";


export default async function DesignerAddonPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const standing = await designerStanding();
  if (!standing) redirect("/login?redirect=/dashboard/designer");
  const { billing, sent } = await searchParams;
  const db = getServiceClient();
  const { data: p } = await db.from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", standing.userId).maybeSingle();
  const member = !!p && (isInstaller(p) || isStructureBuilder(p));

  if (standing.access) {
    const { count } = await db.from("structure_projects").select("id", { count: "exact", head: true }).eq("installer_id", standing.userId).is("archived_at", null);
    const how =
      standing.via === "subscription"
        ? standing.status === "past_due"
          ? "Your last payment didn't go through. Stripe will try again; update your card to keep the designer."
          : "On your subscription. Cancel anytime from billing."
        : standing.via === "comp"
          ? "Turned on for your account by Storage Network."
          : "On for admins.";
    return (
      <div className="min-h-screen bg-slate-950 text-white">
        <PageHeader title="Shed and coop designer" back="/dashboard" />
        <main className="px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {sent === "1" && (
              <p className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> The homeowner&apos;s design is in your projects. Open the designer to price it and send it.
              </p>
            )}
            {billing === "success" && (
              <p className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> You&apos;re in. The designer is on for your account.
              </p>
            )}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-xl font-extrabold">The designer is on</h2>
              <p className="mt-1 text-sm text-stone-300">{how}</p>
              <p className="mt-3 text-sm text-stone-300">
                {count ?? 0} saved {count === 1 ? "project" : "projects"}.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/plans/structures" className="inline-flex min-h-11 items-center rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 hover:bg-yellow-300">
                  Open the designer
                </Link>
                <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-4 text-sm font-bold hover:bg-slate-800">
                  Sample customer page <ExternalLink className="h-4 w-4" />
                </a>
                {standing.via === "subscription" && <ManageBillingButton />}
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  return <DesignerOffer introEligible={standing.introEligible} member={member} waiting={member ? await designsSentTo(standing.userId, db).catch(() => 0) : 0} />;
}
