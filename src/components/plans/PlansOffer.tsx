"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The offer at the top of /plans, in three lines: what it is, what $19 buys
// (with the sample guide right beside the price), and who bought it. Short on
// purpose, so the first question ("Which totes do you have?") is on the first
// screen of a phone. The full review and what's included are on the Plans
// step. Collapses on phones once someone is past the first step
// (.plans-intro on /plans).
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import Image from "next/image";
import { PlanSampleLightbox } from "@/components/plans/PlanSample";
import { RACK_PHOTOS } from "@/lib/plan-rack-photos";
import { trackPlanEvent } from "@/lib/plan-events";
import type { DesignerProof } from "@/components/plans/PlansDesigner";

export default function PlansOffer({ price, proof }: { price: string; proof: DesignerProof }) {
  const [sampleOpen, setSampleOpen] = useState(false);
  return (
    <div>
      <h1 className="max-w-3xl text-[24px] font-extrabold leading-tight sm:text-[40px]">DIY tote rack plans sized to your wall</h1>
      <p className="mt-1 max-w-2xl text-base leading-snug text-[#E1E7EF] sm:text-xl">
        <strong className="text-white">{price} once.</strong> Yours for life. Unlimited plans for every wall.{" "}
        <button
          type="button"
          onClick={() => {
            trackPlanEvent("sample", "interactive");
            setSampleOpen(true);
          }}
          className="font-bold text-[#FFC42E] underline underline-offset-4 hover:text-[#FFD35C]"
        >
          See a sample guide
        </button>
      </p>
      <p className="mt-1.5 text-[15px] leading-snug text-[#C3CEDD] sm:text-base">
        <strong className="text-white">{proof.buyers} homeowners</strong> bought these plans ·{" "}
        <strong className="text-white">{proof.proInstalls} racks</strong> built by our pros
      </p>

      {RACK_PHOTOS.length > 0 && (
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="Racks built from these plans">
          {RACK_PHOTOS.map((photo) => (
            <li key={photo.src} className="shrink-0">
              <Image
                src={photo.src}
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                sizes="140px"
                className="h-24 w-auto rounded-xl object-cover sm:h-32"
              />
            </li>
          ))}
        </ul>
      )}

      {sampleOpen && <PlanSampleLightbox tier="interactive" onClose={() => setSampleOpen(false)} />}
    </div>
  );
}
