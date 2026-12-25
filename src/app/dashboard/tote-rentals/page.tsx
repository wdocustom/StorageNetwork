// ═══════════════════════════════════════════════════════════════════════════
// Installer → Tote Rentals
//
// Tote rentals are an add-on for installers (INSTALLER_TOTE_PRICE_CENTS).
// Like any rental business they set up and preview free; going live starts
// billing. Set up → straight to the tote rental dashboard. Not yet → the pitch.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";

import { legible } from "@/app/fonts/legible";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import {
  INSTALLER_TOTE_PRICE_CENTS,
  MAX_FIRST_MONTH_PERCENT_OFF,
  MAX_MARKETING_MONTHLY_CENTS,
  STARTER_PACKAGES,
  TOTE_BUSINESS_PLANS,
  formatCents,
  storefrontUrl,
} from "@/lib/tote-business";
import PageHeader from "@/components/dashboard/PageHeader";
import { UnlockToteRentals } from "./UnlockToteRentals";

const HOME = STARTER_PACKAGES[1];
const STEPS = [
  { title: "Set up free", body: "One tap. Your name, service area and starter packages are filled in for you." },
  { title: "Make it yours", body: "Add your logo, check your prices and preview your booking site." },
  { title: "Go live", body: "Start your plan and customers can book and pay online." },
];

export default async function ToteRentalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  // Came for MAX with Marketing: its checkout opens after setup
  const max = (await searchParams).plan === "max";

  const db = getServiceClient();
  const [{ data: biz }, { data: profile }] = await Promise.all([
    db.from("tote_businesses").select("subscription_status").eq("owner_id", user.id).maybeSingle(),
    db.from("profiles").select("service_zip").eq("id", user.id).maybeSingle(),
  ]);
  // Already set up (previewing or live): the button is a shortcut to it.
  if (biz) redirect(max ? "/rentals/dashboard?max=monthly" : "/rentals/dashboard");

  const hasArea = Boolean(profile?.service_zip);
  const rate = formatCents(INSTALLER_TOTE_PRICE_CENTS);

  return (
    <div className={`${legible.className} min-h-screen bg-slate-950 text-white`}>
      <PageHeader title="Tote rentals" back="/dashboard/more" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <section className="rounded-3xl bg-[#0E1A2B] p-6 ring-1 ring-white/10 sm:p-10">
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">Rent moving totes with the vehicle you already drive.</h1>
          <p className="mt-3 max-w-xl text-lg text-slate-300">
            People unpacking into a new garage are your next rack customers. Rent them the totes first.
          </p>

          <div className="mt-7 flex flex-wrap items-end gap-x-2 gap-y-1">
            <span className="text-6xl font-bold leading-none text-[#FFC42E]">{rate}</span>
            <span className="pb-1 text-lg text-slate-300">
              /month installer rate <s className="text-slate-500">{formatCents(TOTE_BUSINESS_PLANS.own_brand.priceCents)}</s>
            </span>
          </div>
          <p className="mt-3 text-base text-slate-200">
            One {HOME.tote_count}-tote, one-week rental at our starter price brings in {formatCents(HOME.pricing_tiers[0].price_cents)}. You set your own prices.
          </p>

          <div className="mt-6">
            {hasArea ? (
              <>
                <UnlockToteRentals ready max={max} />
                <p className="mt-3 text-sm text-slate-300">No card needed. Billing starts when you go live. Cancel any time.</p>
              </>
            ) : (
              <>
                <Link href="/dashboard/profile#service-area" className="inline-flex w-full items-center justify-center rounded-xl bg-[#FFC42E] px-6 py-4 text-base font-bold text-[#0E1A2B] hover:bg-[#ffd25c] sm:w-auto">
                  Set your service area first
                </Link>
                <p className="mt-3 text-sm text-slate-300">We use it to fill in your booking site. Then come back here to finish.</p>
              </>
            )}
          </div>

          <ol className="mt-9 grid gap-5 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <p className="font-bold">
                  <span className="text-[#FFC42E]">{i + 1}.</span> {s.title}
                </p>
                <p className="mt-1 text-sm text-slate-300">{s.body}</p>
              </li>
            ))}
          </ol>

          <ul className="mt-8 space-y-3 border-t border-white/10 pt-7 text-base">
            {[
              "Your own booking site with online booking and payments",
              "Realtor gift jobs in your area once you're live",
              "Calendar, tote tracking, reviews and a sales list in one dashboard",
            ].map((line) => (
              <li key={line} className="flex gap-3">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC42E]" aria-hidden />
                <span className="text-slate-100">{line}</span>
              </li>
            ))}
          </ul>
          <a href={storefrontUrl("demo-totes")} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-1.5 font-semibold text-[#FFC42E] underline underline-offset-4">
            See a sample booking site <ExternalLink className="h-4 w-4" aria-hidden />
          </a>

          <div className="mt-8 rounded-2xl bg-white/5 p-5">
            <p className="font-bold">Want us to find the customers too?</p>
            <p className="mt-1 text-sm text-slate-300">
              MAX with Marketing is {formatCents(MAX_MARKETING_MONTHLY_CENTS)}/month with your {rate} plan included, and your first month is{" "}
              {formatCents((MAX_MARKETING_MONTHLY_CENTS * (100 - MAX_FIRST_MONTH_PERCENT_OFF)) / 100)}. You can pick it when you go live, or add it later.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
