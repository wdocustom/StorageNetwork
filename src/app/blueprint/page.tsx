import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { formatCents } from "@/lib/tote-business";
import { BLUEPRINT, BLUEPRINT_OFFER, BLUEPRINT_PRICE_CENTS, BLUEPRINT_STEPS, STARTING_RANK, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";
import Pyramid from "@/components/tote-blueprint/Pyramid";
import BuyBlueprint from "./BuyBlueprint";

// ═══════════════════════════════════════════════════════════════════════════
// /blueprint — the Business Blueprint on its own, for anyone starting a tote
// rental business (no need to join the network). The hero sells the game:
// a pyramid of totes and a ladder of ranks. Then what's in a step, the rank
// ladder in full, the free offer for businesses, and three answers.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

const price = formatCents(BLUEPRINT_PRICE_CENTS);

export const metadata: Metadata = {
  title: "The Business Blueprint: start a tote rental business | Storage Network",
  description: `An interactive playbook for starting and growing a moving tote rental business: ${BLUEPRINT.length} levels, ${BLUEPRINT_STEPS.length} steps, and local resources for your city and state. ${price}, one time.`,
  alternates: { canonical: "/blueprint" },
};

const h2 = "text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]";

const FAQ: [string, string][] = [
  ["Do I need to join Storage Network?", "No. The Blueprint is yours on its own. If you start your business with us later, your progress comes with you and steps start checking themselves off."],
  ["Is it a subscription?", `No. ${price} once, and it's yours to keep.`],
  ["Is this legal or tax advice?", "No. It's a practical playbook with links to official sources. Check the details for your state with a professional."],
];

export default async function BlueprintSalesPage() {
  const user = await getAuthenticatedUser().catch(() => null);
  let owned = false;
  if (user) {
    const { data } = await getServiceClient().from("tote_blueprints").select("user_id").eq("user_id", user.id).maybeSingle();
    owned = !!data;
  }
  const freeForBiz = blueprintFreeForBusinesses();

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      <style>{`
        @keyframes bpDrop { from { transform: translateY(-60px); opacity: 0 } 70% { opacity: 1 } to { transform: translateY(0); opacity: 1 } }
        .bp-drop { animation: bpDrop .55s cubic-bezier(.3,1.4,.6,1) both; transform-box: fill-box; }
        @media (prefers-reduced-motion: reduce) { .bp-drop { animation: none } }
      `}</style>

      {/* ── Hero: the game ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:pb-24">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/rentals" aria-label="Storage Network for tote rental businesses">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto sm:h-12" />
            </Link>
            {!user && (
              <Link href="/login?redirect=/blueprint" className="text-lg font-semibold text-[#C3CEDD] hover:text-white">
                Sign in
              </Link>
            )}
          </nav>

          <div className="mt-12 grid gap-12 lg:mt-16 lg:grid-cols-[1.1fr_1fr] lg:items-center">
            <div>
              <p className="text-xl font-bold text-[#FFC42E]">The Business Blueprint</p>
              <h1 className="mt-3 text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-[64px]">Start a tote rental business. Level up from there.</h1>
              <p className="mt-4 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                {BLUEPRINT.length} levels and {BLUEPRINT_STEPS.length} steps, from your LLC to your first driver, with links to the offices and businesses in your
                own city.
              </p>
              <div className="mt-8 max-w-md">
                <p className="mb-4 flex items-baseline gap-3">
                  <span className="text-[56px] font-extrabold leading-none tabular-nums">{price}</span>
                  <span className="text-lg font-semibold text-[#C3CEDD]">one time</span>
                </p>
                <BuyBlueprint signedIn={!!user} owned={owned} price={price} />
              </div>
            </div>

            <figure className="rounded-2xl border border-[#2A3D5E] bg-[#0A1422] p-6 sm:p-8">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#7F90AA]">Your rank</p>
                  <p className="text-3xl font-black text-[#FFC42E]">{BLUEPRINT[5].rank}</p>
                </div>
                <p className="text-right font-bold tabular-nums text-[#C3CEDD]">2,800 XP</p>
              </div>
              <div className="mt-6">
                <Pyramid filled={28} lid="#FFC42E" newest={27} />
              </div>
              <figcaption className="mt-3 text-center text-[#C3CEDD]">Every step you finish stacks a tote.</figcaption>
            </figure>
          </div>
        </div>
      </header>

      <main>
        {/* ── What's in a step ── */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1fr_1.1fr] lg:items-center" aria-labelledby="step">
          <div>
            <h2 id="step" className={h2}>
              Every step tells you why, how, and where.
            </h2>
            <p className="mt-3 max-w-xl text-xl leading-relaxed text-[#3F5068]">
              Tell it your city and state once. Each step links to your state&apos;s filing offices and the apartments, realtors and colleges near you.
            </p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-[0_24px_48px_-16px_rgba(14,26,43,0.3)] ring-1 ring-[#DCE3EC] sm:p-6" aria-label="Example step">
            <p className="text-sm font-semibold text-[#56657B]">Level 9: Realtors and property managers</p>
            <p className="mt-1 text-2xl font-extrabold">List 20 people who see moves first</p>
            <p className="mt-2 text-lg text-[#3F5068]">Agents, leasing offices and property managers know about moves weeks ahead.</p>
            <ul className="mt-4 flex flex-wrap gap-2" aria-hidden>
              {["Apartment complexes in Omaha", "Property managers in Omaha", "Real estate offices in Omaha"].map((l) => (
                <li key={l} className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9D3E0] px-3 py-2 font-semibold">
                  <MapPin className="h-4 w-4 text-[#0E1A2B]" /> {l}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── The rank ladder (a real sequence) ── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="ranks">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <h2 id="ranks" className={h2}>
              From {STARTING_RANK} to {BLUEPRINT[BLUEPRINT.length - 1].rank}.
            </h2>
            <p className="mt-3 max-w-xl text-xl text-[#C3CEDD]">Finish a level, earn the rank.</p>
            <ol className="mt-10 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {BLUEPRINT.map((l, i) => (
                <li key={l.id} className="flex items-start gap-4 border-b border-[#2A3D5E] py-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#15243A] font-extrabold tabular-nums text-[#FFC42E]" aria-hidden>
                    {i + 1}
                  </span>
                  <span>
                    <span className="block text-xl font-extrabold">{l.rank}</span>
                    <span className="block text-[#C3CEDD]">{l.title}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Free for businesses ── */}
        {freeForBiz && (
          <section className="mx-auto max-w-6xl px-4 pt-16 sm:pt-24" aria-labelledby="free">
            <div className="flex flex-col gap-5 rounded-2xl bg-[#FFC42E] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div>
                <h2 id="free" className="text-2xl font-extrabold sm:text-3xl">
                  Free when you start your business with us
                </h2>
                <p className="mt-1 text-lg">{BLUEPRINT_OFFER} Plus the booking site and payments to run your business.</p>
              </div>
              {/* Straight to signup: "See how it works" only looped back to /rentals, where most people came from */}
              <Link
                href="/rentals/join"
                className="inline-flex min-h-14 shrink-0 items-center justify-center rounded-xl bg-[#0E1A2B] px-6 text-lg font-extrabold text-white hover:bg-[#1C2B40] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30"
              >
                Start my business
              </Link>
            </div>
          </section>
        )}

        {/* ── Questions ── */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:py-24" aria-labelledby="faq">
          <h2 id="faq" className="text-[28px] font-extrabold leading-tight">
            Quick answers
          </h2>
          <div className="mt-6 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/50">
                  {q}
                  <span className="text-2xl font-normal text-[#56657B] transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="pb-5 text-lg leading-relaxed text-[#3F5068]">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
