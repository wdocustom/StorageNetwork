// /moving-guides — every market with published guides, by state.

import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import SiteHero, { siteStyle } from "@/components/sites/SiteHero";
import { DISPLAY, networkLook, pageLook } from "@/lib/site-look";
import { guidePath } from "@/lib/moving-guides";
import type { PublishedGuide } from "@/lib/server/moving-guides";
import { cachedGuides } from "./data";
import { SiteHeader } from "./Parts";
import ZipSearch from "@/app/tote-rentals/ZipSearch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Moving guides by city: totes, checklists and costs | Storage Network",
  description:
    "Practical, local moving guides: how many moving totes you need, plastic totes vs cardboard boxes, seasonal moving tips and week-by-week checklists, with live prices from local tote rental businesses.",
  alternates: { canonical: "/moving-guides" },
};

export default async function MovingGuidesHub() {
  const guides = await cachedGuides().catch(() => [] as PublishedGuide[]);
  const markets = new Map<string, { slug: string; city: string; state: string; stateCode: string; guides: PublishedGuide[] }>();
  for (const g of guides) {
    const m = markets.get(g.market) ?? { slug: g.market, city: g.facts.market.city, state: g.facts.market.stateName, stateCode: g.facts.market.stateCode, guides: [] };
    m.guides.push(g);
    markets.set(g.market, m);
  }
  const byState = new Map<string, (typeof markets extends Map<string, infer V> ? V : never)[]>();
  for (const m of [...markets.values()].sort((a, b) => b.guides.length - a.guides.length || a.city.localeCompare(b.city))) {
    byState.set(m.state, [...(byState.get(m.state) ?? []), m]);
  }

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`} style={siteStyle(pageLook("route"), "#FFC42E")}>
      <SiteHero
        look={pageLook("route")}
        brand="#FFC42E"
        headline={"Moving guides, city by city"}
        line={"How many totes you need, when to book and what to pack first, with live local prices."}
        bar={<div className="mx-auto max-w-6xl px-4 py-3 sm:py-4"><SiteHeader crumbs={[{ href: "/tote-rentals", label: "Tote rentals" }]} /></div>}
      >
        <div className="mt-6 max-w-md">
          <ZipSearch />
        </div>
      </SiteHero>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        {byState.size === 0 ? (
          <p className="text-lg">The first guides are being written. Meanwhile, <Link href="/tote-rentals" className="font-bold underline">find tote rentals near you</Link>.</p>
        ) : (
          [...byState.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([state, ms]) => (
            <section key={state} className="mb-10">
              <h2 className="text-[24px] font-extrabold">{state}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {ms.map((m) => (
                  <li key={m.slug} className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
                    <Link href={guidePath(m.slug)} className="text-xl font-extrabold hover:underline">
                      {m.city}, {m.stateCode}
                    </Link>
                    <ul className="mt-2 space-y-1">
                      {m.guides.slice(0, 4).map((g) => (
                        <li key={g.slug}>
                          <Link href={guidePath(g.market, g.slug)} className="text-[15px] text-[#3F5068] underline underline-offset-2 hover:text-[#0E1A2B]">
                            {g.title.replace(/\{\{\s*city\s*\}\}/g, m.city).replace(/\{\{[^}]*\}\}/g, "")}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </main>
    </div>
  );
}
