// /moving-guides/<market> — every guide for one market, who delivers there,
// and the tote calculator. Indexable once it has a published guide.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { legible } from "@/app/fonts/legible";
import { formatCents } from "@/lib/tote-business";
import { fillTokens, guidePath, GUIDES_PATH } from "@/lib/moving-guides";
import { cachedGuides, marketLive, shortDate, tokenValues, TOPIC_LABEL } from "../data";
import { OperatorCards, SiteHeader } from "../Parts";
import GuideLeadForm from "../GuideLeadForm";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ market: string }> };

async function load(market: string) {
  if (!/^[a-z0-9-]{3,80}$/.test(market)) return null;
  const guides = await cachedGuides(market).catch(() => []);
  if (!guides.length) return null;
  const live = await marketLive(market).catch(() => null);
  return { guides, businesses: live?.businesses ?? [], facts: guides[0].facts.market };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { market } = await params;
  const data = await load(market);
  if (!data) return { title: "Not found", robots: { index: false } };
  const where = `${data.facts.city}, ${data.facts.stateCode}`;
  return {
    title: `${where} moving guides: totes, checklists and costs | Storage Network`,
    description: `Practical guides for moving in ${where}: how many totes you need, totes vs boxes, timing and checklists, with live prices from local tote rental businesses.`,
    alternates: { canonical: guidePath(market) },
    robots: data.businesses.length ? undefined : { index: false },
  };
}

export default async function MarketGuidesPage({ params }: Props) {
  const { market } = await params;
  const data = await load(market);
  if (!data) notFound();
  const { guides, businesses, facts } = data;
  const t = tokenValues(facts.city, businesses);
  const featured = businesses[0];
  const prices = businesses.map((b) => b.fromCents).filter((c): c is number => c !== null);

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-5 sm:pb-16">
          <SiteHeader crumbs={[{ href: GUIDES_PATH, label: "Moving guides" }]} />
          <h1 className="mt-10 text-[36px] font-extrabold leading-[1.1] tracking-tight sm:text-[50px]">Moving in {facts.city}</h1>
          <p className="mt-4 max-w-xl text-xl text-[#C3CEDD]">
            Guides for a move in {facts.city}, {facts.stateName}
            {facts.nearbyTowns.length > 0 && ` and nearby towns like ${facts.nearbyTowns.slice(0, 3).join(", ")}`}
            {prices.length > 0 && `, with moving totes delivered from ${formatCents(Math.min(...prices))}`}.
          </p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <ul className="grid gap-3 sm:grid-cols-2">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={guidePath(market, g.slug)} className="block h-full rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC] hover:ring-[#0E1A2B]">
                <span className="text-xs font-bold uppercase tracking-[0.15em] text-[#8A6A00]">{TOPIC_LABEL[g.topic]}</span>
                <span className="mt-1 block text-xl font-extrabold leading-snug">{fillTokens(g.title, t)}</span>
                <span className="mt-2 block text-[15px] text-[#3F5068]">{fillTokens(g.metaDescription, t)}</span>
                <span className="mt-2 block text-sm text-[#56657B]">Updated {shortDate(g.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>

        {businesses.length > 0 && (
          <section className="mt-14">
            <h2 className="mb-4 text-[26px] font-extrabold">Who delivers moving totes in {facts.city}</h2>
            <OperatorCards businesses={businesses} city={facts.city} guideSlug={`${market}-hub`} />
          </section>
        )}

        <section className="mt-14">
          <GuideLeadForm
            city={facts.city}
            guideId={guides[0].id}
            path={guidePath(market)}
            packages={(featured?.packages ?? []).map((p) => ({ name: p.name, toteCount: p.toteCount, fromLabel: p.tiers[0] ? formatCents(p.tiers[0].price_cents) : null }))}
            businessName={featured?.name ?? null}
            waitlist={!businesses.length}
          />
        </section>

        <p className="mt-12 text-lg">
          <Link href={`/tote-rentals/${market}`} className="font-bold underline underline-offset-4">
            Tote rentals in {facts.city}
          </Link>
          {" · "}
          <Link href={GUIDES_PATH} className="font-bold underline underline-offset-4">
            Guides for other cities
          </Link>
        </p>
      </main>
    </div>
  );
}
