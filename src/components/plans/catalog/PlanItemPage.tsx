import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, Clock, Gauge, Hammer, Ruler } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { GetItBuilt } from "@/app/plans/sheds-and-coops/parts";
import { Breadcrumbs, PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import TrackLink from "@/components/plans/catalog/TrackLink";
import PlanCard from "@/components/plans/catalog/PlanCard";
import { LOCAL_COSTS_ON, MaterialCost, ZipCostsControl, ZipCostsProvider } from "@/components/plans/catalog/ZipCosts";
import { categoryPath, designerHref, getCategory, getItem, isInstallable, itemPath, itemsInCategory, offerFor, PLANS_HUB_PATH, type CatalogItem } from "@/lib/catalog";
import { priceLabel, scopeNote, sizeLabel } from "@/lib/catalog/format";
import { skillLabel, timeLabel } from "@/lib/catalog/types";
import { catalogFacts, catalogFactsFor } from "@/lib/server/catalog-facts";
import { catalogItemJsonLd } from "@/lib/schema/catalog";
import { structurePreset } from "@/lib/catalog/engines";
import { PRESETS } from "@/lib/structures/presets";

// ═══════════════════════════════════════════════════════════════════════════
// A configurable plan's page — /plans/<category>/<item>
//
// What it is, the facts (size, skill, time, materials), what the plans
// include and their price, and one action: open the designer on this
// preset, free. "Get it built" only where the category (or item) is
// installable. Fixed plans (the chair, the jig) keep their own pages, which
// carry checkout and the purchased guide.
// ═══════════════════════════════════════════════════════════════════════════

/** The item under this category, published and configurable, or null. */
export function configurableItemAt(categorySlug: string, slug: string): CatalogItem | null {
  const item = getItem(slug);
  if (!item || item.status !== "published" || item.kind !== "configurable" || item.primaryCategory !== categorySlug) return null;
  return item;
}

export function planItemMetadata(item: CatalogItem): Metadata {
  const path = itemPath(item);
  const images = item.media.thumb ? [{ url: item.media.thumb, alt: item.media.alt }] : undefined;
  return {
    title: item.seo.title,
    description: item.seo.description,
    keywords: item.seo.keywords,
    alternates: { canonical: path },
    openGraph: { title: item.seo.title, description: item.seo.description, url: path, type: "website", siteName: "Storage Network", locale: "en_US", images },
    twitter: { card: "summary_large_image", title: item.seo.title, description: item.seo.description },
  };
}

export default async function PlanItemPage({ item }: { item: CatalogItem | null }) {
  if (!item) notFound();
  const category = getCategory(item.primaryCategory)!;
  const offer = offerFor(item);
  const facts = await catalogFacts(item);
  const design = designerHref(item) ?? categoryPath(category);
  const size = sizeLabel(item, facts);
  const skill = skillLabel(facts.skill);
  const time = timeLabel(facts);
  const preset = item.engine === "structure" ? structurePreset(item.kind === "configurable" ? item.preset : null) : null;
  const isStructure = !!preset;
  const word = preset && PRESETS[preset.start].kind === "coop" ? "coop" : "shed";
  const more = itemsInCategory(category.slug).filter((i) => i.slug !== item.slug).slice(0, 3);
  const moreFacts = await catalogFactsFor(more);

  return (
    <div className={`${legible.className} ${ui.page}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogItemJsonLd(item)) }} />
      <PlansHeader />
      <ZipCostsProvider>
        <main className={ui.wrap}>
          <Breadcrumbs
            trail={[
              { name: "DIY Plans", path: PLANS_HUB_PATH },
              { name: category.name, path: categoryPath(category) },
              { name: item.title, path: itemPath(item) },
            ]}
          />

          <section className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#2A3D5E] bg-[#1B2E4A]">
              {item.media.thumb ? (
                <Image src={item.media.thumb} alt={item.media.alt} fill priority sizes="(max-width: 1024px) 100vw, 640px" className="object-cover" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center px-8 text-center text-[#8FA0B8]">{item.media.alt}</span>
              )}
            </div>

            <div>
              <h1 className={ui.h1}>{item.title} Plans</h1>
              <p className={`mt-3 text-xl ${ui.muted}`}>{item.summary}</p>

              <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 text-lg sm:grid-cols-2">
                {size && (
                  <div className="flex gap-3">
                    <Ruler className="mt-1 h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
                    <div>
                      <dt className={`text-base ${ui.faint}`}>Size as shown</dt>
                      <dd>
                        {size}
                        <span className={`block text-base ${ui.faint}`}>Change it in the designer</span>
                      </dd>
                    </div>
                  </div>
                )}
                {skill && (
                  <div className="flex gap-3">
                    <Gauge className="mt-1 h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
                    <div>
                      <dt className={`text-base ${ui.faint}`}>Skill</dt>
                      <dd>{skill}</dd>
                    </div>
                  </div>
                )}
                {time && (
                  <div className="flex gap-3">
                    <Clock className="mt-1 h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
                    <div>
                      <dt className={`text-base ${ui.faint}`}>Build time</dt>
                      <dd>{time}</dd>
                    </div>
                  </div>
                )}
                {facts.materialsUsd !== undefined && (
                  <div className="flex gap-3">
                    <Hammer className="mt-1 h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
                    <div>
                      <dt className={`text-base ${ui.faint}`}>Materials at the store</dt>
                      <dd>
                        <MaterialCost slug={item.slug} national={facts.materialsUsd} />
                      </dd>
                    </div>
                  </div>
                )}
              </dl>
              {isStructure && LOCAL_COSTS_ON && (
                <div className="mt-4">
                  <ZipCostsControl />
                </div>
              )}

              <div className={`mt-6 p-5 ${ui.panel}`}>
                <p className="text-lg">
                  Free to design. Plans <b className="text-2xl font-extrabold text-[#FFC42E]">{priceLabel(offer)}</b>{" "}
                  <span className={ui.muted}>{scopeNote(offer)}</span>
                </p>
                <p className={`mt-1 text-base ${ui.muted}`}>{offer.tagline}</p>
                <TrackLink event="item_design_click" detail={item.slug} href={design} className={`${ui.primary} mt-4 w-full`}>
                  Design it free in 3D
                  <ArrowRight className="h-5 w-5" aria-hidden />
                </TrackLink>
                <p className={`mt-2 text-center text-base ${ui.faint}`}>No account needed. You pay only when you want the plans.</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="included" className="mt-14 max-w-3xl">
            <h2 id="included" className={ui.h2}>
              What the plans include
            </h2>
            <ul className="mt-4 space-y-3">
              {offer.includes.map((line) => (
                <li key={line} className="flex gap-3">
                  <Check className="mt-1.5 h-5 w-5 flex-none text-emerald-400" aria-hidden />
                  <span className={ui.muted}>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          {isInstallable(item) && !isStructure && (
            <section aria-labelledby="built" className={`mt-14 max-w-3xl p-6 ${ui.panel}`}>
              <h2 id="built" className="text-2xl font-extrabold">
                Rather have it built?
              </h2>
              <p className={`mt-2 ${ui.muted}`}>
                Storage Network installers build tote racks in many areas. Open the design, make it the size you want, and press <b className="text-white">Have it built</b>: we&apos;ll find an installer near you and price that exact rack.
              </p>
              <Link href={design} className={`${ui.secondary} mt-4`}>
                Open the design
              </Link>
            </section>
          )}
        </main>

        {isInstallable(item) && isStructure && (
          <div className="mt-6 [&_h2]:text-[28px]">
            <GetItBuilt kind={word} startHref={design} startLabel="Start from this design" heading={`Rather have your ${word} built?`} />
          </div>
        )}

        {more.length > 0 && (
          <section aria-labelledby="more" className={`${ui.wrap} mt-14`}>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="more" className={ui.h2}>
                More {category.name.toLowerCase()} plans
              </h2>
              <Link href={categoryPath(category)} className="font-semibold text-[#FFC42E] underline underline-offset-4">
                See all {category.name.toLowerCase()}
              </Link>
            </div>
            <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((m) => (
                <PlanCard key={m.slug} item={m} facts={moreFacts[m.slug]} showCategory={false} />
              ))}
            </ul>
          </section>
        )}
      </ZipCostsProvider>
      <PlansFooter />
    </div>
  );
}
