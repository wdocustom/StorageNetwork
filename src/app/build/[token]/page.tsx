import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { loadBuildInvite } from "@/lib/server/build-requests";
import { frameStructure } from "@/lib/structures/framing";
import { projectHeadline } from "@/lib/structures/projects";
import { designSummary } from "@/lib/structures/summary";
import { DESIGNER_ADDON, dollars } from "@/lib/structures/designer-offer";

// ═══════════════════════════════════════════════════════════════════════════
// /build/<token> — a homeowner's shed or coop, sent to someone they know who
// builds
//
// The design in 3D, every choice, the homeowner's note, and the invitation:
// join as a shed and coop builder (/pro/join) and the design lands in your projects to price
// and send back. Already an installer: sign in and take it. Opening the page
// marks the invitation viewed. Private to whoever holds the link: never
// indexed.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const invite = await loadBuildInvite(token);
  const kind = invite?.spec.kind === "coop" ? "coop" : "shed";
  const title = invite ? `${invite.homeownerName} wants you to build their ${kind} | Storage Network` : "Build request | Storage Network";
  return { title, robots: { index: false, follow: false }, alternates: { canonical: null } };
}

const WHY = [
  { title: "Made for shed and coop builders", text: "Your account and a dashboard for the business, with your projects, jobs and payouts, in a few minutes." },
  { title: "Price it, send it, get booked", text: "Set your price on this design and send the homeowner a link. They book and pay the deposit through Stripe." },
  { title: "More jobs like this one", text: "Homeowners near you find builders by ZIP and send their designs straight to your projects." },
  {
    title: "The shed and coop designer",
    text: `Framing, 3D views and a priced materials list for every design. ${dollars(DESIGNER_ADDON.priceCents)}/month, ${DESIGNER_ADDON.intro.percentOff}% off your first ${DESIGNER_ADDON.intro.months} months.`,
  },
];

export default async function BuildInvitePage({ params }: Props) {
  const { token } = await params;
  const invite = await loadBuildInvite(token, { markViewed: true });
  if (!invite) notFound();
  const kind = invite.spec.kind === "coop" ? "coop" : "shed";
  const sections = designSummary(invite.spec, frameStructure(invite.spec));
  const join = `/pro/join?build=${invite.token}`;
  const claim = `/build/${invite.token}/claim`;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <main className="mx-auto max-w-[1100px] px-4 py-6 sm:px-[5vw]">
        <p className="text-sm font-semibold text-yellow-300">Storage Network</p>
        <h1 className="mt-1 text-[clamp(26px,3.2vw,38px)] font-extrabold leading-tight">
          {invite.homeownerName} wants you to build their {kind}
        </h1>
        <p className="mt-1 text-slate-200">
          {invite.name}: {projectHeadline(invite.spec)}. Drag to turn it.
        </p>

        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <StructurePreview3D spec={invite.spec} className="h-[clamp(300px,52vh,540px)]" />

          <aside className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            {invite.joined ? (
              <>
                <p className="flex items-center gap-2 font-extrabold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" /> It&apos;s in your projects
                </p>
                <p className="mt-1 text-sm text-slate-300">You joined from this invitation. Open the designer to price it and send it.</p>
                <Link href="/dashboard/designer" className="mt-4 flex min-h-11 items-center justify-center rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 hover:bg-yellow-300">
                  Open my designer
                </Link>
              </>
            ) : (
              <>
                {invite.message && (
                  <blockquote className="mb-4 border-l-2 border-yellow-400 pl-3">
                    <p className="whitespace-pre-line text-[15px] text-white">{invite.message}</p>
                    <footer className="mt-1 text-xs text-slate-400">{invite.homeownerName}</footer>
                  </blockquote>
                )}
                <h2 className="text-lg font-extrabold">Price it on Storage Network</h2>
                <p className="mt-1 text-sm text-slate-300">
                  Join as a builder and this design lands in your projects with {invite.homeownerName}&apos;s details, ready for your price.
                </p>
                <Link href={join} className="mt-4 flex min-h-11 items-center justify-center rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 hover:bg-yellow-300">
                  Join and price it
                </Link>
                <Link href={claim} className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-slate-700 px-4 text-sm font-bold hover:bg-slate-800">
                  I already have an account
                </Link>
              </>
            )}
          </aside>
        </div>

        <section aria-labelledby="choices" className="mt-8">
          <h2 id="choices" className="text-lg font-extrabold">
            Every choice
          </h2>
          <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
            {sections.map((s) => (
              <section key={s.id} aria-labelledby={`b-${s.id}`} className="rounded-xl border border-slate-800 bg-slate-900">
                <h3 id={`b-${s.id}`} className="border-b border-slate-800 px-3 py-2.5 text-[15px] font-bold">
                  {s.title}
                </h3>
                <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
                  {s.rows.map((r, i) => (
                    <div key={i} className="contents">
                      <dt className="text-slate-400">{r.label}</dt>
                      <dd>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </section>

        {!invite.joined && (
          <section aria-labelledby="why" className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 id="why" className="text-lg font-extrabold">
              What Storage Network is
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">
              A network of local builders. Homeowners design what they want and book a builder near them; builders get the job, the plan and a deposit.
            </p>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {WHY.map((w) => (
                <div key={w.title}>
                  <dt className="font-bold text-yellow-300">{w.title}</dt>
                  <dd className="mt-0.5 text-sm text-slate-300">{w.text}</dd>
                </div>
              ))}
            </dl>
            <Link href={join} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-yellow-400 px-5 font-extrabold text-slate-950 hover:bg-yellow-300">
              Join and price it
            </Link>
          </section>
        )}
      </main>
    </div>
  );
}
