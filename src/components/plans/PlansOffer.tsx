"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The offer at the top of /plans: what $19 buys, then the proof, kept short
// enough that the designer still starts on the first screen of a phone.
// "See a sample guide" sits right beside the first price. Collapses on
// phones once someone is past the first step (.plans-intro on /plans).
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import Image from "next/image";
import { Box, FileDown, ListChecks, Star } from "lucide-react";
import { PlanSampleLightbox } from "@/components/plans/PlanSample";
import { RACK_PHOTOS } from "@/lib/plan-rack-photos";
import { trackPlanEvent } from "@/lib/plan-events";
import type { DesignerProof } from "@/components/plans/PlansDesigner";

const BULLETS = [
  { icon: Box, text: "3D build guide sized to your wall" },
  { icon: ListChecks, text: "Every cut, board & tool listed" },
  { icon: FileDown, text: "Printable PDF, instant download" },
] as const;

/** At most `max` characters, cut at a word: the quote here is one glance long. */
function shorten(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, t.lastIndexOf(" ", max - 1)).replace(/[,;:.\s]+$/, "")}…`;
}

export default function PlansOffer({ price, proof }: { price: string; proof: DesignerProof }) {
  const [sampleOpen, setSampleOpen] = useState(false);
  const quote = proof.quote;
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
      <ul className="mt-2 grid gap-0.5 sm:mt-3 sm:flex sm:gap-6">
        {BULLETS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2 text-base leading-snug text-[#C3CEDD] sm:text-lg">
            <Icon className="h-[18px] w-[18px] shrink-0 text-[#FFC42E]" aria-hidden />
            {text}
          </li>
        ))}
      </ul>

      {/* Proof, before anyone has to scroll */}
      <div className="mt-2.5 text-[15px] leading-snug text-[#C3CEDD] sm:mt-4 sm:text-base">
        {quote && (
          <figure className="m-0">
            <span className="mr-1.5 inline-flex gap-px align-[-1px]" role="img" aria-label={`${quote.rating} out of 5 stars`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} className={`h-3.5 w-3.5 ${i < quote.rating ? "fill-[#FFC42E] text-[#FFC42E]" : "text-[#2A3D5E]"}`} aria-hidden />
              ))}
            </span>
            <blockquote className="inline text-[#E1E7EF]">&ldquo;{shorten(quote.text, 64)}&rdquo;</blockquote>{" "}
            <figcaption className="inline whitespace-nowrap">— {quote.name}, verified buyer</figcaption>
          </figure>
        )}
        <p className={quote ? "mt-1" : ""}>
          <strong className="text-white">{proof.buyers} homeowners</strong> bought these plans ·{" "}
          <strong className="text-white">{proof.proInstalls} racks</strong> built by our pros
        </p>
      </div>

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
