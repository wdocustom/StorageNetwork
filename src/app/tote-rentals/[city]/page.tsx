// /tote-rentals/<city-st> — moving tote rentals in a city, generated from the
// rental businesses that deliver there. With businesses: who to book (each
// links to its own booking site), and the network's other services for
// people moving in. Without: a recruiting page for that city, kept out of
// search results until someone serves it.
//
// A served page carries live data, so no two cities read alike: the featured
// business (based here, or covering most of the city), every package's
// price, delivery windows, finished rentals, ratings, and recent reviews
// from moves in this city. Each business links to its profile on this
// domain (/providers/<slug>) and to its booking site.

import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { StarRow } from "@/components/totes/Stars";
import { legible } from "@/app/fonts/legible";
import { brandInk, formatCents } from "@/lib/tote-business";
import { businessesForCity, resolveToteRentalCity, reviewsForCity, type CityRentalBusiness } from "@/lib/server/tote-rental-cities";
import { getInstallersForRegionSlug } from "@/lib/server/region-pages";
import { cityRentalsJsonLd, ldJson } from "@/lib/schema/tote-rentals";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";
import { fillTokens, guidePath } from "@/lib/moving-guides";
import { waitingDemandFor } from "@/lib/server/moving-guide-leads";
import { cachedGuidesCovering, tokenValues, TOPIC_LABEL } from "@/app/moving-guides/data";

// Rendered per request from cached data. `revalidate` never took effect
// here: the database client's no-store fetches made the page dynamic, so
// every visit read the database. The data cache below is what's shared.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }> };

// A failed businesses read throws, so it isn't cached: the next visit tries again.
const cityData = unstable_cache(
  async (slug: string) => {
    const city = resolveToteRentalCity(slug);
    if (!city) return null;
    const [businesses, installers] = await Promise.all([
      businessesForCity(city),
      getInstallersForRegionSlug(city.slug).catch(() => []),
    ]);
    const reviews = await reviewsForCity(city, businesses).catch(() => []);
    return { city, businesses, reviews, hasInstallers: installers.length > 0 };
  },
  ["tote-rental-city"],
  { revalidate: 600 },
);

