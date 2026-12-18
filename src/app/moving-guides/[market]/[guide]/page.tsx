// /moving-guides/<market>/<guide> — an article written by the moving-guide
// engine (src/lib/server/moving-guides.ts) from live facts, with live
// blocks around it: who delivers and their current prices, the tote
// calculator and lead form, recent reviews. Prose uses tokens for prices
// so it never goes stale. A retired guide (no one delivers here any more)
// stays reachable but noindex, with the waitlist form instead of prices.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { ldJson } from "@/lib/schema/tote-rentals";
import { formatCents } from "@/lib/tote-business";
import { bookingLink, fillTokens, guidePath, GUIDES_PATH } from "@/lib/moving-guides";
import type { CityRentalBusiness } from "@/lib/server/tote-rental-cities";
import { cachedGuide, cachedGuides, marketLive, shortDate, tokenValues, TOPIC_LABEL } from "../../data";
import { OperatorCards, ReviewList, SiteHeader } from "../../Parts";
import GuideLeadForm from "../../GuideLeadForm";

export const dynamic = "force-dynamic";

const BASE = "https://storage-network.app";
type Props = { params: Promise<{ market: string; guide: string }> };

async function load(market: string, slug: string) {
  if (!/^[a-z0-9-]{3,80}$/.test(market) || !/^[a-z0-9-]{3,100}$/.test(slug)) return null;
  const guide = await cachedGuide(market, slug).catch(() => null);
  if (!guide) return null;
  const live = await marketLive(market).catch(() => null);
  const businesses: CityRentalBusiness[] = guide.status === "published" ? (live?.businesses ?? []) : [];
  return { guide, businesses, reviews: live?.reviews ?? [], cityName: guide.facts.market.city };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { market, guide: slug } = await params;
  const data = await load(market, slug);
  if (!data) return { title: "Not found", robots: { index: false } };
  const t = tokenValues(data.cityName, data.businesses);
  const live = data.guide.status === "published" && data.businesses.length > 0;
  return {
    title: `${fillTokens(data.guide.title, t)} | Storage Network`,
    description: fillTokens(data.guide.metaDescription, t),
    alternates: { canonical: guidePath(market, slug) },
    robots: live ? undefined : { index: false },
    openGraph: { type: "article", title: fillTokens(data.guide.title, t), description: fillTokens(data.guide.metaDescription, t), publishedTime: data.guide.publishedAt, modifiedTime: data.guide.updatedAt },
  };
}

