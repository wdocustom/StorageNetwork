import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Car, Check, Shield, Flag, Weight, Truck, Star } from "lucide-react";
import InlineConfigurator from "@/components/landing/InlineConfigurator";
import { AnimatedBadge } from "@/components/landing/AnimatedTrustBadges";
import { legible } from "@/app/fonts/legible";
import { TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

export const metadata: Metadata = {
  title: "Storage Network | Tote Storage Systems — Custom Design, Build & Install",
  description:
    "Design your custom tote storage system in 30 seconds. Heavy-duty tote racks, tote shelving, and built-in storage for garages, basements, sheds, and pantries. Free 3D configurator with instant pricing. Professional storage installation by certified local pros. Plus software to run your own tote rental business.",
  keywords: [
    "tote storage system", "tote storage rack", "tote racks", "tote shelving",
    "tote organizers", "garage storage", "garage organization", "garage shelving installation",
    "27 gallon tote rack", "HDX tote storage", "custom storage", "custom storage system",
    "storage systems", "storage design", "storage installation", "shelf installation",
    "shelf system", "built in storage", "build storage", "tool storage system",
    "professional garage storage", "tote storage near me",
    "tote rental business", "tote rental software", "moving tote rental", "start a tote rental business",
  ],
  openGraph: {
    title: "Storage Network | Tote Storage Systems — Custom Design, Build & Install",
    description: "Design your custom tote storage system in 30 seconds. Free 3D configurator. Professional storage installation by certified local pros.",
    type: "website",
  },
  alternates: {
    canonical: "https://storage-network.app",
  },
};

// The cheaper tote rental plan, for "from $X/month"
const FROM_CENTS = Math.min(...Object.values(TOTE_BUSINESS_PLANS).map((p) => p.priceCents));

const RENTAL_SOFTWARE = [
  "Your own booking site, live the day you sign up",
  "Card payments straight to your bank",
  "Every drop-off and pickup on one calendar",
  "Confirmations and reminders sent for you",
  "Realtor closing-gift jobs sent your way",
];

/** What the rentals dashboard looks like on a busy day (illustration). */
const SAMPLE_ROUTE: { time: string; kind: "Drop-off" | "Pickup"; who: string; totes: number }[] = [
  { time: "8:00", kind: "Drop-off", who: "Alvarez move", totes: 40 },
  { time: "10:30", kind: "Pickup", who: "Chen family", totes: 30 },
  { time: "1:00", kind: "Drop-off", who: "Keller Realty gift", totes: 20 },
  { time: "3:30", kind: "Pickup", who: "Okafor apartment", totes: 15 },
];

export default function LandingPage() {
  return (
    <div className={`${legible.className} min-h-screen bg-[#08111D]`}>
      {/* ══════════════════════════════════════════════════════════════════
          HERO — homeowners design a rack (the ad landing path). A small nav
          gives tote rental businesses their own way in from the first screen.
      ══════════════════════════════════════════════════════════════════ */}
      <section className="relative flex min-h-screen flex-col overflow-hidden px-4 pb-20 pt-5">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse at 50% 30%, rgba(255,196,46,0.08) 0%, transparent 60%), radial-gradient(ellipse at 50% 100%, rgba(255,196,46,0.04) 0%, transparent 50%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              "linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div className="pointer-events-none absolute inset-0">
          <Image
            src="/hero-rack.webp"
            alt=""
            fill
            priority
            className="object-contain object-center opacity-30 md:object-left md:opacity-40 lg:opacity-50"
            sizes="100vw"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08111D]/30 via-[#08111D]/60 to-[#08111D]/90 md:from-transparent md:via-[#08111D]/40 md:to-[#08111D]/95" />
        </div>

        <nav className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-end gap-2 sm:gap-5" aria-label="Main">
          <Link
            href="/rentals"
            className="rounded-full border border-[#FFC42E]/40 px-4 py-2 text-sm font-bold text-[#FFC42E] transition-colors hover:bg-[#FFC42E] hover:text-[#0E1A2B] sm:text-base"
          >
            Tote rental software
          </Link>
          <Link href="/login" className="px-2 py-2 text-sm font-semibold text-[#C3CEDD] hover:text-white sm:text-base">
            Sign in
          </Link>
        </nav>

        <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center">
          <div className="w-full md:ml-auto md:max-w-xl lg:max-w-2xl">
            <div className="text-center">
              <div className="mb-6 inline-block">
                <Image
                  src="/landing_page_logo.png"
                  alt="Storage Network"
                  width={256}
                  height={256}
                  priority
                  className="h-32 w-auto object-contain sm:h-40 md:h-48"
                />
              </div>

              <h1 className="mb-3 text-4xl font-extrabold uppercase leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
                Professional
                <br />
                Grade <span className="text-[#FFC42E]">Storage.</span>
              </h1>

              <p className="mx-auto mb-8 max-w-lg text-lg font-medium text-[#C3CEDD]">
                Custom tote storage, designed in 3D and installed by your local pro.
              </p>

              <InlineConfigurator />

              <a
                href="#tote-rentals"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-sm text-[#C3CEDD] ring-1 ring-white/10 transition-colors hover:text-white hover:ring-[#FFC42E]/50"
              >
                <Car className="h-4 w-4 text-[#FFC42E]" aria-hidden />
                <span className="whitespace-nowrap">Have an SUV?</span> <span className="whitespace-nowrap font-bold text-white">Start a tote rental business</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          TOTE RENTALS — the business side: software that runs a tote
          rental company. Links into /rentals (the full pitch) and /join.
      ══════════════════════════════════════════════════════════════════ */}
      <section id="tote-rentals" className="scroll-mt-4 bg-[#0E1A2B] px-4 py-20 sm:py-28" aria-labelledby="tote-rentals-title">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1.05fr_1fr] lg:items-center">
          <div>
            <p className="text-lg font-bold text-[#FFC42E]">For tote rental businesses</p>
            <h2 id="tote-rentals-title" className="mt-3 text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-6xl">
              Rent totes.
              <br />
              The software runs the business.
            </h2>
            <p className="mt-5 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
              Everything a moving tote rental company needs, set up in an afternoon. Bring the totes and any vehicle that fits them: an SUV works.
            </p>

            <ul className="mt-8 space-y-3">
              {RENTAL_SOFTWARE.map((line) => (
                <li key={line} className="flex items-start gap-3 text-lg text-white">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FFC42E]">
                    <Check className="h-4 w-4 text-[#0E1A2B]" strokeWidth={3} aria-hidden />
                  </span>
                  {line}
                </li>
              ))}
            </ul>

            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link
                href="/rentals/join"
                className="rounded-xl bg-[#FFC42E] px-6 py-4 text-lg font-extrabold text-[#0E1A2B] transition-colors hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40"
              >
                Start my tote business
              </Link>
              <Link href="/rentals" className="text-lg font-bold text-white underline decoration-[#FFC42E] decoration-2 underline-offset-4 hover:text-[#FFC42E]">
                See how it works
              </Link>
            </div>
            <p className="mt-4 text-base text-[#8FA0B8]">
              From {formatCents(FROM_CENTS)}/month. No contract, no setup fee.
            </p>
          </div>

          <DashboardPreview />
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          SOCIAL PROOF — homeowners
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-4 py-20">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-center text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Why homeowners trust us</h2>
          <p className="mb-10 mt-2 text-center text-lg font-semibold text-[#FFC42E]">2,400+ systems designed and counting</p>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            <AnimatedBadge index={0}>
              <TrustBadge icon={<Shield className="h-7 w-7" />} title="Lifetime warranty" desc="Every shelf system is backed by our lifetime structural warranty." />
            </AnimatedBadge>
            <AnimatedBadge index={1}>
              <TrustBadge icon={<Flag className="h-7 w-7" />} title="Made in USA" desc="Designed and assembled in America from domestic lumber." />
            </AnimatedBadge>
            <AnimatedBadge index={2}>
              <TrustBadge icon={<Weight className="h-7 w-7" />} title="2,000 lb capacity" desc="Heavy-duty construction rated up to 2,000 lb per unit." />
            </AnimatedBadge>
            <AnimatedBadge index={3}>
              <TrustBadge icon={<Truck className="h-7 w-7" />} title="Pro installation" desc="Certified local installers handle everything." />
            </AnimatedBadge>
            <AnimatedBadge index={4}>
              <TrustBadge icon={<Star className="h-7 w-7" />} title="Verified reviews" desc="Real reviews from real customers, verified by the platform." />
            </AnimatedBadge>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          WHAT WE BUILD — SEO content block. Plain, scannable copy folding in
          the long-tail terms the Google Ads campaigns validate (tote storage
          systems, custom storage installation, tote racks, shelf system…).
      ══════════════════════════════════════════════════════════════════ */}
      <section className="border-t border-white/10 px-4 py-20">
        <div className="mx-auto max-w-4xl">
          <h2 className="mb-10 text-center text-3xl font-extrabold tracking-tight text-white sm:text-4xl">What we build</h2>

          <div className="grid gap-8 sm:grid-cols-2">
            <SeoBlock title="Custom Tote Storage Systems">
              Heavy-duty tote storage racks built around the 27-gallon HDX and Greenmade totes you can buy at any home center. A 4&times;5 unit fits 20 totes
              against a single wall; bigger walls run 5&times;6 or 6&times;6. Same lumber, same hardware, sized to your room.
            </SeoBlock>
            <SeoBlock title="Built-In Storage & Shelf Systems">
              Tote shelving and built-in storage for garages, basements, pantries, mudrooms, and sheds. Anchored into wall studs and rated to 2,000 lb per
              unit, our shelf system replaces wire racks and plastic-bin chaos with one clean wall-to-ceiling install.
            </SeoBlock>
            <SeoBlock title="Tool Storage & Workshop Organizers">
              The same frame doubles as a tool storage system: drop in mini-tote shelves for fasteners and parts, or full-depth totes for power tools and
              consumables. Every slot is labeled and every bin lifts straight out.
            </SeoBlock>
            <SeoBlock title="Professional Storage Design & Installation">
              Use our{" "}
              <a href="/design" className="font-semibold text-[#FFC42E] hover:underline">
                free 3D storage designer
              </a>{" "}
              to lay out your wall in 30 seconds, then route the build to a certified pro in your area through the{" "}
              <a href="/installer-network" className="font-semibold text-[#FFC42E] hover:underline">
                installer network
              </a>
              . Custom storage installation, shelf installation, and full system builds.
            </SeoBlock>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <h3 className="mb-3 text-lg font-extrabold text-white">DIY Tote Rack Plans</h3>
              <p className="text-base leading-relaxed text-[#A9B6C8]">
                Rather build it yourself? Get{" "}
                <a href={TOTE_RACKS_PATH} className="font-semibold text-[#FFC42E] hover:underline">
                  DIY tote rack plans sized to your wall
                </a>
                : a 2&times;4 build with a cut list, shopping list, and every assembly step in 3D.
              </p>
            </div>
            <div className="rounded-2xl border border-[#FFC42E]/30 bg-[#FFC42E]/[0.04] p-6">
              <h3 className="mb-3 text-lg font-extrabold text-white">Tote Rental Business Software</h3>
              <p className="text-base leading-relaxed text-[#A9B6C8]">
                Start or grow a moving tote rental company with{" "}
                <a href="/rentals" className="font-semibold text-[#FFC42E] hover:underline">
                  tote rental software
                </a>{" "}
                that handles your booking site, payments, delivery and pickup scheduling, tote tracking and reviews.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 px-4 py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <Image src="/Header_avatar_logo.png" alt="Storage Network" width={40} height={40} className="h-10 w-auto object-contain" />
          <p className="text-sm text-[#5E6E85]">&copy; {new Date().getFullYear()} Storage-Network.app. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-5">
            <FooterLink href="/tote-rentals">Rent Moving Totes</FooterLink>
            <FooterLink href="/rentals">Tote Rental Software</FooterLink>
            <FooterLink href={TOTE_RACKS_PATH}>DIY Tote Rack Plans</FooterLink>
            <FooterLink href="/invite">Become a Builder</FooterLink>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** A day on the rentals dashboard, drawn in markup (no screenshot to go stale). */
