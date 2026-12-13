import type { Metadata } from "next";
import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { ldJson } from "@/lib/schema/tote-rentals";
import { INSTALLER_FAQ, PRO_PATH, STRUCTURES_PATH, installerDesignerJsonLd } from "@/lib/schema/structures";
import { DESIGNER_ADDON, DESIGNER_STEPS, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";
import { SAMPLE_SPEC } from "@/lib/structures/sample-project";
import { Questions, primary, secondary } from "@/app/plans/sheds-and-coops/parts";

// ═══════════════════════════════════════════════════════════════════════════
// /pro — the shed and coop designer for Storage Network installers:
// $79/month (50% off the first 3 months), joining the network first if
// need be. This was the installer side of /sheds-and-coops
// (?for=installer redirects here); the DIY side is /plans/sheds-and-coops.
// Kept apart so homeowners shopping for plans never land on a monthly
// price, and installers don't wade through plan cards.
// ═══════════════════════════════════════════════════════════════════════════

const TITLE = "Shed & coop designer for installers: sell in 3D | Storage Network";
const DESCRIPTION = "For Storage Network installers: design sheds and chicken coops with your customer in 3D, send one link with your price, and get booked with your deposit.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ["shed builder software", "chicken coop builder", "shed design software for contractors", "shed builders", "sell sheds online"],
  alternates: { canonical: PRO_PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: PRO_PATH, type: "website", siteName: "Storage Network", locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const full = dollars(DESIGNER_ADDON.priceCents);
const intro = dollars(designerIntroPriceCents);
const { months, percentOff } = DESIGNER_ADDON.intro;

export default function ProPage() {
  return (
    <div className={`${legible.className} min-h-screen bg-slate-950 text-white`}>
      {installerDesignerJsonLd().map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(schema) }} />
      ))}
      <header className="bg-slate-900 px-4 pt-4 sm:px-[5vw]">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4">
          <Link href="/" className="font-extrabold text-white">
            Storage Network
          </Link>
          <Link href="/dashboard/designer" className="text-sm font-semibold text-slate-100 underline underline-offset-2">
            Installer sign in
          </Link>
        </div>
      </header>
      <main>
        <section className="bg-slate-900 px-4 pb-10 pt-6 sm:px-[5vw] lg:pb-14">
          <div className="mx-auto grid max-w-[1200px] items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <p className="text-sm font-bold uppercase tracking-wide text-yellow-300">For installers</p>
              <h1 className="mt-3 max-w-[18ch] text-[clamp(32px,5vw,56px)] font-extrabold leading-[1.03] text-white">Sell sheds and coops with a design your customer can turn in 3D</h1>
              <p className="mt-4 max-w-[48ch] text-lg text-slate-100">For Storage Network installers. Design it together, send one link with your price, and get booked with your deposit.</p>
              <p className="mt-4 text-white">
                <b className="text-2xl font-extrabold">{intro}/month</b> for your first {months} months, then {full}/month.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/join?next=designer" className={primary}>
                  Join the installer network
                </Link>
                <Link href="/dashboard/designer" className={secondary}>
                  I&apos;m already an installer
                </Link>
              </div>
            </div>
            <figure>
              <StructurePreview3D spec={SAMPLE_SPEC} className="h-[clamp(280px,48vh,500px)] ring-1 ring-white/10" />
              <figcaption className="mt-2 text-center text-sm text-slate-200">The sample coop an installer sends. Drag to turn it.</figcaption>
            </figure>
          </div>
        </section>

        <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="how-pro">
          <div className="mx-auto max-w-[1200px]">
            <h2 id="how-pro" className="text-2xl font-extrabold text-white sm:text-3xl">
              From first visit to booked
            </h2>
            <ol className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
              {DESIGNER_STEPS.map((s, i) => (
                <li key={s.title} className="border-t-4 border-yellow-400/70 pt-3">
                  <span aria-hidden className="text-sm font-bold text-yellow-300">
                    Step {i + 1}
                  </span>
                  <b className="mt-0.5 block text-lg font-extrabold text-white">{s.title}</b>
                  <p className="mt-1 text-slate-200">{s.text}</p>
                </li>
              ))}
            </ol>
            <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className={`${secondary} mt-8`}>
              See what your customer gets <ExternalLink className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </section>

        <section className="bg-slate-900 px-4 py-12 sm:px-[5vw]" aria-labelledby="network-pro">
          <div className="mx-auto grid max-w-[1200px] gap-8 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div>
              <h2 id="network-pro" className="text-2xl font-extrabold text-white sm:text-3xl">
                For Storage Network installers
              </h2>
              <p className="mt-2 max-w-[56ch] text-slate-200">
                The designer is an add-on for installers in the Storage Network installer network. Signing up for it means joining the network, if you haven&apos;t already. Designer jobs run through
                your installer account like your other jobs:
              </p>
              <ul className="mt-3 max-w-[56ch] list-disc space-y-1.5 pl-5 text-slate-100">
                <li>Customers book and pay your deposit through Storage Network.</li>
                <li>With Stripe connected, deposits go to your account, less the same 3% platform fee as bookings from your own link.</li>
                <li>The job shows up in your jobs and schedule, with the customer&apos;s details.</li>
                <li>You get an installer page and booking link customers can find.</li>
              </ul>
            </div>
            <div className="self-start rounded-2xl border-2 border-yellow-400/60 bg-slate-950 p-6">
              <p className="font-bold text-yellow-300">
                New installers: {percentOff}% off your first {months} months
              </p>
              <p className="mt-1 text-4xl font-extrabold text-white">
                {intro}
                <span className="text-lg font-semibold text-slate-300">/month</span>
              </p>
              <p className="text-slate-200">Then {full}/month. Cancel anytime.</p>
              <ul className="mt-4 space-y-2 text-slate-100">
                {["Unlimited designs and projects", "A link for each customer, with your price and deposit", "Materials lists priced at Home Depot", "Bookings and deposits through your account"].map((line) => (
                  <li key={line} className="flex gap-2">
                    <Check className="mt-1 h-4 w-4 flex-none text-emerald-400" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
              <Link href="/join?next=designer" className={`${primary} mt-5 w-full`}>
                Join the installer network
              </Link>
              <Link href="/dashboard/designer" className="mt-3 block text-center font-semibold text-yellow-300 underline underline-offset-2">
                Already an installer? Add the designer
              </Link>
            </div>
          </div>
        </section>

        <Questions faq={INSTALLER_FAQ} />
      </main>
      <footer className="border-t border-slate-800 px-4 py-8 text-sm text-slate-300 sm:px-[5vw]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap gap-x-6 gap-y-2">
          <span>Storage Network</span>
          <Link href={STRUCTURES_PATH} className="hover:underline">
            DIY shed and coop plans
          </Link>
          <Link href="/legal/terms" className="hover:underline">
            Terms
          </Link>
          <Link href="/legal/privacy" className="hover:underline">
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  );
}
