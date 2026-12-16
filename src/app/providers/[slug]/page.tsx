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
import { StarRow } from "@/components/totes/Stars";
import { brandInk, formatCents } from "@/lib/tote-business";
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
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-4xl px-4 pb-12 pt-5 sm:pb-16">
          <nav className="flex items-center justify-between gap-4">
            <Link href="/" aria-label="Storage Network home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto" />
            </Link>
            <ol className="hidden items-center gap-2 text-sm text-[#C3CEDD] sm:flex">
              <li>
                <Link href="/tote-rentals" className="hover:text-white">
                  Tote rentals
                </Link>
              </li>
              {home && (
                <li>
                  › <Link href={`/tote-rentals/${home.slug}`} className="hover:text-white">{home.city}</Link>
                </li>
              )}
            </ol>
          </nav>
          <div className="mt-10 flex items-center gap-5">
            {p.plan === "network" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/Header_avatar_logo.png" alt="" className="h-20 w-20 shrink-0 rounded-full" />
            ) : p.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.logoUrl} alt="" className="h-20 w-20 shrink-0 rounded-2xl bg-white object-contain p-1" />
            ) : (
              <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-4xl font-black" style={{ background: p.color, color: brandInk(p.color) }}>
                {p.name.charAt(0)}
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-[34px] font-extrabold leading-[1.05] tracking-tight sm:text-[48px]">{p.name}</h1>
              <p className="mt-2 text-lg text-[#C3CEDD]">Moving tote rentals{where ? ` · ${where}` : ""}</p>
            </div>
          </div>
          {p.tagline && <p className="mt-5 max-w-2xl text-xl leading-relaxed text-[#C3CEDD]">{p.tagline}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-lg">
            {p.rating && (
              <span className="inline-flex items-center gap-2">
                <StarRow rating={p.rating.value} size={20} />
                <strong>{p.rating.value.toFixed(1)}</strong>
                <span className="text-[#C3CEDD]">
                  {p.rating.count} review{p.rating.count === 1 ? "" : "s"}
                </span>
              </span>
            )}
            {p.completedJobs > 0 && <span className="text-[#C3CEDD]">{p.completedJobs} rentals finished</span>}
            {p.phone && (
              <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="font-bold underline underline-offset-4">
                {p.phone}
              </a>
            )}
          </div>
          <a href={p.url} className="mt-8 inline-flex min-h-14 items-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
            Book with {p.name}
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-14 px-4 py-12 sm:py-16">
        {p.packages.length > 0 && (
          <section aria-labelledby="prices">
            <h2 id="prices" className="text-[28px] font-extrabold leading-tight">
              Prices
            </h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {p.packages.map((x) => (
                <li key={x.name} className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
                  <p className="text-xl font-extrabold">{x.name}</p>
                  <p className="text-[#3F5068]">
                    {x.toteCount} totes{x.description ? ` · ${x.description}` : ""}
                  </p>
                  <ul className="mt-3 space-y-1">
                    {x.tiers.map((t) => (
                      <li key={t.duration_days} className="flex justify-between text-lg">
                        <span>{span(t.duration_days)}</span>
                        <strong>{formatCents(t.price_cents)}</strong>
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
            <h2 id="areas" className="text-[28px] font-extrabold leading-tight">
              Where {p.name} delivers
            </h2>
            <ul className="mt-5 flex flex-wrap gap-2">
              {p.cities.map((c) => (
                <li key={c.slug}>
                  <Link
                    // A long list: prefetching every city fires dozens of requests per view
                    prefetch={false}
                    href={`/tote-rentals/${c.slug}`}
                    className="flex min-h-11 items-center rounded-xl bg-white px-4 font-bold ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B]"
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
            <h2 id="reviews" className="text-[28px] font-extrabold leading-tight">
              Reviews
            </h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {p.reviews.map((r, i) => (
                <li key={i} className="rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC]">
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
