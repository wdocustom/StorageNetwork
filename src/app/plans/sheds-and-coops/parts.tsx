import Link from "next/link";
import BuilderFinder from "@/components/structures/BuilderFinder";
import { STRUCTURES_PATH, type Faq } from "@/lib/schema/structures";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// What the sheds and coops pages share: the header with the switch between
// them, the footer, the questions, and "Get it built".
// ═══════════════════════════════════════════════════════════════════════════

export const primary =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-yellow-400 px-6 text-base font-bold text-slate-950 hover:bg-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";
export const secondary =
  "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-slate-600 px-5 text-base font-bold text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

const PAGES = [
  { href: STRUCTURES_PATH, label: "Sheds and coops" },
  { href: `${STRUCTURES_PATH}/chicken-coops`, label: "Chicken coops" },
  { href: `${STRUCTURES_PATH}/sheds`, label: "Sheds" },
];

export function SiteHeader({ current, designHref = "/plans/structures" }: { current: string; designHref?: string }) {
  return (
    <header className="bg-slate-900 px-4 pt-4 sm:px-[5vw]">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href="/" className="font-extrabold text-white">
          Storage Network
        </Link>
        <nav aria-label="Sheds and coops" className="order-last -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={p.href === current ? "page" : undefined}
              className={`flex min-h-10 flex-none items-center rounded-lg px-3 text-sm font-semibold ${p.href === current ? "bg-slate-800 text-white" : "text-slate-300 hover:text-white"}`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
        <Link href={designHref} className="text-sm font-semibold text-slate-100 underline underline-offset-2">
          Open the designer
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-800 px-4 py-8 text-sm text-slate-300 sm:px-[5vw]">
      <div className="mx-auto flex max-w-[1200px] flex-wrap gap-x-6 gap-y-2">
        <span>Storage Network</span>
        <Link href={`${STRUCTURES_PATH}/chicken-coops`} className="hover:underline">
          DIY chicken coop plans
        </Link>
        <Link href={`${STRUCTURES_PATH}/sheds`} className="hover:underline">
          DIY shed plans
        </Link>
        <Link href={TOTE_RACKS_PATH} className="hover:underline">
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
  );
}

export function Questions({ faq }: { faq: Faq[] }) {
  return (
    <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="faq-heading">
      <div className="mx-auto max-w-[1200px]">
        <div className="max-w-[760px]">
          <h2 id="faq-heading" className="text-2xl font-extrabold text-white">
            Questions
          </h2>
          <div className="mt-4 divide-y divide-slate-800 border-y border-slate-800">
            {faq.map((f) => (
              <details key={f.q} className="group py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 text-[17px] font-bold text-white [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-2xl font-normal leading-none text-slate-400 transition-transform group-open:rotate-45 motion-reduce:transition-none">
                    +
                  </span>
                </summary>
                <p className="pb-4 text-slate-200">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const HOW_BUILT = [
  { title: "Find a builder near you", text: "Storage Network builders who make sheds and coops, by ZIP. Send your design straight to their projects." },
  { title: "Or send it to someone you know", text: "Your partner, a neighbor, the carpenter down the road. They get your design in 3D, and we invite them to join so they can price it." },
  { title: "They price it, you book it", text: "Your builder sends a link with their price. You book from it and pay the deposit securely." },
];

/** "Know someone who can build this?" — before there's a design: finds builders, then starts one */
export function GetItBuilt({ kind, startHref, startLabel, heading = "Rather have it built?" }: { kind: "shed" | "coop"; startHref: string; startLabel?: string; heading?: string }) {
  return (
    <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="built-heading">
      <div className="mx-auto grid max-w-[1200px] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 id="built-heading" className="text-2xl font-extrabold text-white sm:text-3xl">
            {heading}
          </h2>
          <p className="mt-2 max-w-[56ch] text-slate-200">Design it here, then hand it to whoever builds it. Before or after you unlock it, sending it is free.</p>
          <ul className="mt-5 space-y-4">
            {HOW_BUILT.map((s) => (
              <li key={s.title} className="border-l-4 border-yellow-400/70 pl-3">
                <b className="block text-white">{s.title}</b>
                <span className="text-slate-200">{s.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="self-start rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="font-bold text-white">Builders near you</p>
          <p className="mb-3 mt-0.5 text-sm text-slate-300">Know someone who builds? Design yours, then press Get it built in the designer to send it to them.</p>
          <BuilderFinder kind={kind} startHref={startHref} startLabel={startLabel} />
        </div>
      </div>
    </section>
  );
}
