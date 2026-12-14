import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { designerStanding } from "@/lib/server/designer-access";
import { ACCOUNT_ROLE_COLUMNS, isInstaller, isStructureBuilder } from "@/lib/account-home";
import { DESIGNER_ADDON, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";
import { SubscribeButton } from "@/app/dashboard/designer/DesignerOfferActions";
import BuilderJoinForm from "./BuilderJoinForm";

// ═══════════════════════════════════════════════════════════════════════════
// /pro/join — sign up as a shed and coop builder
//
//   1. the account (name, business, email, password, home ZIP)
//   2. the builder subscription in Stripe checkout
//   3. back to the builder dashboard (/dashboard in builder mode)
//
// Signed in already: a builder or installer without the designer goes
// straight to checkout; one who has it goes to their dashboard.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign up as a shed and coop builder | Storage Network",
  description: "A dashboard for shed and coop builders: design with your customer in 3D, send one link with your price, and get booked with your deposit.",
  alternates: { canonical: "/pro/join" },
  robots: { index: false, follow: true },
};

const intro = dollars(designerIntroPriceCents);
const full = dollars(DESIGNER_ADDON.priceCents);
const { months, percentOff } = DESIGNER_ADDON.intro;

const INCLUDED = [
  "The 3D shed and coop designer, unlimited projects",
  "Quote links customers book with your deposit",
  "Materials lists priced at Home Depot, cut lists and build guides",
  "Homeowners near you can send you their designs",
  "Jobs, schedule and Stripe payouts in one dashboard",
];

export default async function BuilderJoinPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { build } = await searchParams;
  const user = await getAuthenticatedUser().catch(() => null);
  let signedIn: "none" | "checkout" | "other" = "none";
  if (user) {
    const [standing, { data: roles }] = await Promise.all([designerStanding(), getServiceClient().from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", user.id).maybeSingle()]);
    if (standing?.access) redirect("/dashboard");
    signedIn = roles && (isInstaller(roles) || isStructureBuilder(roles)) ? "checkout" : "other";
  }

  return (
    <div className={`${legible.className} min-h-screen bg-[#0E1A2B] text-white`}>
      <header className="border-b border-[#2A3D5E] bg-[#13233A] px-4 sm:px-[5vw]">
        <div className="mx-auto flex min-h-14 max-w-[1100px] items-center justify-between gap-4">
          <Link href="/pro" aria-label="Storage Network for builders" className="flex min-h-12 items-center gap-3">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={512} height={196} className="h-9 w-auto sm:h-10" priority />
            <span className="hidden border-l border-[#2A3D5E] pl-3 text-sm font-bold uppercase tracking-wide text-[#FFC42E] sm:block">For builders</span>
          </Link>
          {signedIn === "none" && (
            <Link href="/login?redirect=/pro/join" className="text-sm font-semibold text-[#F4F6F9] underline underline-offset-2">
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-[1100px] gap-8 px-4 py-8 sm:px-[5vw] md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:py-12">
        <section>
          <p className="text-sm font-bold uppercase tracking-wide text-[#FFC42E]">Shed and coop builders</p>
          <h1 className="mt-2 text-[clamp(28px,4vw,44px)] font-extrabold leading-[1.05]">Quote in 3D. Get booked with your deposit.</h1>
          <p className="mt-3 max-w-[46ch] text-lg text-[#DCE4EE]">Two minutes to sign up. Your dashboard opens as soon as you&apos;re in.</p>
          <ul className="mt-6 space-y-2.5">
            {INCLUDED.map((line) => (
              <li key={line} className="flex gap-2.5 text-[#F4F6F9]">
                <Check className="mt-1 h-4 w-4 flex-none text-emerald-400" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-2xl border border-[#FFC42E]/40 bg-[#FFC42E]/[0.06] p-4">
            <p className="text-sm font-bold text-[#FFC42E]">
              New builders: {percentOff}% off your first {months} months
            </p>
            <p className="mt-1">
              <b className="text-3xl font-extrabold">{intro}</b>
              <span className="text-[#C3CEDD]">/month, then {full}/month. Cancel anytime.</span>
            </p>
          </div>
        </section>

        <section className="order-first self-start rounded-3xl border border-[#2A3D5E] bg-[#13233A] p-5 shadow-2xl sm:p-7 md:order-none">
          {signedIn === "checkout" ? (
            <>
              <h2 className="text-xl font-extrabold">One step left</h2>
              <p className="mt-1 text-[#C3CEDD]">Start your builder subscription and your dashboard opens.</p>
              <SubscribeButton label={`Start for ${intro}/month`} className="mt-5" />
            </>
          ) : signedIn === "other" ? (
            <>
              <h2 className="text-xl font-extrabold">You&apos;re signed in with another kind of account</h2>
              <p className="mt-1 text-[#C3CEDD]">Sign out, then sign up here with your business email.</p>
              <Link href="/dashboard" className="mt-5 flex min-h-12 items-center justify-center rounded-xl border-2 border-[#2A3D5E] font-bold hover:bg-[#1B2E4A]">
                Go to my account
              </Link>
            </>
          ) : (
            <BuilderJoinForm buildInvite={build ?? null} intro={intro} />
          )}
        </section>
      </main>
    </div>
  );
}