function DashboardPreview() {
  return (
    <figure className="relative mx-auto w-full max-w-md lg:max-w-none" aria-label="Example of the tote rental dashboard">
      <div className="rounded-3xl bg-white p-5 text-[#0E1A2B] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.7)] sm:p-6 lg:-rotate-[1deg]">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-2xl font-extrabold">Today&apos;s route</p>
          <p className="text-sm font-semibold text-[#56657B]">4 stops</p>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2">
          {[
            ["Booked", "38", "this month"],
            ["Totes out", "120", "of 150"],
            ["Earned", "$6,140", "this month"],
          ].map(([label, value, sub]) => (
            <div key={label} className="rounded-xl bg-[#F1F4F8] px-3 py-3">
              <dt className="text-xs font-semibold text-[#56657B]">{label}</dt>
              <dd className="text-xl font-extrabold tabular-nums leading-tight sm:text-2xl">{value}</dd>
              <dd className="text-xs text-[#56657B]">{sub}</dd>
            </div>
          ))}
        </dl>

        <ol className="mt-4 divide-y divide-[#E4E9F0]">
          {SAMPLE_ROUTE.map((s) => (
            <li key={s.time} className="flex items-center gap-3 py-3">
              <span className="w-12 shrink-0 text-sm font-bold tabular-nums text-[#56657B]">{s.time}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{s.who}</span>
                <span className="text-sm text-[#56657B]">{s.totes} totes</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                  s.kind === "Drop-off" ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#0E1A2B] text-white"
                }`}
              >
                {s.kind}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="absolute -bottom-6 left-4 right-10 flex items-center gap-3 rounded-2xl bg-[#14243A] px-4 py-3 text-white shadow-xl ring-1 ring-white/10 sm:left-auto sm:right-[-12px] sm:w-72 lg:rotate-[1.5deg]">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#FFC42E]" aria-hidden />
        <span className="text-sm">
          <span className="font-bold">New booking, paid.</span> 30 totes, Saturday
        </span>
      </div>
    </figure>
  );
}

function SeoBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 text-lg font-extrabold text-white">{title}</h3>
      <p className="text-base leading-relaxed text-[#A9B6C8]">{children}</p>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="text-sm font-semibold text-[#8FA0B8] transition-colors hover:text-[#FFC42E]">
      {children}
    </a>
  );
}

function TrustBadge({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="h-full rounded-2xl border border-white/10 bg-[#0E1A2B] p-6 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FFC42E]/10 text-[#FFC42E]">{icon}</div>
      <h3 className="mb-2 text-base font-extrabold text-white">{title}</h3>
      <p className="text-sm leading-relaxed text-[#8FA0B8]">{desc}</p>
    </div>
  );
}