async function load(slug: string) {
  const city = resolveToteRentalCity(slug);
  if (!city) return null;
  return cityData(city.slug).catch(() => ({
    city,
    businesses: [] as CityRentalBusiness[],
    reviews: [],
    hasInstallers: false,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "Not found", robots: { index: false } };
  const { city, businesses } = data;
  const where = `${city.city}, ${city.stateCode}`;
  if (!businesses.length) {
    return {
      title: `Start a tote rental business in ${where} | Storage Network`,
      description: `No one rents moving totes in ${city.city} on Storage Network yet. Start the first: booking site, payments and scheduling, ready today.`,
      robots: { index: false },
    };
  }
  const prices = businesses.map((b) => b.fromCents).filter((c): c is number => c !== null);
  const from = prices.length ? ` from ${formatCents(Math.min(...prices))}` : "";
  return {
    title: `Moving tote rentals in ${where} | Storage Network`,
    description: `Rent sturdy, stackable moving totes in ${city.city}, ${city.stateName}${from}: delivered to your door and picked up when you're done. Book online from ${businesses.length === 1 ? businesses[0].name : `${businesses.length} local rental businesses`}.`,
    alternates: { canonical: `/tote-rentals/${city.slug}` },
  };
}

const span = (days: number) => (days % 7 === 0 ? `${days / 7} wk${days === 7 ? "" : "s"}` : `${days} days`);

const steps = ["Pick a package and your dates", "Totes delivered to your door", "Pack, move, unpack", "Picked up when you're done, empty"];

export default async function ToteRentalCityPage({ params }: Props) {
  const { city: slug } = await params;
  const data = await load(slug);
  if (!data) notFound();
  const { city, businesses, reviews, hasInstallers } = data;
  const served = businesses.length > 0;
  const schema = served ? cityRentalsJsonLd(city, businesses, (slug) => businesses.find((b) => b.slug === slug)?.zipsHere ?? []) : [];
  const finished = businesses.reduce((n, b) => n + b.completedJobs, 0);
  // Moving guides that cover this city; for an unserved city, how many people asked
  const [guides, waiting] = await Promise.all([
    served ? cachedGuidesCovering(city.slug).catch(() => []) : Promise.resolve([]),
    served ? Promise.resolve(0) : waitingDemandFor(city.slug).catch(() => 0),
  ]);

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-4xl px-4 pb-14 pt-5 sm:pb-20">
          <nav className="flex items-center justify-between">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto" />
            </Link>
            <span className="rounded-full bg-[#FFC42E] px-3 py-1 text-sm font-extrabold text-[#0E1A2B]">{city.city}</span>
          </nav>
          {served ? (
            <>
              <h1 className="mt-12 max-w-2xl text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-[56px]">
                Moving totes in {city.city}, delivered.
              </h1>
              <p className="mt-4 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                Sturdy, stackable totes dropped at your door in {city.city}, {city.stateCode}, and picked up when you&apos;re done. No boxes, no tape.
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-12 max-w-2xl text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-[56px]">
                {city.city} needs a tote rental business.
              </h1>
              {waiting >= 2 && (
                <p className="mt-4 inline-block rounded-full bg-white/10 px-4 py-1.5 font-bold text-[#FFC42E]">
                  {waiting} people in {city.city} are waiting for tote delivery
                </p>
              )}
              <p className="mt-4 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
                No one rents moving totes in {city.city} on Storage Network yet. Be the first: your booking site, payments and scheduling are ready
                today.
              </p>
              <Link
                href={`/rentals/join?city=${encodeURIComponent(city.city)}`}
                className="mt-8 inline-flex min-h-14 items-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]"
              >
                Start renting totes in {city.city}
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
        {served ? (
          <>
            <h2 className="text-[28px] font-extrabold leading-tight">
              Book in {city.city}
            </h2>
            {finished > 0 && (
              <p className="mt-2 text-lg text-[#3F5068]">
                {finished} {finished === 1 ? "rental" : "rentals"} finished by {businesses.length === 1 ? businesses[0].name : "these businesses"}.
              </p>
            )}
            <ul className="mt-6 space-y-4">
              {businesses.map((b, i) => (
                <li key={b.slug} className={`rounded-2xl bg-white p-4 sm:p-5 ${i === 0 && businesses.length > 1 ? "ring-2 ring-[#FFC42E]" : "ring-1 ring-[#DCE3EC]"}`}>
                  {i === 0 && businesses.length > 1 && (
                    <span className="mb-3 inline-block rounded-full bg-[#FFC42E] px-3 py-0.5 text-sm font-extrabold">
                      {b.local ? `Based in ${city.city}` : `Covers the most of ${city.city}`}
                    </span>
                  )}
                  <div className="flex items-center gap-4">
                    {b.plan === "network" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src="/Header_avatar_logo.png" alt="" className="h-14 w-14 shrink-0 rounded-full" />
                    ) : b.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={b.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl object-contain" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-2xl font-black" style={{ background: b.color, color: brandInk(b.color) }}>
                        {b.name.charAt(0)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <Link href={b.profileUrl} className="block text-xl font-extrabold hover:underline">
                        {b.name}
                      </Link>
                      <span className="block text-[#3F5068]">
                        {b.tagline ?? (b.homeCity && !b.local ? `Based in ${b.homeCity}, delivering to ${city.city}` : `Delivering across ${city.city}`)}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#3F5068]">
                        {b.rating && (
                          <span className="inline-flex items-center gap-1.5">
                            <StarRow rating={b.rating.value} />
                            <span className="font-bold text-[#0E1A2B]">{b.rating.value.toFixed(1)}</span>({b.rating.count})
                          </span>
                        )}
                        {b.completedJobs > 0 && <span>{b.completedJobs} rentals finished</span>}
                      </span>
                    </span>
                    <a href={b.url} className="shrink-0 rounded-lg bg-[#FFC42E] px-4 py-2 font-extrabold hover:bg-[#FFD35C]">
                      Book
                    </a>
                  </div>
                  {b.packages.length > 0 && (
                    <table className="mt-4 w-full text-left text-[15px]">
                      <caption className="sr-only">{b.name} prices</caption>
                      <tbody>
                        {b.packages.map((p) => (
                          <tr key={p.name} className="border-t border-[#EEF1F5]">
                            <th scope="row" className="py-1.5 pr-3 font-bold">
                              {p.name} <span className="font-normal text-[#56657B]">· {p.toteCount} totes</span>
                            </th>
                            <td className="py-1.5 text-right">
                              {p.tiers.map((t) => `${formatCents(t.price_cents)} / ${span(t.duration_days)}`).join(" · ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {(b.timeWindows.length > 0 || b.minNoticeDays > 0) && (
                    <p className="mt-3 text-[15px] text-[#3F5068]">
                      {b.timeWindows.length > 0 && <>Delivery windows: {b.timeWindows.join(", ")}. </>}
                      {b.minNoticeDays > 0 && <>Book {b.minNoticeDays} {b.minNoticeDays === 1 ? "day" : "days"} ahead.</>}
                    </p>
                  )}
                  <Link href={b.profileUrl} className="mt-3 inline-block text-[15px] font-bold underline underline-offset-4">
                    About {b.name}
                  </Link>
                </li>
              ))}
            </ul>

            {reviews.length > 0 && (
              <section className="mt-14" aria-labelledby="reviews">
                <h2 id="reviews" className="text-[28px] font-extrabold leading-tight">
                  Recent moves in {city.city}
                </h2>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {reviews.map((r, i) => (
                    <li key={i} className="rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC]">
                      <StarRow rating={r.rating} />
                      {r.body && <p className="mt-2 text-[#0E1A2B]">&ldquo;{r.body}&rdquo;</p>}
                      <p className="mt-2 text-sm text-[#56657B]">
                        {r.name} ·{" "}
                        <Link href={`/providers/${r.businessSlug}`} className="underline">
                          {r.business}
                        </Link>{" "}
                        · {new Date(r.date).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {guides.length > 0 && (
              <section className="mt-14" aria-labelledby="guides">
                <h2 id="guides" className="text-[28px] font-extrabold leading-tight">
                  Moving guides for {city.city}
                </h2>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {guides.slice(0, 6).map((g) => (
                    <li key={`${g.market}/${g.slug}`}>
                      <Link href={guidePath(g.market, g.slug)} className="block h-full rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B]">
                        <span className="text-xs font-bold uppercase tracking-[0.15em] text-[#8A6A00]">{TOPIC_LABEL[g.topic]}</span>
                        <span className="mt-1 block text-lg font-extrabold leading-snug">{fillTokens(g.title, tokenValues(g.facts.market.city, businesses))}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <h2 className="mt-14 text-[28px] font-extrabold leading-tight">How it works</h2>
            <ol className="mt-5 grid gap-3 sm:grid-cols-2">
              {steps.map((s, i) => (
                <li key={s} className="flex items-center gap-3 text-lg">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E1A2B] font-extrabold text-[#FFC42E]">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>

            {/* The network's other services, for people moving in */}
            <section className="mt-14 rounded-2xl bg-[#0E1A2B] p-6 text-white sm:p-8">
              <h2 className="text-2xl font-extrabold">Moving in? Get organized for good.</h2>
              <p className="mt-2 max-w-xl text-lg text-[#C3CEDD]">
                When the moving totes go back, keep your own in a custom tote rack: garage, basement or closet.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {hasInstallers && (
                  <Link href={`/installers/${city.slug}`} className="inline-flex min-h-12 items-center rounded-xl bg-[#FFC42E] px-5 font-extrabold text-[#0E1A2B]">
                    Tote rack installers in {city.city}
                  </Link>
                )}
                <Link href={TOTE_RACKS_PATH} className="inline-flex min-h-12 items-center rounded-xl px-5 font-extrabold ring-2 ring-white/30 hover:ring-white">
                  Build your own rack
                </Link>
              </div>
            </section>
          </>
        ) : (
          <>
            <h2 className="text-[28px] font-extrabold leading-tight">Everything but the totes and a vehicle</h2>
            <ul className="mt-5 grid gap-2.5 text-lg sm:grid-cols-2">
              {[
                `Your booking site: ${city.slug.replace(/-[a-z]{2}$/, "")}.storage-network.app`,
                "Card payments straight to you",
                "Every drop-off and pickup on one dashboard",
                "Customer emails sent for you",
                "Printable flyers and tote labels",
                "Realtor closing-gift jobs in your area",
              ].map((x) => (
                <li key={x} className="flex items-start gap-2.5">
                  <Check className="mt-1 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden /> {x}
                </li>
              ))}
            </ul>
            <Link href="/rentals" className="mt-8 inline-block text-lg font-bold underline">
              See how it works
            </Link>
          </>
        )}
        <p className="mt-12 text-lg">
          <Link href="/tote-rentals" className="font-bold underline underline-offset-4">
            Find totes in another city
          </Link>
        </p>
      </main>
    </div>
  );
}
