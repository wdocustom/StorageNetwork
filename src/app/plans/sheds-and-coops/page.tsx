import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { Breadcrumbs, PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import { PlanGrid } from "@/components/plans/catalog/PlanGrid";
import { ZipCostsProvider } from "@/components/plans/catalog/ZipCosts";
import { getCategory, itemsInCategory, PLANS_HUB_PATH } from "@/lib/catalog";
import { catalogListJsonLd } from "@/lib/schema/catalog";
import { ldJson } from "@/lib/schema/tote-rentals";
import { HOMEOWNER_FAQ, STRUCTURES_PATH, structuresJsonLd } from "@/lib/schema/structures";
import { KIND_PAGES } from "@/lib/schema/structure-kinds";
import { DESIGN_UNLOCK_INCLUDES, DESIGN_UNLOCK_PRICE_TEXT, DESIGN_UNLOCK_SALE_ON, DESIGN_UNLOCK_SALE_TAG } from "@/lib/structures/design-unlock";
import { DesignPrice } from "@/components/structures/DesignPrice";
import { PRESETS } from "@/lib/structures/presets";
import { GetItBuilt, Questions } from "./parts";
import BuilderPitch from "@/components/structures/BuilderPitch";

// ═══════════════════════════════════════════════════════════════════════════
// /plans/sheds-and-coops — the Sheds & Coops category: design a shed or
// coop in 3D for free, $29 per design to take it with you (the paywall is
// in the designer itself). Was /sheds-and-coops, which redirects here; its
// installer side ($79/month designer) is its own page now, /pro.
// ═══════════════════════════════════════════════════════════════════════════

const TITLE = "DIY Shed & Chicken Coop Plans: Design in 3D, Free | Storage Network";
const DESCRIPTION = `Shed and chicken coop plans you size yourself in 3D. Every stud and rafter is drawn as you go and the materials are priced. ${DESIGN_UNLOCK_PRICE_TEXT} per design for the 3D build guide, cut list and printable plans.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ["shed designer", "chicken coop designer", "DIY shed plans", "DIY chicken coop plans", "shed plans", "chicken coop plans", "3D shed design", "build a shed", "build a chicken coop"],
  alternates: { canonical: STRUCTURES_PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: STRUCTURES_PATH, type: "website", siteName: "Storage Network", locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const STEPS = [
  { title: "Start from a size", text: "Garden sheds from 8 × 10 to a 12 × 16 workshop, coops for 4 to 20 hens. Or say how many birds and the coop sizes itself." },
  { title: "Make it yours", text: "Gable, saltbox, gambrel or lean-to roof. Doors, windows, a loft, a ramp, siding and colors. Change anything, any time, and undo it." },
  { title: "See what it takes", text: "Switch to the framing view to see every stud, header and rafter. The materials list counts each one and prices it at Home Depot." },
];

const FREE = ["Design as many sheds and coops as you like", "Turn it in 3D, see the framing and the floor plan", "The materials total as you design", "No account needed"];

export default function ShedsAndCoopsPage() {
  const category = getCategory("sheds-and-coops")!;
  const items = itemsInCategory(category.slug);
  const jsonLd = [...structuresJsonLd(), catalogListJsonLd("Shed & Chicken Coop Plans", STRUCTURES_PATH, DESCRIPTION, items)];

  return (
    <div className={`${legible.className} ${ui.page}`}>
      {jsonLd.map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(schema) }} />
      ))}
      <PlansHeader />
      <main>
        <div className={ui.wrap}>
          <Breadcrumbs
            trail={[
              { name: "DIY Plans", path: PLANS_HUB_PATH },
              { name: category.name, path: STRUCTURES_PATH },
            ]}
          />
          <section className="grid items-center gap-8 pb-10 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <h1 className={`${ui.h1} max-w-[16ch]`}>Design your shed or chicken coop in 3D, free</h1>
              <p className={`mt-4 max-w-[46ch] text-xl ${ui.muted}`}>
                Pick the size, the roof and where the doors go. The frame is drawn board by board as you change it, and the materials are priced as you go.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href="/plans/structures" className={ui.primary}>
                  Start designing
                </Link>
                <span className={`text-base ${ui.muted}`}>No account needed</span>
              </div>
            </div>
            <figure>
              <StructurePreview3D spec={PRESETS["shed-10x12"]} className="h-[clamp(280px,48vh,500px)] ring-1 ring-white/10" />
              <figcaption className={`mt-2 text-center text-base ${ui.muted}`}>A 10 × 12 storage shed, as the designer draws it. Drag to turn it.</figcaption>
            </figure>
          </section>

          <ZipCostsProvider>
            <section aria-labelledby="start">
              <h2 id="start" className={ui.h2}>
                Start from a plan
              </h2>
              <p className={`mb-5 mt-2 max-w-[60ch] ${ui.muted}`}>Each opens in the designer. Change the size, roof, doors and colors from there.</p>
              <PlanGrid items={items} showCategory={false} />
            </section>
          </ZipCostsProvider>

          <section aria-labelledby="how" className="mt-16">
            <h2 id="how" className={ui.h2}>
              How it works
            </h2>
            <ol className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="border-t-4 border-[#FFC42E]/70 pt-3">
                  <span aria-hidden className="text-base font-bold text-[#FFC42E]">
                    Step {i + 1}
                  </span>
                  <b className="mt-0.5 block text-xl font-extrabold">{s.title}</b>
                  <p className={`mt-1 ${ui.muted}`}>{s.text}</p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="price" className="mt-16">
            <h2 id="price" className={`${ui.h2} max-w-[30ch]`}>
              Free to design. <DesignPrice /> when you&apos;re ready to take it with you.
            </h2>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className={`p-6 ${ui.panel}`}>
                <p className="text-xl font-extrabold">Free</p>
                <ul className="mt-3 space-y-2">
                  {FREE.map((line) => (
                    <li key={line} className={`flex gap-2 ${ui.muted}`}>
                      <Check className="mt-1.5 h-5 w-5 flex-none text-emerald-400" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border-2 border-[#FFC42E]/60 bg-[#13233A] p-6">
                <p className="text-xl font-extrabold">
                  <DesignPrice strikeClass="text-slate-400" /> <span className={`text-lg font-semibold ${ui.muted}`}>per design, once</span>
                </p>
                {DESIGN_UNLOCK_SALE_ON && (
                  <p className="mt-2 inline-block rounded-full bg-[#FFC42E]/15 px-2.5 py-1 text-xs font-bold text-[#FFC42E]">{DESIGN_UNLOCK_SALE_TAG}</p>
                )}
                <ul className="mt-3 space-y-2">
                  {DESIGN_UNLOCK_INCLUDES.map((line) => (
                    <li key={line} className={`flex gap-2 ${ui.muted}`}>
                      <Check className="mt-1.5 h-5 w-5 flex-none text-emerald-400" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
                <p className={`mt-3 text-base ${ui.faint}`}>Press Share or PDF in the designer when the design is ready.</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="kinds" className="mt-16">
            <h2 id="kinds" className={ui.h2}>
              Before you build
            </h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {Object.values(KIND_PAGES).map((k) => (
                <Link key={k.slug} href={k.path} className={`group p-5 ${ui.panel} hover:border-[#FFC42E]/60`}>
                  <b className="block text-xl font-extrabold group-hover:text-[#FFC42E]">{k.kind === "coop" ? "Building a chicken coop" : "Building a shed"}</b>
                  <span className={`mt-1 block ${ui.muted}`}>{k.kind === "coop" ? "Space per hen, nest boxes, roosts and ventilation, with the coop plans." : "Roof styles, floors, doors and permits, with the shed plans."}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-8">
          <GetItBuilt kind="shed" startHref="/plans/structures" startLabel="Start your design" heading="Know someone who can build it?" />
        </div>
        <Questions faq={HOMEOWNER_FAQ} />

        <div className={ui.wrap}>
          <BuilderPitch className="mt-4" />
        </div>
      </main>
      <PlansFooter />
    </div>
  );
}
