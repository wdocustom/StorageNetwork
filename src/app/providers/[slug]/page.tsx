// /providers/<slug> — a tote rental business's profile on the main domain,
// for search: its name, where it's based and its phone (the same NAP its
// JSON-LD and Google Business Profile carry), every city and ZIP it
// delivers to (each city linking to its page there), its live prices,
// delivery windows, finished rentals and reviews. Booking happens on its
// own site (<slug>.storage-network.app), which every Book button opens.
//
// Live, paid-up businesses only; drafts and demo businesses are 404s.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { ToteGrid } from "@/components/totes/ToteArt";
import { StarRow } from "@/components/totes/Stars";
import SiteHero, { SiteButton, SiteSteps, siteStyle } from "@/components/sites/SiteHero";
import { DISPLAY } from "@/lib/site-look";
import { formatCents } from "@/lib/tote-business";
import { providerProfile } from "@/lib/server/tote-rental-cities";
import { ldJson, providerJsonLd } from "@/lib/schema/tote-rentals";

export const revalidate = 3600;
export const dynamicParams = true;

const BASE = "https://storage-network.app";
type Props = { params: Promise<{ slug: string }> };

const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await providerProfile(slug).catch(() => null);
  if (!p) return { title: "Not found", robots: { index: false } };
  const where = [p.homeCity, p.state].filter(Boolean).join(", ");
  const title = `${p.name}: moving tote rentals${where ? ` in ${where}` : ""} | Storage Network`;
  const cities = p.cities.slice(0, 4).map((c) => c.city);
  const description = `${p.name} delivers reusable moving totes${cities.length ? ` to ${cities.join(", ")}${p.cities.length > 4 ? " and nearby" : ""}` : ""}${p.fromCents !== null ? `, from ${formatCents(p.fromCents)}` : ""}.${p.rating ? ` Rated ${p.rating.value.toFixed(1)} by ${p.rating.count} customers.` : ""} Prices, delivery windows and reviews.`;
  return {
    title,
    description,
    alternates: { canonical: `/providers/${p.slug}` },
    openGraph: { title, description, url: `${BASE}/providers/${p.slug}`, type: "website" },
  };
}

