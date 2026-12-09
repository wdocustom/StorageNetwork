import type { Metadata } from "next";
import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { ldJson } from "@/lib/schema/tote-rentals";
import { HOMEOWNER_FAQ, INSTALLER_FAQ, STRUCTURES_PATH, structuresJsonLd, type Faq } from "@/lib/schema/structures";
import { DESIGN_UNLOCK_INCLUDES, DESIGN_UNLOCK_PRICE } from "@/lib/structures/design-unlock";
import { DESIGNER_ADDON, DESIGNER_STEPS, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";
import Audience from "./Audience";

// ═══════════════════════════════════════════════════════════════════════════
// /sheds-and-coops — the shed and coop designer, for two people:
//   homeowners: design in 3D for free; $29 per design to share it or
//     download the PDF (the paywall is in the designer itself);
//   installers: the $79/month designer, for Storage Network installers
//     (50% off the first 3 months), joining the network first if need be.
// One page with a switch (?for=installer opens the installer side).
// ═══════════════════════════════════════════════════════════════════════════

const TITLE = "Shed and chicken coop designer, free in 3D | Storage Network";
const DESCRIPTION = `Design a shed or chicken coop in 3D for free. Every stud and rafter is drawn as you go and the materials are priced. ${DESIGN_UNLOCK_PRICE} to share a design or download its PDF.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: STRUCTURES_PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: STRUCTURES_PATH, type: "website", siteName: "Storage Network", locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const full = dollars(DESIGNER_ADDON.priceCents);
const intro = dollars(designerIntroPriceCents);
const { months, percentOff } = DESIGNER_ADDON.intro;

const HOMEOWNER_STEPS = [
  { title: "Start from a size", text: "Garden sheds from 8 × 10 to a 12 × 16 workshop, coops for 4 to 20 hens. Or say how many birds and the coop sizes itself." },
  { title: "Make it yours", text: "Gable, saltbox, gambrel or lean-to roof. Doors, windows, a loft, a ramp, siding and colors. Change anything, any time, and undo it." },
  { title: "See what it takes", text: "Switch to the framing view to see every stud, header and rafter. The materials list counts each one and prices it at Home Depot." },
];

const FREE = ["Design as many sheds and coops as you like", "Turn it in 3D, see the framing and the floor plan", "The materials total as you design", "No account needed"];

const primary = "inline-flex min-h-12 items-center justify-center rounded-xl bg-blue-700 px-6 text-base font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const secondary = "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-stone-800 px-5 text-base font-bold text-stone-900 hover:bg-white/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

function Steps({ steps }: { steps: { title: string; text: string }[] }) {
  return (
    <ol className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
      {steps.map((s, i) => (
        <li key={s.title} className="border-t-4 border-[#c9a36a] pt-3">
          <span aria-hidden className="text-sm font-bold text-[#8a6a3a]">
            Step {i + 1}
          </span>
          <b className="mt-0.5 block text-lg font-extrabold text-stone-900">{s.title}</b>
          <p className="mt-1 text-stone-700">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Questions({ faq }: { faq: Faq[] }) {
  return (
    <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="faq-heading">
      <div className="mx-auto max-w-[1200px]">
      <div className="max-w-[760px]">
      <h2 id="faq-heading" className="text-2xl font-extrabold text-stone-900">
        Questions
      </h2>
      <div className="mt-4 divide-y divide-stone-200 border-y border-stone-200">
        {faq.map((f) => (
          <details key={f.q} className="group py-1">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 text-[17px] font-bold text-stone-900 [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden className="text-2xl font-normal leading-none text-stone-500 transition-transform group-open:rotate-45 motion-reduce:transition-none">
                +
              </span>
            </summary>
            <p className="pb-4 text-stone-700">{f.a}</p>
          </details>
        ))}
      </div>
      </div>
      </div>
    </section>
  );
}

const homeownerHero = (
  <>
    <h1 className="mt-6 max-w-[16ch] text-[clamp(34px,5.4vw,60px)] font-extrabold leading-[1.02] text-stone-900">Design your shed or chicken coop in 3D, free</h1>
    <p className="mt-4 max-w-[46ch] text-lg text-stone-800">
      Pick the size, the roof and where the doors go. The frame is drawn board by board as you change it, and the materials are priced as you go.
    </p>
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Link href="/plans/structures" className={primary}>
        Start designing
      </Link>
      <span className="text-sm text-stone-700">No account needed</span>
    </div>
  </>
);

const installerHero = (
  <>
    <h1 className="mt-6 max-w-[18ch] text-[clamp(32px,5vw,56px)] font-extrabold leading-[1.03] text-stone-900">Sell sheds and coops with a design your customer can turn in 3D</h1>
    <p className="mt-4 max-w-[48ch] text-lg text-stone-800">
      For Storage Network installers. Design it together, send one link with your price, and get booked with your deposit.
    </p>
    <p className="mt-4 text-stone-900">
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
  </>
);

const homeownerBody = (
  <>
    <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="how-home">
      <div className="mx-auto max-w-[1200px]">
      <h2 id="how-home" className="text-2xl font-extrabold text-stone-900 sm:text-3xl">
        How it works
      </h2>
      <Steps steps={HOMEOWNER_STEPS} />
    </div>
    </section>

    <section className="bg-white px-4 py-12 sm:px-[5vw]" aria-labelledby="price-home">
      <div className="mx-auto max-w-[1200px]">
        <h2 id="price-home" className="max-w-[30ch] text-2xl font-extrabold text-stone-900 sm:text-3xl">
          Free to design. {DESIGN_UNLOCK_PRICE} when you&apos;re ready to take it with you.
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-[#fbfaf7] p-6">
            <p className="text-lg font-extrabold text-stone-900">Free</p>
            <ul className="mt-3 space-y-2 text-stone-800">
              {FREE.map((line) => (
                <li key={line} className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 flex-none text-emerald-600" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border-2 border-stone-900 bg-white p-6">
            <p className="text-lg font-extrabold text-stone-900">
              {DESIGN_UNLOCK_PRICE} <span className="text-base font-semibold text-stone-600">per design, once</span>
            </p>
            <ul className="mt-3 space-y-2 text-stone-800">
              {DESIGN_UNLOCK_INCLUDES.map((line) => (
                <li key={line} className="flex gap-2">
                  <Check className="mt-1 h-4 w-4 flex-none text-emerald-600" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-stone-600">Press Share or PDF in the designer when the design is ready.</p>
          </div>
        </div>
        <Link href="/plans/structures" className={`${primary} mt-6`}>
          Start designing
        </Link>
      </div>
    </section>

    <section className="px-4 pt-12 sm:px-[5vw]" aria-labelledby="built-home">
      <div className="mx-auto max-w-[1200px]">
      <h2 id="built-home" className="text-2xl font-extrabold text-stone-900">
        Rather have it built?
      </h2>
      <p className="mt-2 max-w-[62ch] text-stone-700">
        Storage Network installers use this same designer. When one sends you a design with their price, you can turn it in 3D, see what&apos;s included, and book them with a deposit from the link.
      </p>
    </div>
    </section>

    <Questions faq={HOMEOWNER_FAQ} />
  </>
);

const installerBody = (
  <>
    <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="how-pro">
      <div className="mx-auto max-w-[1200px]">
      <h2 id="how-pro" className="text-2xl font-extrabold text-stone-900 sm:text-3xl">
        From first visit to booked
      </h2>
      <Steps steps={DESIGNER_STEPS} />
      <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className={`${secondary} mt-8`}>
        See what your customer gets <ExternalLink className="h-4 w-4" aria-hidden />
      </a>
    </div>
    </section>

    <section className="bg-white px-4 py-12 sm:px-[5vw]" aria-labelledby="network-pro">
      <div className="mx-auto grid max-w-[1200px] gap-8 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <h2 id="network-pro" className="text-2xl font-extrabold text-stone-900 sm:text-3xl">
            For Storage Network installers
          </h2>
          <p className="mt-2 max-w-[56ch] text-stone-700">
            The designer is an add-on for installers in the Storage Network installer network. Signing up for it means joining the network, if you
            haven&apos;t already. Designer jobs run through your installer account like your other jobs:
          </p>
          <ul className="mt-3 max-w-[56ch] list-disc space-y-1.5 pl-5 text-stone-800">
            <li>Customers book and pay your deposit through Storage Network.</li>
            <li>With Stripe connected, deposits go to your account, less the same 3% platform fee as bookings from your own link.</li>
            <li>The job shows up in your jobs and schedule, with the customer&apos;s details.</li>
            <li>You get an installer page and booking link customers can find.</li>
          </ul>
        </div>
        <div className="self-start rounded-2xl border-2 border-stone-900 bg-[#fbfaf7] p-6">
          <p className="font-bold text-[#8a6a3a]">
            New installers: {percentOff}% off your first {months} months
          </p>
          <p className="mt-1 text-4xl font-extrabold text-stone-900">
            {intro}
            <span className="text-lg font-semibold text-stone-600">/month</span>
          </p>
          <p className="text-stone-700">Then {full}/month. Cancel anytime.</p>
          <ul className="mt-4 space-y-2 text-stone-800">
            {["Unlimited designs and projects", "A link for each customer, with your price and deposit", "Materials lists priced at Home Depot", "Bookings and deposits through your account"].map((line) => (
              <li key={line} className="flex gap-2">
                <Check className="mt-1 h-4 w-4 flex-none text-emerald-600" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
          <Link href="/join?next=designer" className={`${primary} mt-5 w-full`}>
            Join the installer network
          </Link>
          <Link href="/dashboard/designer" className="mt-3 block text-center font-semibold text-blue-700 underline underline-offset-2">
            Already an installer? Add the designer
          </Link>
        </div>
      </div>
    </section>

    <Questions faq={INSTALLER_FAQ} />
  </>
);

export default function ShedsAndCoopsPage() {
  return (
    <div className={`${legible.className} min-h-screen bg-[#fbfaf7] text-stone-900`}>
      {structuresJsonLd().map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(schema) }} />
      ))}
      <header className="bg-[#e6cfa6] px-4 pt-4 sm:px-[5vw]">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between">
          <Link href="/" className="font-extrabold text-stone-900">
            Storage Network
          </Link>
          <Link href="/plans/structures" className="text-sm font-semibold text-stone-800 underline underline-offset-2">
            Open the designer
          </Link>
        </div>
      </header>
      <main>
        <Audience hero={{ homeowner: homeownerHero, installer: installerHero }} body={{ homeowner: homeownerBody, installer: installerBody }} />
      </main>
      <footer className="border-t border-stone-200 px-4 py-8 text-sm text-stone-600 sm:px-[5vw]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap gap-x-6 gap-y-2">
          <span>Storage Network</span>
          <Link href="/plans" className="hover:underline">
            DIY tote rack plans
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
