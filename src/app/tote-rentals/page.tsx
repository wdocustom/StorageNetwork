// /tote-rentals — find moving totes near you. A ZIP search that lands on the
// city's page, every city a live rental business delivers to (by state),
// every rental business's profile (so each is two clicks from the home
// page), and a way in for people who'd run one.

import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { ldJson } from "@/lib/schema/tote-rentals";
import { formatCents } from "@/lib/tote-business";
import { legible } from "@/app/fonts/legible";
import { liveStorefronts, toteRentalDirectory, type DirectoryCity, type LiveStorefront } from "@/lib/server/tote-rental-cities";
import ZipSearch from "./ZipSearch";

// Rendered per request from cached data. `revalidate` never took effect
// here: the database client's no-store fetches made the page dynamic, so
// every visit read the database. The data cache below is what's shared;
// an error isn't cached (it throws), so the next visit tries again.
export const dynamic = "force-dynamic";

const directoryData = unstable_cache(
  async () => {
    const [cities, providers] = await Promise.all([toteRentalDirectory(), liveStorefronts()]);
    return { cities, providers };
  },
  ["tote-rentals-directory"],
  { revalidate: 600 },
);

export const metadata: Metadata = {
  title: "Moving tote rentals near you | Storage Network",
  description: "Rent sturdy, stackable moving totes from local businesses: delivered to your door and picked up when you're done. Find your city.",
  alternates: { canonical: "/tote-rentals" },
};

export default async function ToteRentalsDirectory() {
  const data = await directoryData().catch(() => ({ cities: [] as DirectoryCity[], providers: [] as LiveStorefront[] }));
  const cities = data.cities;
  const providers = [...data.providers].sort((a, b) => a.name.localeCompare(b.name));
  const byState = new Map<string, DirectoryCity[]>();
  for (const c of cities) byState.set(c.stateName, [...(byState.get(c.stateName) ?? []), c]);
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Cities with moving tote rentals",
      url: "https://storage-network.app/tote-rentals",
      numberOfItems: cities.length,
      itemListElement: cities.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: `Moving tote rentals in ${c.city}, ${c.stateCode}`,
        url: `https://storage-network.app/tote-rentals/${c.slug}`,
      })),
    },
  ];

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-4xl px-4 pb-14 pt-5 sm:pb-20">
          <nav>
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto" />
            </Link>
          </nav>
          <h1 className="mt-12 max-w-2xl text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-[56px]">Moving totes, delivered near you.</h1>
          <p className="mt-4 max-w-xl text-xl leading-relaxed text-[#C3CEDD]">
            Local businesses drop off sturdy, stackable totes and pick them up when you&apos;re moved in. No boxes, no tape.
          </p>
          <ZipSearch />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
        {cities.length > 0 && (
          <section aria-labelledby="cities">
            <h2 id="cities" className="text-[28px] font-extrabold leading-tight">
              Where you can book
            </h2>
            <div className="mt-6 space-y-8">
              {[...byState.entries()].map(([state, list]) => (
                <div key={state}>
                  <h3 className="text-lg font-extrabold text-[#3F5068]">{state}</h3>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {list.map((c) => (
                      <li key={c.slug}>
                        <Link
                          // A long list: prefetching every city fires dozens of requests per view
                          prefetch={false}
                          href={`/tote-rentals/${c.slug}`}
                          className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30"
                        >
                          {c.city}
                          {c.businesses > 1 && <span className="text-sm font-semibold text-[#56657B]">{c.businesses} businesses</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {providers.length > 0 && (
          <section className="mt-14" aria-labelledby="providers">
            <h2 id="providers" className="text-[28px] font-extrabold leading-tight">
              Rental businesses
            </h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {providers.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/providers/${p.slug}`}
                    className="block rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/30"
                  >
                    <span className="block text-lg font-extrabold">{p.name}</span>
                    <span className="block text-[#3F5068]">
                      {[p.homeCity ?? p.cities[0]?.city, p.cities.length > 1 ? `${p.cities.length} cities` : null].filter(Boolean).join(" · ")}
                      {p.fromCents !== null && <> · from {formatCents(p.fromCents)}</>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="mt-12 text-lg">
          Planning the move?{" "}
          <Link href="/moving-guides" className="font-bold underline underline-offset-4">
            Moving guides by city
          </Link>
          : how many totes you need, totes vs boxes, checklists.
        </p>

        <section className="mt-14 grid gap-6 rounded-2xl bg-[#0E1A2B] p-6 text-white sm:grid-cols-[1fr_auto] sm:items-center sm:p-8" aria-labelledby="operators">
          <div>
            <h2 id="operators" className="text-2xl font-extrabold">
              {cities.length ? "Not in your city yet?" : "Rent moving totes where you live"}
            </h2>
            <p className="mt-2 max-w-xl text-lg text-[#C3CEDD]">Start the tote rental business there. Your booking site, payments, scheduling and rental agreement are ready today.</p>
          </div>
          <Link href="/rentals" className="inline-flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-6 text-lg font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
            See how it works
          </Link>
        </section>
      </main>
    </div>
  );
}
