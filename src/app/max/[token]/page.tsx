import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { clientPage } from "@/lib/server/max-handoffs";
import ClientHandoffs from "./ClientHandoffs";
import { ManageBillingButton, StartButton } from "./ClientBilling";
import MoveUp from "./MoveUp";
import PlanBillView from "@/components/rentals/PlanBillView";
import { clientBill } from "@/lib/server/max-handoffs";
import { movedUpUrl, moveUpQuote } from "@/lib/server/max-move-up";
import { MAX_CLIENT_INTRO_LABEL, MAX_CLIENT_PRICE_LABEL, clientBillingState, maxClientIntroEligible } from "@/lib/max-clients";

// /max/<token> — an outside client's Leads Only page: the people our
// finder talked with and handed to them, and what it did this week. The
// private link is the key (no account). Not indexed.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your leads", robots: { index: false, follow: false } };

export default async function MaxClientPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ started?: string }> }) {
  const { token } = await params;
  const { started } = await searchParams;
  const page = await clientPage(token);
  if (!page) {
    // Switched to MAX with Marketing: on to their account or dashboard
    const next = await movedUpUrl(token);
    if (next) redirect(next);
    notFound();
  }
  const [price, bill] = await Promise.all([moveUpQuote(token), clientBill(token)]);
  const open = page.handoffs.filter((h) => h.status === "new" || h.status === "contacted").length;
  const billing = clientBillingState(page.status, page.comped);
  const justStarted = started === "1" && !billing.on;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" className="h-9 w-auto" />
        <h1 className="mt-8 text-3xl font-extrabold tracking-tight">{page.name}</h1>
        <p className="mt-1 text-slate-400">
          Leads Only
          {billing.on ? " plan. No booking site or dashboard." : page.comped ? " is paused. Your leads stay here." : billing.needsPayment && page.status !== "none" ? " is off. Your leads stay here." : ""}
        </p>

        {justStarted ? (
          <p className="mt-6 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-emerald-200" role="status">
            Payment received. You&apos;re switched on within a minute, and we start looking in your area on the next run. Refresh to see it.
          </p>
        ) : page.status === "past_due" && !page.comped ? (
          <div className="mt-6 rounded-2xl border border-red-400/40 bg-red-400/10 p-4">
            <p className="font-bold text-red-200">Your last payment didn&apos;t go through, so we&apos;ve paused finding new customers.</p>
            <p className="mt-1 text-sm text-red-200/80">
              Update your card to pick back up: <ManageBillingButton token={token} label="Update card" />
            </p>
          </div>
        ) : billing.needsPayment ? (
          <section className="mt-6 rounded-2xl border border-yellow-400/40 bg-slate-900/80 p-5 sm:p-6">
            <h2 className="text-2xl font-extrabold">Get customers who are ready to book</h2>
            <ul className="mt-3 space-y-2 text-slate-300">
              <li>We find people near you who are about to move, renovate or clear out a home, plus places that can send you customers.</li>
              <li>We talk with them, answer their questions, and figure out how many totes they need.</li>
              <li>When they&apos;re ready, we send them to you: name, how to reach them, move date, tote count and what matters to them.</li>
            </ul>
            <p className="mt-4 text-slate-400">
              {MAX_CLIENT_PRICE_LABEL}
              {maxClientIntroEligible(page.status) ? <span className="font-bold text-yellow-300">, {MAX_CLIENT_INTRO_LABEL}</span> : null}. Cancel anytime.
            </p>
            <div className="mt-4">
              <StartButton token={token} intro={maxClientIntroEligible(page.status)} />
            </div>
          </section>
        ) : null}

        <dl className="mt-6 grid grid-cols-3 gap-2">
          {[
            [page.week.found, "people found this week"],
            [page.week.reached, "we talked with"],
            [page.week.handedOff, "handed to you"],
          ].map(([n, label]) => (
            <div key={label as string} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
              <dt className="sr-only">{label}</dt>
              <dd>
                <span className="block text-2xl font-black text-yellow-400">{n}</span>
                <span className="block text-xs text-slate-400">{label}</span>
              </dd>
            </div>
          ))}
        </dl>

        {price && <MoveUp token={token} price={price} name={page.name} now={Math.floor(Date.now() / 1000)} />}

        <h2 className="mt-10 text-xl font-extrabold">
          Ready to book <span className="text-yellow-400">{open}</span>
        </h2>
        <p className="mt-1 text-sm text-slate-400">People we talked with who want totes. Reach out the way they asked, then mark what happened so we know what's working.</p>
        <ClientHandoffs token={token} handoffs={page.handoffs} />

        {billing.on && bill && (
          <section className="mt-10 rounded-2xl border border-slate-800 bg-slate-900/60 p-4" aria-labelledby="bill-h">
            <h2 id="bill-h" className="mb-2 text-xl font-extrabold">Your billing</h2>
            <PlanBillView bill={bill} offer={false} />
          </section>
        )}

        <p className="mt-10 text-sm text-slate-500">
          Keep this link private: anyone with it can see these leads. Questions? Reply to any lead email.
          {!page.comped && page.hasBilling && (
            <>
              {" "}
              Leads Only, {MAX_CLIENT_PRICE_LABEL}: <ManageBillingButton token={token} />
            </>
          )}
        </p>
      </main>
    </div>
  );
}
