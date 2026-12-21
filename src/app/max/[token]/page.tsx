import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clientPage } from "@/lib/server/max-handoffs";
import ClientHandoffs from "./ClientHandoffs";

// /max/<token> — an outside client's MAX Marketing page: the people our
// finder talked with and handed to them, and what it did this week. The
// private link is the key (no account). Not indexed.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your MAX Marketing leads", robots: { index: false, follow: false } };

export default async function MaxClientPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await clientPage(token);
  if (!page) notFound();
  const open = page.handoffs.filter((h) => h.status === "new" || h.status === "contacted").length;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" className="h-9 w-auto" />
        <h1 className="mt-8 text-3xl font-extrabold tracking-tight">{page.name}</h1>
        <p className="mt-1 text-slate-400">MAX Marketing{page.active ? "" : " is paused. Leads below stay here."}</p>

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

        <h2 className="mt-10 text-xl font-extrabold">
          Ready to book <span className="text-yellow-400">{open}</span>
        </h2>
        <p className="mt-1 text-sm text-slate-400">People we talked with who want totes. Reach out the way they asked, then mark what happened so we know what's working.</p>
        <ClientHandoffs token={token} handoffs={page.handoffs} />

        <p className="mt-10 text-sm text-slate-500">Keep this link private: anyone with it can see these leads. Questions? Reply to any lead email.</p>
      </main>
    </div>
  );
}
