import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { notFound } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { INSTALLER_REGIONS } from "@/lib/installer-regions";
import { PLANS_PRICES } from "@/lib/schema/plans";
import { BAY_OPENING_IN, TOTE_RACKS_PATH } from "@/lib/tote-plans";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import {
  getInstallerDerivedRegions,
  getInstallersForRegionSlug,
  primaryZipForRegion,
  parseRegionSlug,
  fullStateName,
  regionSlug as buildRegionSlug,
  type RegionInstaller,
} from "@/lib/server/region-pages";

// ═══════════════════════════════════════════════════════════════════════════
// /installers/[city-st] — a homeowner looking for someone to build a tote
// rack in their city. In the house style of /plans and /rentals: Atkinson
// Hyperlegible Next, body at 18–20px, 48px+ tap targets, navy with
// tote-lid yellow for actions only.
//
//   hero      the city, what we build, one button into the designer with
//             the city's top installer already attached; beside it the
//             installer as a job ticket (who builds it, jobs done, ZIPs)
//   booking   the four steps from design to built rack
//   included  what every installation comes with
//   area      the city's ZIP codes, other installers, nearby cities
//   footer    DIY plans, the installer network, building these for a living
//
// SEO: a city-specific title and description, canonical URL, share card
// (a render from the 3D designer), breadcrumb, Service + installers
// ItemList + FAQPage structured data, and every FAQ visible on the page.
//
// No prices: every installer sets their own, so the structured data names
// the service and the city, not a price.
// ═══════════════════════════════════════════════════════════════════════════

interface PageProps {
  params: Promise<{ region: string }>;
}

// Refresh dynamic page contents (installer rosters, new cities) hourly. New
// city slugs from installers who just joined render on-demand on first hit.
export const revalidate = 3600;
export const dynamicParams = true;

interface ResolvedRegion {
  slug: string;
  label: string;
  state: string;
  description: string;
  zips: string[];
  isCurated: boolean;
}

async function resolveRegion(slug: string): Promise<ResolvedRegion | null> {
  const curated = INSTALLER_REGIONS[slug];
  if (curated) {
    return {
      slug,
      label: curated.label,
      state: curated.state,
      description: curated.description,
      zips: curated.zips,
      isCurated: true,
    };
  }

  const parsed = parseRegionSlug(slug);
  if (!parsed) return null;

  const installers = await getInstallersForRegionSlug(slug, 1);
  if (installers.length === 0) return null;

  const cityLabel = parsed.citySlugPart
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
  const stateLabel = fullStateName(parsed.stateCode);
  return {
    slug,
    label: cityLabel,
    state: stateLabel,
    description: `Custom 2×4 tote storage racks built and installed in the ${cityLabel}, ${parsed.stateCode.toUpperCase()} metro by verified Storage Network installers.`,
    zips: (installers[0].service_zips ?? []).slice(0, 6),
    isCurated: false,
  };
}

// Prerender the hand-written cities plus the 20 cities with the most installers.
// Every other city still works — it renders on-demand via ISR (dynamicParams)
// on first visit and is cached by Vercel after that, AND it appears in the
// sitemap. This keeps the build time roughly constant as installer rosters
// grow instead of scaling linearly with the network's coverage footprint.
const DYNAMIC_PRERENDER_CAP = 20;

