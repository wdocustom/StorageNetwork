// ═══════════════════════════════════════════════════════════════════════════
// Installer → Tote Rentals
//
// Tote rentals are a paid add-on for installers ($59/mo, the installer
// rate). Paid → straight to the tote rental dashboard, where realtor gift
// jobs live beside their own rental bookings. Not paid → the unlock pitch.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";

import { legible } from "@/app/fonts/legible";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { calcInstallerPayoutCents } from "@/lib/realtor-fulfillment-payout";
import PageHeader from "@/components/dashboard/PageHeader";
import { UnlockToteRentals } from "./UnlockToteRentals";

const PAID = ["active", "trialing", "past_due"];

export default async function ToteRentalsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const db = getServiceClient();
  const [{ data: biz }, { data: profile }] = await Promise.all([
    db.from("tote_businesses").select("subscription_status").eq("owner_id", user.id).maybeSingle(),
    db.from("profiles").select("service_zip").eq("id", user.id).maybeSingle(),
  ]);
  if (biz && PAID.includes(biz.subscription_status as string)) redirect("/rentals/dashboard?tab=gifts");

  const hasArea = Boolean(profile?.service_zip);
  const examplePayout = Math.round(calcInstallerPayoutCents(10) / 100);

  return (
    <div className={`${legible.className} min-h-screen bg-slate-950 text-white`}>
      <PageHeader title="Tote rentals" back="/dashboard/more" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <section className="rounded-3xl bg-[#0E1A2B] p-6 ring-1 ring-white/10 sm:p-10">
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
            Run a tote rental business with the vehicle you already drive.
          </h1>
          <p className="mt-3 max-w-xl text-lg text-slate-300">
            Your own booking site, plus realtor closing-gift jobs sent your way.
          </p>

          <div className="mt-8 flex items-end gap-2">
            <span className="text-6xl font-bold leading-none text-[#FFC42E]">$59</span>
            <span className="pb-1 text-lg text-slate-300">/month installer rate</span>
          </div>

          <ul className="mt-6 space-y-3 text-base">
            {[
              "Your own tote rental site with online booking and payments",
              `Realtor gift jobs in your area, about $${examplePayout} for a 10-tote job`,
              "Calendar, tote tracking, reviews and a sales list in one dashboard",
            ].map((line) => (
              <li key={line} className="flex gap-3">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC42E]" aria-hidden />
                <span className="text-slate-100">{line}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            <UnlockToteRentals ready={hasArea} />
            {hasArea ? (
              <p className="mt-3 text-sm text-slate-400">Cancel anytime. Your service area carries over.</p>
            ) : (
              <p className="mt-3 text-sm text-slate-300">
                Set your{" "}
                <Link href="/dashboard/profile#service-area" className="font-semibold text-[#FFC42E] underline underline-offset-2">
                  service area
                </Link>{" "}
                first so we know where to send jobs.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