export default async function ProviderPage({ params }: Props) {
  const { slug } = await params;
  const p = await providerProfile(slug).catch(() => null);
  if (!p) notFound();
  const home = p.cities[0] ?? null;
  const where = [p.homeCity, p.state].filter(Boolean).join(", ");
  const schema = providerJsonLd(
    {
      id: `${BASE}/providers/${p.slug}#business`,
      url: `${BASE}/providers/${p.slug}`,
      name: p.name,
      description: p.tagline,
      logoUrl: p.logoUrl,
      phone: p.phone,
      email: null,
      city: p.homeCity,
      state: p.state,
      areaServed: p.cities.map((c) => ({ city: c.city, stateCode: c.stateCode })),
      zips: p.serviceZips,
      packages: p.packages.map((x) => ({ name: x.name, tote_count: x.toteCount, description: x.description, pricing_tiers: x.tiers })),
      reviews: p.reviews,
      rating: p.rating,
      faqs: [],
      sameAs: [p.url, ...p.sameAs],
    },
    home && { slug: home.slug, city: home.city, stateCode: home.stateCode },
  );

  return (
    <div className={`${legible.className} min-h-screen bg-[var(--page)] text-[#0E1A2B]`} style={siteStyle(p.look, p.color)}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      <SiteHero
        look={p.look}
        brand={p.color}
        headline={p.name}
        line={p.tagline ?? `Moving totes, dropped at your door and picked up when you're done${where ? `. Based in ${where}` : ""}.`}
        bar={
          <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:py-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto" />
            </Link>
            <ol className="hidden items-center gap-2 text-sm font-semibold sm:flex">
              <li>
                <Link href="/tote-rentals" className="underline-offset-4 hover:underline">
                  Tote rentals
                </Link>
              </li>
              {home && (
                <li>
                  ›{" "}
                  <Link href={`/tote-rentals/${home.slug}`} className="underline-offset-4 hover:underline">
                    {home.city}
                  </Link>
                </li>
              )}
            </ol>
          </nav>
        }
      >
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-lg">
          {p.rating && (
            <span className="inline-flex items-center gap-2">
              <StarRow rating={p.rating.value} size={20} />
              <strong>{p.rating.value.toFixed(1)}</strong>
              <span>
                {p.rating.count} review{p.rating.count === 1 ? "" : "s"}
              </span>
            </span>
          )}
          {p.completedJobs > 0 && <span>{p.completedJobs === 1 ? "1 rental" : `${p.completedJobs} rentals`} finished</span>}
          {p.phone && (
            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="font-bold underline underline-offset-4">
              {p.phone}
            </a>
          )}
        </div>
        <SiteButton href={p.url} look={p.look} brand={p.color}>
          Book with {p.name}
        </SiteButton>
      </SiteHero>
      <SiteSteps steps={p.look.steps} />

      <main className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:py-16">
        {p.packages.length > 0 && (
          <section aria-labelledby="prices">
            <h2 id="prices" className="text-[32px] leading-tight sm:text-[40px]" style={DISPLAY}>
              Prices
            </h2>
            <ul className="mt-5 divide-y divide-[var(--line)] rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]">
              {p.packages.map((x) => (
                <li key={x.name} className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-[1fr_170px_auto] sm:items-center">
                  <div>
                    <p className="text-xl font-extrabold">{x.name}</p>
                    <p className="text-[#3F5068]">{x.toteCount} totes</p>
                  </div>
                  <ToteGrid count={x.toteCount} lid={p.color} className="w-full max-w-[230px]" />
                  <ul className="flex gap-6 sm:min-w-[210px] sm:justify-end">
                    {x.tiers.map((t) => (
                      <li key={t.duration_days} className="sm:text-right">
                        <span className="block text-[30px] leading-none tabular-nums" style={DISPLAY}>
                          {formatCents(t.price_cents)}
                        </span>
                        <span className="text-[#3F5068]">{span(t.duration_days)}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            {(p.timeWindows.length > 0 || p.minNoticeDays > 0) && (
              <p className="mt-4 text-lg text-[#3F5068]">
                {p.timeWindows.length > 0 && <>Drop-off and pickup windows: {p.timeWindows.join(", ")}. </>}
                {p.minNoticeDays > 0 && <>Book at least {p.minNoticeDays} {p.minNoticeDays === 1 ? "day" : "days"} ahead.</>}
              </p>
            )}
          </section>
        )}

        {p.cities.length > 0 && (
          <section aria-labelledby="areas">
            <h2 id="areas" className="text-[32px] leading-tight sm:text-[40px]" style={DISPLAY}>
              Where {p.name} delivers
            </h2>
            <ul className="mt-5 flex flex-wrap gap-2">
              {p.cities.map((c) => (
                <li key={c.slug}>
                  <Link
                    // A long list: prefetching every city fires dozens of requests per view
                    prefetch={false}
                    href={`/tote-rentals/${c.slug}`}
                    className="flex min-h-11 items-center rounded-[var(--r-btn)] bg-white px-4 font-bold ring-1 ring-[var(--line)] hover:ring-[var(--deep)]"
                  >
                    {c.city}, {c.stateCode}
                  </Link>
                </li>
              ))}
            </ul>
            {p.serviceZips.length > 0 && (
              <p className="mt-4 text-[15px] leading-relaxed text-[#56657B]">ZIP codes: {p.serviceZips.join(", ")}</p>
            )}
          </section>
        )}

        {p.reviews.length > 0 && (
          <section aria-labelledby="reviews">
            <h2 id="reviews" className="text-[32px] leading-tight sm:text-[40px]" style={DISPLAY}>
              Reviews
            </h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {p.reviews.map((r, i) => (
                <li key={i} className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)]">
                  <StarRow rating={r.rating} />
                  {r.body && <p className="mt-2">&ldquo;{r.body}&rdquo;</p>}
                  <p className="mt-2 text-sm text-[#56657B]">
                    {r.name} · {new Date(r.date).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="text-lg">
          <Link href="/tote-rentals" className="font-bold underline underline-offset-4">
            Find moving totes in another city
          </Link>
        </p>
      </main>
    </div>
  );
}