export default async function GuidePage({ params }: Props) {
  const { market, guide: slug } = await params;
  const data = await load(market, slug);
  if (!data) notFound();
  const { guide, businesses, reviews, cityName } = data;
  const live = guide.status === "published" && businesses.length > 0;
  const t = tokenValues(cityName, businesses);
  const fill = (s: string) => fillTokens(s, t);
  const path = guidePath(market, slug);
  const featured = businesses[0];
  const siblings = (await cachedGuides(market).catch(() => [])).filter((g) => g.slug !== slug);
  const sameTopic = (await cachedGuides().catch(() => [])).filter((g) => g.topic === guide.topic && g.market !== market).slice(0, 6);
  const nearby = guide.facts.market.nearbyTowns;
  const packages = (featured?.packages ?? []).map((p) => ({ name: p.name, toteCount: p.toteCount, fromLabel: p.tiers[0] ? formatCents(p.tiers[0].price_cents) : null }));
  const form = <GuideLeadForm city={cityName} guideId={guide.id} path={path} packages={packages} businessName={featured?.name ?? null} waitlist={!live} />;
  // Where the live blocks go: the calculator early in "how many" guides
  const formAfter = guide.topic === "how-many" ? -1 : Math.min(2, guide.sections.length - 1);
  const pricesAfter = guide.topic === "how-many" ? 1 : 0;
  const reviewsAfter = Math.min(3, guide.sections.length - 1);

  const crumbs = [
    { href: GUIDES_PATH, label: "Moving guides" },
    { href: guidePath(market), label: cityName },
  ];
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: fill(guide.title),
      description: fill(guide.metaDescription),
      datePublished: guide.publishedAt,
      dateModified: guide.updatedAt,
      mainEntityOfPage: `${BASE}${path}`,
      author: { "@type": "Organization", name: "Storage Network", url: BASE },
      publisher: { "@type": "Organization", name: "Storage Network", logo: { "@type": "ImageObject", url: `${BASE}/brand-wordmark.png` } },
      about: { "@type": "City", name: `${cityName}, ${guide.facts.market.stateName}` },
      ...(featured ? { mentions: businesses.map((b) => ({ "@type": "LocalBusiness", name: b.name, url: `${BASE}${b.profileUrl}` })) } : {}),
    },
    guide.faq.length
      ? { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: guide.faq.map((f) => ({ "@type": "Question", name: fill(f.q), acceptedAnswer: { "@type": "Answer", text: fill(f.a) } })) }
      : null,
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [...crumbs, { href: path, label: fill(guide.title) }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${BASE}${c.href}` })),
    },
  ].filter(Boolean);

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x as never) }} />
      ))}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-5 sm:pb-16">
          <SiteHeader crumbs={crumbs} />
          <p className="mt-10 text-sm font-bold uppercase tracking-[0.2em] text-[#FFC42E]">{TOPIC_LABEL[guide.topic]}</p>
          <h1 className="mt-3 text-[34px] font-extrabold leading-[1.1] tracking-tight sm:text-[48px]">{fill(guide.title)}</h1>
          <p className="mt-4 text-sm text-[#C3CEDD]">
            Storage Network moving guides · Updated {shortDate(guide.updatedAt)}
            {live && ` · Prices shown live from ${businesses.length === 1 ? featured.name : `${businesses.length} local businesses`}`}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        {!live && (
          <p className="mb-8 rounded-2xl bg-[#FFF6D9] p-4 text-lg">
            No rental business delivers totes in {cityName} right now. The guide still applies; leave your email below and we&apos;ll tell you when someone does.
          </p>
        )}
        <p className="text-xl leading-relaxed">{fill(guide.intro)}</p>

        {live && featured && (
          <aside className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC]">
            <span className="min-w-0 flex-1 text-lg">
              <strong>{featured.name}</strong> delivers in {cityName}
              {featured.fromCents !== null && <> from {formatCents(featured.fromCents)}</>}
              {featured.minNoticeDays > 0 && <>, booked {featured.minNoticeDays}+ days ahead</>}.
            </span>
            <a href={bookingLink(featured.url, slug, "moving-guides")} className="rounded-xl bg-[#FFC42E] px-5 py-2.5 font-extrabold hover:bg-[#FFD35C]">
              Check dates
            </a>
          </aside>
        )}

        {formAfter === -1 && <div className="mt-8">{form}</div>}

        <article className="mt-4">
          {guide.sections.map((s, i) => (
            <section key={i}>
              <h2 className="mt-10 text-[26px] font-extrabold leading-tight">{fill(s.heading)}</h2>
              {s.paragraphs.map((p, j) => (
                <p key={j} className="mt-4 text-lg leading-relaxed text-[#1F2D40]">
                  {fill(p)}
                </p>
              ))}
              {s.bullets && s.bullets.length > 0 && (
                <ul className="mt-4 list-disc space-y-1.5 pl-6 text-lg text-[#1F2D40]">
                  {s.bullets.map((b, j) => (
                    <li key={j}>{fill(b)}</li>
                  ))}
                </ul>
              )}
              {live && i === pricesAfter && (
                <div className="mt-8">
                  <h3 className="mb-3 text-xl font-extrabold">Who delivers in {cityName}, and today&apos;s prices</h3>
                  <OperatorCards businesses={businesses} city={cityName} guideSlug={slug} />
                </div>
              )}
              {i === formAfter && <div className="mt-10">{form}</div>}
              {live && i === reviewsAfter && reviews.length > 0 && (
                <div className="mt-8">
                  <h3 className="mb-3 text-xl font-extrabold">From recent moves in {cityName}</h3>
                  <ReviewList reviews={reviews} />
                </div>
              )}
            </section>
          ))}
        </article>

        {guide.faq.length > 0 && (
          <section className="mt-14">
            <h2 className="text-[26px] font-extrabold">Questions</h2>
            <div className="mt-4 divide-y divide-[#DCE3EC] rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
              {guide.faq.map((f, i) => (
                <details key={i} className="group p-4" open={i === 0}>
                  <summary className="cursor-pointer text-lg font-bold">{fill(f.q)}</summary>
                  <p className="mt-2 text-lg leading-relaxed text-[#1F2D40]">{fill(f.a)}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {live && featured && (
          <section className="mt-14 rounded-2xl bg-[#0E1A2B] p-6 text-white sm:p-8">
            <h2 className="text-2xl font-extrabold">Ready to book totes in {cityName}?</h2>
            <p className="mt-2 text-lg text-[#C3CEDD]">Pick a package and your dates. Totes come to your door and get picked up when you&apos;re unpacked.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={bookingLink(featured.url, slug, "moving-guides")} className="inline-flex min-h-12 items-center rounded-xl bg-[#FFC42E] px-5 font-extrabold text-[#0E1A2B]">
                Book with {featured.name}
              </a>
              <Link href={`/tote-rentals/${market}`} className="inline-flex min-h-12 items-center rounded-xl px-5 font-extrabold ring-2 ring-white/30 hover:ring-white">
                All tote rentals in {cityName}
              </Link>
            </div>
          </section>
        )}

        {nearby.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-extrabold">Also covers</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {guide.covers.slice(1).map((c, i) => (
                <li key={c}>
                  <Link href={`/tote-rentals/${c}`} className="inline-block rounded-full bg-white px-3 py-1 text-[15px] ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B]">
                    {nearby[i] ?? c}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(siblings.length > 0 || sameTopic.length > 0) && (
          <section className="mt-12 grid gap-8 sm:grid-cols-2">
            {siblings.length > 0 && (
              <div>
                <h2 className="text-xl font-extrabold">More {cityName} guides</h2>
                <ul className="mt-3 space-y-2">
                  {siblings.map((g) => (
                    <li key={g.slug}>
                      <Link href={guidePath(g.market, g.slug)} className="text-lg font-bold underline underline-offset-4">
                        {fillTokens(g.title, { ...t, city: g.facts.market.city })}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {sameTopic.length > 0 && (
              <div>
                <h2 className="text-xl font-extrabold">In other cities</h2>
                <ul className="mt-3 space-y-2">
                  {sameTopic.map((g) => (
                    <li key={`${g.market}/${g.slug}`}>
                      <Link href={guidePath(g.market, g.slug)} className="text-lg underline underline-offset-4">
                        {g.facts.market.city}, {g.facts.market.stateCode}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