export async function generateStaticParams() {
  const curated = Object.keys(INSTALLER_REGIONS);
  const dynamic = await getInstallerDerivedRegions(DYNAMIC_PRERENDER_CAP).catch(
    () => [],
  );
  const all = new Set<string>(curated);
  for (const c of dynamic) all.add(buildRegionSlug(c.city, c.stateCode));
  return Array.from(all).map((region) => ({ region }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const region = await resolveRegion((await params).region);
  if (!region) {
    return { title: "Installer Region Not Found | Storage Network" };
  }

  const st = stateCodeOf(region.slug);
  const title = `Tote Rack Installers in ${region.label}, ${st}`;
  const description = metaDescription(region);
  const image = { url: SHARE_IMAGE.src, width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, alt: RACK_IMAGE.alt };
  return {
    title: `${title} | Storage Network`,
    description,
    keywords: [
      `tote rack installers ${region.label}`,
      `tote rack installation ${region.label} ${st}`,
      `garage tote storage ${region.label}`,
      `27 gallon tote rack ${region.label}`,
      `custom tote shelving ${region.label}`,
      `garage storage installer ${region.label} ${region.state}`,
    ],
    alternates: {
      canonical: `/installers/${region.slug}`,
    },
    openGraph: {
      title,
      description,
      url: `/installers/${region.slug}`,
      type: "website",
      siteName: "Storage Network",
      locale: "en_US",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
    other: {
      "geo.region": `US-${st}`,
      "geo.placename": region.label,
    },
  };
}

function installerDisplayName(installer: RegionInstaller): string {
  return (
    installer.business_name ||
    [installer.first_name, installer.last_name].filter(Boolean).join(" ") ||
    "A verified installer"
  );
}

function designUrl(installer: RegionInstaller, zip: string | null): string {
  const params = new URLSearchParams({ from: "network" });
  params.set("installer_id", installer.id);
  if (zip) params.set("zip", zip);
  return `/design?${params.toString()}`;
}

export default async function InstallerRegionPage({ params }: PageProps) {
  const { region: regionSlug } = await params;
  const region = await resolveRegion(regionSlug);

  // notFound() emits a real 404 response (a 200 "not found" body was
  // flagged by Google as a soft 404).
  if (!region) notFound();

  const installers = await getInstallersForRegionSlug(region.slug, 3);
  const primary = installers[0] ?? null;
  const others = installers.slice(1);
  const primaryZip = primaryZipForRegion(region.slug, installers) ?? region.zips[0] ?? null;
  const designHref = primary
    ? designUrl(primary, primaryZip)
    : primaryZip
      ? `/design?zip=${encodeURIComponent(primaryZip)}&from=network`
      : "/design?from=network";
  const stateCode = stateCodeOf(region.slug);
  const faqs = cityFaqs(region.label, region.zips);

  // Other hand-written cities in the same state, for people near the edge of this one
  const nearby = Object.entries(INSTALLER_REGIONS)
    .filter(([slug, r]) => slug !== region.slug && r.state === region.state)
    .map(([slug, r]) => ({ slug, label: r.label }));

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `Tote rack installation in ${region.label}, ${region.state}`,
      url: `https://storage-network.app/installers/${region.slug}`,
      provider: { "@id": "https://storage-network.app/#organization" },
      areaServed: {
        "@type": "City",
        name: region.label,
        containedInPlace: { "@type": "State", name: region.state },
      },
      serviceType: "Tote storage rack installation",
      description: region.description,
      image: `${SITE}${RACK_IMAGE.src}`,
    },
    ...(installers.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `Tote rack installers in ${region.label}, ${stateCode}`,
            itemListElement: installers.map((installer, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: {
                "@type": "HomeAndConstructionBusiness",
                name: installerDisplayName(installer),
                areaServed: { "@type": "City", name: region.label },
              },
            })),
          },
        ]
      : []),
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
    },
    generateBreadcrumbJsonLd([
      { name: "Installers", path: "/installer-network" },
      { name: `${region.label}, ${stateCode}`, path: `/installers/${region.slug}` },
    ]),
  ];

  const button =
    "inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40";
  const h2 = "text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[40px]";
  const link = "underline underline-offset-4 hover:text-[#0E1A2B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E1A2B]";

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-lg leading-relaxed text-[#0E1A2B] antialiased sm:text-xl`}>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}

      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-3 sm:px-6 sm:pb-24 sm:pt-5">
          <div className="flex items-center justify-between">
            <Link href="/" aria-label="Storage Network home" className="flex min-h-12 items-center">
              <Image src="/landing_page_logo.png" alt="Storage Network" width={96} height={36} className="h-9 w-auto" priority />
            </Link>
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-2 text-base font-semibold text-[#C3CEDD]">
                <li>
                  <Link href="/installer-network" className="flex min-h-12 items-center hover:text-white">
                    All installers
                  </Link>
                </li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-white">
                  {region.label}, {stateCode}
                </li>
              </ol>
            </nav>
          </div>

          <div className="mt-10 grid gap-10 lg:mt-14 lg:grid-cols-[1.25fr_1fr] lg:items-center">
            <div>
              <h1 className="text-[40px] font-extrabold leading-[1.04] tracking-tight sm:text-[60px]">
                Tote rack installers in {region.label}, {region.state}
              </h1>
              <p className="mt-5 max-w-xl text-xl leading-snug text-[#C3CEDD]">{region.description}</p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link href={designHref} className={button}>
                  Design your rack
                </Link>
                <Link href={TOTE_RACKS_PATH} className="flex min-h-12 items-center text-lg font-semibold text-[#C3CEDD] underline underline-offset-4 hover:text-white">
                  Or build it yourself with plans
                </Link>
              </div>
              <p className="mt-4 max-w-xl text-base text-[#C3CEDD]">
                {primary
                  ? `Your design goes straight to ${installerDisplayName(primary)}. Their price and deposit show before you pay anything.`
                  : "Free to design. Enter your ZIP code to see who builds in your area."}
              </p>
            </div>

            {primary ? (
              <JobTicket installer={primary} city={`${region.label}, ${stateCode}`} zips={primaryZips(primary, region.zips)} href={designHref} />
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-[#2A3D5E] p-6">
                <p className="text-2xl font-extrabold">No installer in {region.label} yet</p>
                <p className="mt-2 text-lg text-[#C3CEDD]">
                  Design your rack anyway, and enter your ZIP code: we&apos;ll show you who builds near you.
                </p>
                <Link href="/join?src=installer-city" className="mt-4 flex min-h-12 items-center text-lg font-bold text-[#FFC42E] underline underline-offset-4 hover:text-[#FFD35C]">
                  Build tote racks for a living in {region.label}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ── How booking works: a real sequence ─────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24" aria-labelledby="how">
          <h2 id="how" className={h2}>
            From your wall to a built rack
          </h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t-4 border-[#0E1A2B] pt-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0E1A2B] text-lg font-extrabold tabular-nums text-[#FFC42E]" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-4 text-2xl font-extrabold leading-tight">{step.title}</h3>
                <p className="mt-2 text-lg text-[#3F5068]">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── What every installation includes ──────────────────────── */}
        <section className="border-y border-[#DCE3EC] bg-white" aria-labelledby="included">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 id="included" className={h2}>
                What every installation includes
              </h2>
              <figure className="mt-8">
                <Image
                  src={RACK_IMAGE.src}
                  width={RACK_IMAGE.width}
                  height={RACK_IMAGE.height}
                  alt={RACK_IMAGE.alt}
                  sizes="(min-width: 1024px) 480px, 100vw"
                  className="h-auto w-full rounded-2xl border-2 border-[#DCE3EC]"
                />
                <figcaption className="mt-3 text-base text-[#56657B]">
                  A 12-tote rack from the 3D designer, the same tool your {region.label} installer builds from: 91-1/2&quot; wide, 69-1/4&quot; tall, 30&quot; deep.
                </figcaption>
              </figure>
            </div>
            <ul className="space-y-5">
              {INCLUDED.map(([title, body]) => (
                <li key={title} className="flex gap-4">
                  <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#FFC42E]" aria-hidden>
                    <Check className="h-5 w-5" strokeWidth={3} />
                  </span>
                  <div>
                    <p className="text-xl font-extrabold">{title}</p>
                    <p className="mt-1 text-lg text-[#3F5068]">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Service area ──────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24" aria-labelledby="area">
          <h2 id="area" className={h2}>
            {installers.length > 0 ? `Where they build in ${region.label}` : `Around ${region.label}`}
          </h2>
          {region.zips.length > 0 && (
            <>
              <p className="mt-4 max-w-2xl text-lg text-[#3F5068]">
                {installers.length > 0 ? "ZIP codes already covered, among others:" : "ZIP codes in the area:"}
              </p>
              <ul className="mt-4 flex max-w-3xl flex-wrap gap-x-6 gap-y-2 text-xl font-bold tabular-nums">
                {region.zips.map((z) => (
                  <li key={z}>{z}</li>
                ))}
              </ul>
            </>
          )}

          {others.length > 0 && (
            <div className="mt-12">
              <h3 className="text-2xl font-extrabold">Also building in {region.label}</h3>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {others.map((installer) => (
                  <li key={installer.id} className="flex flex-col gap-4 rounded-2xl sm:flex-row sm:items-center sm:justify-between border-2 border-[#DCE3EC] bg-white p-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar installer={installer} />
                      <div className="min-w-0">
                        <p className="truncate text-xl font-extrabold">{installerDisplayName(installer)}</p>
                        <p className="text-base text-[#56657B]">{jobsLine(installer)}</p>
                      </div>
                    </div>
                    <Link href={designUrl(installer, primaryZip)} className="flex min-h-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1A2B] px-4 text-lg font-extrabold hover:bg-[#0E1A2B] hover:text-white">
                      Design with {firstName(installer)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {nearby.length > 0 && (
            <nav aria-labelledby="nearby" className="mt-12">
              <h3 id="nearby" className="text-2xl font-extrabold">
                Elsewhere in {region.state}
              </h3>
              <ul className="mt-3 flex flex-wrap gap-x-6 text-lg font-semibold text-[#3F5068]">
                {nearby.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/installers/${c.slug}`} className={`flex min-h-12 items-center ${link}`}>
                      {c.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>

        {/* ── Questions (also FAQPage structured data) ──────────────── */}
        <section className="border-t border-[#DCE3EC] bg-white" aria-labelledby="questions">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
            <h2 id="questions" className={h2}>
              Questions about tote racks in {region.label}
            </h2>
            <dl className="mt-8 divide-y divide-[#DCE3EC] border-y border-[#DCE3EC]">
              {faqs.map((f) => (
                <div key={f.question} className="py-6">
                  <dt className="text-xl font-extrabold">{f.question}</dt>
                  <dd className="mt-2 text-lg text-[#3F5068]">{f.answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ── Closing call ──────────────────────────────────────────── */}
        <section className="bg-[#0E1A2B] text-white" aria-labelledby="start">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 id="start" className="text-[32px] font-extrabold leading-tight">
                See your rack before anyone cuts a board.
              </h2>
              <p className="mt-2 text-lg text-[#C3CEDD]">Designing is free and takes a few minutes.</p>
            </div>
            <Link href={designHref} className={button}>
              Design your rack
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl space-y-4 px-4 pb-16 pt-10 text-lg text-[#3F5068] sm:px-6">
        <nav aria-label="More from Storage Network" className="flex flex-wrap gap-x-6 gap-y-1">
          <Link href={TOTE_RACKS_PATH} className={`flex min-h-12 items-center ${link}`}>DIY tote rack plans</Link>
          <Link href="/installer-network" className={`flex min-h-12 items-center ${link}`}>All installer cities</Link>
          <Link href="/rentals" className={`flex min-h-12 items-center ${link}`}>Start a tote rental business</Link>
          <Link href="/join?src=installer-city" className={`flex min-h-12 items-center ${link}`}>Build these for a living</Link>
        </nav>
        <p className="text-base">© Storage Network</p>
      </footer>
    </div>
  );
}

// ── Content ──────────────────────────────────────────────────────────────

const SITE = "https://storage-network.app";

/** A render from the tote rack designer (the /plans default: 4 wide, 3 high, casters, worktop) */
const RACK_IMAGE = {
  src: "/images/tote-rack-3d-design-12-totes.webp",
  width: 1194,
  height: 908,
  alt: "3D design of a 2×4 tote rack for twelve 27-gallon totes, four bays wide and three high, on casters with a worktop",
};
/** The same render on a 1200×630 card for link previews */
const SHARE_IMAGE = { src: "/images/tote-rack-3d-design-share.jpg", width: 1200, height: 630 };

function stateCodeOf(slug: string): string {
  return slug.slice(slug.lastIndexOf("-") + 1).toUpperCase();
}

/** The city's description, then what to do, kept near 155 characters */
function metaDescription(region: { label: string; description: string }): string {
  const tail = ` Design your rack free in 3D and book a local installer.`;
  const d = region.description.trim();
  return d.length + tail.length <= 160 ? d + tail : d;
}

function cityFaqs(city: string, zips: string[]): { question: string; answer: string }[] {
  return [
    {
      question: `How much does tote rack installation cost in ${city}?`,
      answer:
        "Each installer sets their own price. You see the price and the deposit for your design before you pay anything, and the balance is due on installation day.",
    },
    {
      question: "What totes do the racks fit?",
      answer: `27-gallon totes such as HDX and Greenmade, in ${BAY_OPENING_IN}" bays. Measure one of your totes before you book.`,
    },
    {
      question: `Which parts of ${city} do installers cover?`,
      answer: zips.length
        ? `ZIP codes including ${zips.slice(0, 6).join(", ")}. Enter yours in the designer to see who builds near you.`
        : "Enter your ZIP code in the designer to see who builds near you.",
    },
    {
      question: "Can I build a tote rack myself instead?",
      answer: `Yes. Plans for the same racks are ${PLANS_PRICES.allAccess}, paid once: a cut list, a shopping list and every step in 3D.`,
    },
  ];
}

const STEPS = [
  { title: "Design it in 3D", body: "Measure your wall, pick the totes and the size. You see the finished rack before you book." },
  { title: "Pick a date", body: "Choose an install day and pay the deposit. The installer's price and the deposit show before you pay." },
  { title: "They build it on site", body: "Your installer cuts, assembles and sets the rack in your garage, basement or shed." },
  { title: "Pay the balance", body: "The rest is due on installation day, once the rack is in." },
];

const INCLUDED: [string, string][] = [
  ["A rack sized to your wall", "Every rack is designed for your space in the 3D tool first, so the totes and the clearances fit."],
  ["A 2×4 frame built for full totes", "2×4 framing with plywood or 2×4 rails and star-drive construction screws, made for 27-gallon totes fully loaded."],
  ["A cut plan with nothing missed", "Lumber cuts worked out for little waste, with the screw counts and the full materials list."],
  ["A deposit that holds your date", "You see the deposit before you pay it. The balance is due on installation day."],
];

// ── Pieces ───────────────────────────────────────────────────────────────

function firstName(installer: RegionInstaller): string {
  return installerDisplayName(installer).split(" ")[0];
}

function jobsLine(installer: RegionInstaller): string {
  const n = installer.completed_jobs ?? 0;
  if (n === 0) return "New to Storage Network";
  return `${n} ${n === 1 ? "job" : "jobs"} completed`;
}

/** The installer's own ZIP codes in this city first, then the city's */
function primaryZips(installer: RegionInstaller, cityZips: string[]): string[] {
  const own = installer.service_zips ?? [];
  const inCity = own.filter((z) => cityZips.includes(z));
  return (inCity.length ? inCity : own.length ? own : cityZips).slice(0, 4);
}

function Avatar({ installer, large = false }: { installer: RegionInstaller; large?: boolean }) {
  const name = installerDisplayName(installer);
  const size = large ? "h-14 w-14 text-2xl" : "h-11 w-11 text-lg";
  return installer.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={installer.avatar_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-[#0E1A2B] font-extrabold text-[#FFC42E]`} aria-hidden>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** The city's top installer as a job ticket: who builds it, how many jobs, where */
function JobTicket({ installer, city, zips, href }: { installer: RegionInstaller; city: string; zips: string[]; href: string }) {
  const name = installerDisplayName(installer);
  return (
    <div className="rounded-2xl bg-white p-6 text-[#0E1A2B] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)]">
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-dashed border-[#DCE3EC] pb-3">
        <p className="text-base font-semibold text-[#56657B]">Install ticket</p>
        <p className="text-base font-semibold text-[#56657B]">{city}</p>
      </div>
      <div className="mt-5 flex items-center gap-4">
        <Avatar installer={installer} large />
        <div className="min-w-0">
          <p className="text-base font-semibold text-[#56657B]">Built by</p>
          <p className="truncate text-2xl font-extrabold leading-tight">{name}</p>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 text-lg">
        <div>
          <dt className="text-base text-[#56657B]">Track record</dt>
          <dd className="font-bold">{jobsLine(installer)}</dd>
        </div>
        {zips.length > 0 && (
          <div>
            <dt className="text-base text-[#56657B]">Serves</dt>
            <dd className="font-bold tabular-nums">{zips.join(", ")}</dd>
          </div>
        )}
      </dl>
      <Link
        href={href}
        className="mt-6 flex min-h-12 items-center justify-center rounded-xl bg-[#0E1A2B] text-lg font-extrabold text-white hover:bg-[#1B2C45] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30"
      >
        Design with {name.split(" ")[0]}
      </Link>
    </div>
  );
}
