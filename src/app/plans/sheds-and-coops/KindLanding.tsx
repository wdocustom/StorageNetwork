import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { ldJson } from "@/lib/schema/tote-rentals";
import { kindJsonLd, type KindPage } from "@/lib/schema/structure-kinds";
import { DESIGN_UNLOCK_PRICE } from "@/lib/structures/design-unlock";
import { PRESETS } from "@/lib/structures/presets";
import { GetItBuilt, Questions, SiteFooter, SiteHeader, primary } from "./parts";
import BuilderPitch from "@/components/structures/BuilderPitch";

// ═══════════════════════════════════════════════════════════════════════════
// The DIY page for one kind (chicken coops, sheds): what to know, sizes to
// start from (each opens the designer on it), getting it built, questions.
// Content and JSON-LD: lib/schema/structure-kinds.
// ═══════════════════════════════════════════════════════════════════════════

export function kindMetadata(page: KindPage): Metadata {
  return {
    title: page.title,
    description: page.description,
    keywords: page.keywords,
    alternates: { canonical: page.path },
    openGraph: { title: page.title, description: page.description, url: page.path, type: "website", siteName: "Storage Network", locale: "en_US" },
    twitter: { card: "summary_large_image", title: page.title, description: page.description },
  };
}

export default function KindLanding({ page }: { page: KindPage }) {
  const design = `/plans/structures?kind=${page.kind}`;
  const word = page.kind === "coop" ? "coop" : "shed";
  return (
    <div className={`${legible.className} min-h-screen bg-slate-950 text-white`}>
      {kindJsonLd(page).map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(schema) }} />
      ))}
      <SiteHeader current={page.path} designHref={design} />
      <main>
        <section className="bg-slate-900 px-4 pb-10 pt-6 sm:px-[5vw] lg:pb-14">
          <div className="mx-auto grid max-w-[1200px] items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <h1 className="max-w-[18ch] text-[clamp(32px,5vw,56px)] font-extrabold leading-[1.03] text-white">{page.h1}</h1>
              <p className="mt-4 max-w-[48ch] text-lg text-slate-100">{page.intro}</p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href={design} className={primary}>
                  Design your {word}
                </Link>
                <span className="text-sm text-slate-200">
                  Free to design. {DESIGN_UNLOCK_PRICE} for the build guide and plans.
                </span>
              </div>
            </div>
            <div>
              <StructurePreview3D spec={PRESETS[page.sizes[0].preset]} className="h-[clamp(260px,40vh,420px)]" />
              <p className="mt-2 text-center text-xs text-slate-400">{page.sizes[0].name}. Drag to turn it.</p>
            </div>
          </div>
        </section>

        <section className="px-4 py-12 sm:px-[5vw]" aria-labelledby="sizes">
          <div className="mx-auto max-w-[1200px]">
            <h2 id="sizes" className="text-2xl font-extrabold text-white sm:text-3xl">
              Start from a size
            </h2>
            <p className="mt-2 max-w-[60ch] text-slate-200">Each opens in the designer. Change the size, roof, doors and colors from there.</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {page.sizes.map((s) => (
                <li key={s.preset}>
                  <Link href={`/plans/structures?start=${s.preset}`} className="group flex h-full flex-col rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-yellow-400/60">
                    <b className="text-lg font-extrabold text-white group-hover:text-yellow-300">{s.name}</b>
                    <span className="mt-1 flex-1 text-slate-200">{s.text}</span>
                    <span className="mt-3 text-sm font-bold text-yellow-300">Open in the designer</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-slate-900 px-4 py-12 sm:px-[5vw]" aria-labelledby="know">
          <div className="mx-auto max-w-[1200px]">
            <h2 id="know" className="text-2xl font-extrabold text-white sm:text-3xl">
              Before you build
            </h2>
            <dl className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
              {page.know.map((k) => (
                <div key={k.title} className="border-t-4 border-yellow-400/70 pt-3">
                  <dt className="text-lg font-extrabold text-white">{k.title}</dt>
                  <dd className="mt-1 text-slate-200">{k.text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 max-w-[62ch] text-slate-200">The designer checks all of this as you go and tells you what to change.</p>
            <Link href={design} className={`${primary} mt-5`}>
              Design your {word}
            </Link>
          </div>
        </section>

        <GetItBuilt kind={page.kind} startHref={design} heading={`Know someone who can build your ${word}?`} />

        <Questions faq={page.faq} />

        <div className="mx-auto max-w-[1200px] px-4 pb-12 sm:px-[5vw]">
          <BuilderPitch />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
