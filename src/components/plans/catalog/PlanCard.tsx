import Image from "next/image";
import { Clock, Gauge, Ruler } from "lucide-react";
import { getCategory, itemPath, offerFor, type CatalogItem } from "@/lib/catalog";
import { priceLabel, scopeNote, sizeLabel } from "@/lib/catalog/format";
import { skillLabel, timeLabel, type PlanFacts } from "@/lib/catalog/types";
import TrackLink from "@/components/plans/catalog/TrackLink";
import type { PlanEvent } from "@/lib/plan-events";
import { MaterialCost } from "@/components/plans/catalog/ZipCosts";

// One plan in a grid: picture, what it is, the facts people decide on
// (size, skill, time, materials) and the plans price. The whole card opens
// the plan's page. Facts come from the server (catalog-facts), never typed
// into the card.

export default function PlanCard({ item, facts, showCategory = true, priority = false, track = "category_card" }: { item: CatalogItem; facts: PlanFacts; showCategory?: boolean; priority?: boolean; track?: PlanEvent }) {
  const offer = offerFor(item);
  const size = sizeLabel(item, facts);
  const skill = skillLabel(facts.skill);
  const time = timeLabel(facts);
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#2A3D5E] bg-[#13233A] transition hover:border-[#FFC42E]/60 focus-within:border-[#FFC42E]">
      <div className="relative aspect-[4/3] w-full bg-[#1B2E4A]">
        {item.media.thumb ? (
          <Image src={item.media.thumb} alt={item.media.alt} fill priority={priority} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px" className="object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center px-6 text-center text-base text-[#8FA0B8]">{item.media.alt}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {showCategory && <p className="text-sm font-bold uppercase tracking-wide text-[#FFC42E]">{getCategory(item.primaryCategory)?.name}</p>}
        <h3 className="mt-0.5 text-xl font-extrabold leading-snug text-white">
          {/* The link covers the card (one tab stop, one announcement) */}
          <TrackLink event={track} detail={item.slug} href={itemPath(item)} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {item.title}
          </TrackLink>
        </h3>
        <p className="mt-1 text-base text-[#C3CEDD]">{item.summary}</p>
        <ul className="mb-4 mt-3 space-y-1 text-base text-[#C3CEDD]">
          {size && (
            <li className="flex items-center gap-2">
              <Ruler className="h-4 w-4 flex-none text-[#8FA0B8]" aria-hidden />
              <span className="sr-only">Size: </span>
              {size}
              {item.kind === "configurable" && <span className="text-[#8FA0B8]">· resizable</span>}
            </li>
          )}
          {skill && (
            <li className="flex items-center gap-2">
              <Gauge className="h-4 w-4 flex-none text-[#8FA0B8]" aria-hidden />
              <span className="sr-only">Skill: </span>
              {skill}
            </li>
          )}
          {time && (
            <li className="flex items-center gap-2">
              <Clock className="h-4 w-4 flex-none text-[#8FA0B8]" aria-hidden />
              <span className="sr-only">Build time: </span>
              {time}
            </li>
          )}
        </ul>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-t border-[#2A3D5E] pt-3">
          {facts.materialsUsd !== undefined ? <MaterialCost slug={item.slug} national={facts.materialsUsd} className="text-base text-[#C3CEDD]" /> : <span />}
          <span className="text-base text-[#C3CEDD]">
            Plans <b className="text-xl font-extrabold text-[#FFC42E]">{priceLabel(offer)}</b> <span className="text-[#8FA0B8]">{scopeNote(offer)}</span>
          </span>
        </div>
      </div>
    </li>
  );
}
