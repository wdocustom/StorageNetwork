import Link from "next/link";
import { ExternalLink } from "lucide-react";
import PageHeader from "@/components/dashboard/PageHeader";
import { DESIGNER_ADDON, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";
import DesignerDemo from "./DesignerDemo";
import { SubscribeButton } from "./DesignerOfferActions";

// The offer, for installers without the designer. `member`: already in the
// Storage Network installer network (else the button joins it first).

const STEPS = [
  { title: "Design it with your customer", text: "Size, roof, doors, windows, siding and colors in 3D. For coops, say how many hens: nests, roosts and vents size themselves." },
  { title: "Save it with your price", text: "Add the customer and your price for the build. The materials list, priced at Home Depot, shows what it takes." },
  { title: "Send the link", text: "Text or email it. The customer turns the design in 3D and sees what's included, your price and the deposit." },
  { title: "Get booked", text: "They pick a date and pay your deposit, and the job lands in your jobs like every other booking." },
];

export default function DesignerOffer({ introEligible, member }: { introEligible: boolean; member: boolean }) {
  const full = dollars(DESIGNER_ADDON.priceCents);
  const intro = dollars(designerIntroPriceCents);
  const { months, percentOff } = DESIGNER_ADDON.intro;
  const priceLine = introEligible ? `${intro}/month for your first ${months} months, then ${full}/month` : `${full}/month`;
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <PageHeader title="Shed and coop designer" back="/dashboard" />
      <main className="px-4 pb-16 pt-5 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <section>
            <h1 className="text-[clamp(28px,5vw,40px)] font-extrabold leading-[1.08]">Sell sheds and coops with a design your customer can turn in 3D</h1>
            <p className="mt-3 max-w-[60ch] text-stone-300">
              Design it together, send one link with your price, and get booked with your deposit. Every board in the frame is real, so the materials list is too.
            </p>
            <DesignerDemo />
            <p className="mt-2 text-center text-xs text-stone-400">A sample coop. Drag to turn it.</p>
          </section>

          <section className="mt-6 rounded-2xl border border-yellow-400/30 bg-yellow-400/[0.06] p-5">
            <p className="text-sm font-semibold text-yellow-300">{introEligible ? `${percentOff}% off your first ${months} months` : "Monthly add-on"}</p>
            <p className="mt-1 text-3xl font-extrabold">
              {introEligible ? intro : full}
              <span className="text-base font-semibold text-stone-300">/month</span>
            </p>
            <p className="text-sm text-stone-300">{introEligible ? `Then ${full}/month. Cancel anytime.` : "Cancel anytime."}</p>
            {member ? (
              <SubscribeButton label="Add the designer" className="mt-4" />
            ) : (
              <Link href="/join?next=designer" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-yellow-400 px-5 text-base font-extrabold text-slate-950 hover:bg-yellow-300">
                Join the installer network
              </Link>
            )}
            {!member && <p className="mt-2 text-sm text-stone-300">The designer is for Storage Network installers. After you join, you&apos;ll come back here to add it.</p>}
          </section>

          <section className="mt-8" aria-labelledby="how-heading">
            <h2 id="how-heading" className="text-xl font-extrabold">
              From first visit to booked
            </h2>
            <ol className="mt-3 space-y-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-800 text-sm font-extrabold text-yellow-300">
                    {i + 1}
                  </span>
                  <span>
                    <b className="block">{s.title}</b>
                    <span className="text-sm text-stone-300">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5" aria-labelledby="customer-heading">
            <h2 id="customer-heading" className="text-xl font-extrabold">
              What your customer gets
            </h2>
            <p className="mt-1 text-sm text-stone-300">
              A page with your business name, the design in 3D, a plain list of what&apos;s included, your price, the deposit, your note, and a button to book. No framing tables or engineering, just their building.
            </p>
            <a href="/projects/sample" target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-4 text-sm font-bold hover:bg-slate-800">
              See a sample customer page <ExternalLink className="h-4 w-4" />
            </a>
          </section>

          <section className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-5" aria-labelledby="network-heading">
            <h2 id="network-heading" className="text-xl font-extrabold">
              Part of the Storage Network installer network
            </h2>
            <p className="mt-1 text-sm text-stone-300">The designer is for Storage Network installers. Designer jobs run through your installer account like your other jobs:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-stone-200">
              <li>Customers book and pay the deposit through Storage Network, at your deposit setting.</li>
              <li>With Stripe connected, deposits go to your account, less the same 3% platform fee as bookings from your own link.</li>
              <li>The job shows up in your jobs and schedule, with the customer&apos;s details.</li>
              <li>You keep your installer page, booking link and everything else in your account.</li>
            </ul>
            {!member && (
              <p className="mt-3 text-sm text-yellow-200">
                Not in the network yet? Join first (it&apos;s the same sign-up every Storage Network installer uses), and you&apos;ll come right back here to add the designer.
              </p>
            )}
          </section>

          {member && <SubscribeButton label={`Add the designer: ${priceLine}`} className="mt-8" />}
        </div>
      </main>
    </div>
  );
}
