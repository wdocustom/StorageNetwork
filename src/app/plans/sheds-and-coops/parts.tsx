import Image from "next/image";
import Link from "next/link";
import BuilderFinder from "@/components/structures/BuilderFinder";
import { STRUCTURES_PATH, type Faq } from "@/lib/schema/structures";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// What the sheds and coops pages share: the header with the switch between
// them, the footer, the questions, and "Get it built".
// ═══════════════════════════════════════════════════════════════════════════

export const primary =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-[#FFC42E] px-6 text-base font-bold text-[#0E1A2B] hover:bg-[#FFD35C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]";
export const secondary =
  "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[#2A3D5E] px-5 text-base font-bold text-white hover:bg-[#1B2E4A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]";

const PAGES = [
  { href: STRUCTURES_PATH, label: "Sheds and coops" },
  { href: `${STRUCTURES_PATH}/chicken-coops`, label: "Chicken coops" },
  { href: `${STRUCTURES_PATH}/sheds`, label: "Sheds" },
];

export function SiteHeader({ current, designHref = "/plans/structures" }: { current: string; designHref?: string }) {
  return (
    <header className="bg-[#13233A] px-4 pb-2 pt-3 sm:px-[5vw]">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href="/" aria-label="Storage Network home" className="flex min-h-12 items-center">
          <Image src="/landing_page_logo.png" alt="Storage Network" width={512} height={196} className="h-9 w-auto sm:h-10" priority />
        </Link>
        <nav aria-label="Sheds and coops" className="order-last -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={p.href === current ? "page" : undefined}
              className={`flex min-h-10 flex-none items-center rounded-lg px-3 text-sm font-semibold ${p.href === current ? "bg-[#1B2E4A] text-white" : "text-[#C3CEDD] hover:text-white"}`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
        <Link href={designHref} className="text-sm font-semibold text-[#F4F6F9] underline underline-offset-2">
          Open the designer
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-[#2A3D5E] px-4 py-8 text-sm text-[#C3CEDD] sm:px-[5vw]">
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
          <div className="mt-4 divide-y divide-[#2A3D5E] border-y border-[#2A3D5E]">
            {faq.map((f) => (
              <details key={f.q} className="group py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 text-[17px] font-bold text-white [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-2xl font-normal leading-none text-[#8FA0B8] transition-transform group-open:rotate-45 motion-reduce:transition-none">
                    +
                  </span>
                </summary>
                <p className="pb-4 text-[#DCE4EE]">{f.a}</p>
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
          <p className="mt-2 max-w-[56ch] text-[#DCE4EE]">Design it here, then hand it to whoever builds it. Before or after you unlock it, sending it is free.</p>
          <ul className="mt-5 space-y-4">
            {HOW_BUILT.map((s) => (
              <li key={s.title} className="border-l-4 border-[#FFC42E]/70 pl-3">
                <b className="block text-white">{s.title}</b>
                <span className="text-[#DCE4EE]">{s.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="self-start rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-5">
          <p className="font-bold text-white">Builders near you</p>
          <p className="mb-3 mt-0.5 text-sm text-[#C3CEDD]">Know someone who builds? Design yours, then press Get it built in the designer to send it to them.</p>
          <BuilderFinder kind={kind} startHref={startHref} startLabel={startLabel} />
        </div>
      </div>
    </section>
  );
}
