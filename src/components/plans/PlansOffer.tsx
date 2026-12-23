"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The offer at the top of the tote designer: what you do here, what paying
// gets you, and the price of the product the designer is on (27-gallon or
// Mini). Short on purpose, so the rack and its size controls are on the first
// screen. Who bought it shows from tablets up; on phones it's in the buy card.
// ═══════════════════════════════════════════════════════════════════════════

import { useLayoutEffect, useState } from "react";
import Image from "next/image";
import { PlanSampleLightbox } from "@/components/plans/PlanSample";
import { RACK_PHOTOS } from "@/lib/plan-rack-photos";
import { trackPlanEvent } from "@/lib/plan-events";
import { setDesignerProduct, useDesignerProduct } from "@/lib/designer-product";
import { designFromSearchParams, isMiniDesign } from "@/lib/tote-plans";
import type { DesignerProof } from "@/components/plans/PlansDesigner";

export default function PlansOffer({ price, miniPrice, proof }: { price: string; miniPrice: string; proof: DesignerProof }) {
  const [sampleOpen, setSampleOpen] = useState(false);
  const mini = useDesignerProduct() === "mini";
  // A link to a Mini design: its price before the first paint, not after the designer loads
  useLayoutEffect(() => {
    const design = designFromSearchParams(new URLSearchParams(window.location.search));
    setDesignerProduct(design && isMiniDesign(design) ? "mini" : "full");
  }, []);
  return (
    <div>
      <h1 className="max-w-3xl text-[20px] font-extrabold leading-tight sm:text-[40px]">Design a tote rack that fits your wall</h1>
      <p className="mt-0.5 max-w-2xl text-base leading-snug text-[#E1E7EF] sm:mt-1 sm:text-xl">
        Design it free. <strong className="text-white">Pay {mini ? miniPrice : price} once</strong> for the cut list, shopping list, printable PDF and 3D
        step-by-step guide, for every {mini ? "mini size" : "size"}, for life.{" "}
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
      <p className="mt-1.5 hidden text-base leading-snug text-[#C3CEDD] sm:block">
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
