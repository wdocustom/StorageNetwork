"use client";

// "Why mine costs more": a plain, factual installed-vs-kit comparison, a DM
// reply for "I saw one cheaper on Marketplace", and a shortcut to the
// generator's Built to Last angle.

import { Scale, Sparkles } from "lucide-react";
import { COMPARISON, cheaperReply, comparisonText, type Installer } from "@/lib/marketing-playbook";
import { card, CardHead, CopyText, secondaryBtn } from "./ui";

export default function WhyMineCard({ installer, onQualityPost }: { installer: Installer; onQualityPost: () => void }) {
  return (
    <section className={card} aria-label="Why mine costs more">
      <CardHead
        icon={<Scale className="h-5 w-5" />}
        title="Why mine costs more"
        desc="When someone compares you to a cheaper kit, don't drop your price. Show them the difference."
      />
      <div className="mt-4 overflow-hidden rounded-xl ring-1 ring-slate-800">
        <div className="grid grid-cols-2 bg-slate-950/70 text-[11px] font-bold uppercase tracking-wider">
          <span className="px-3 py-2 text-yellow-400">Mine</span>
          <span className="px-3 py-2 text-slate-500">Typical kit</span>
        </div>
        {COMPARISON.map((c) => (
          <div key={c.mine} className="grid grid-cols-2 border-t border-slate-800 text-sm">
            <span className="px-3 py-2 font-semibold text-white">{c.mine}</span>
            <span className="px-3 py-2 text-slate-400">{c.kit}</span>
          </div>
        ))}
      </div>
      <CopyText title="Comparison to post or send" text={comparisonText(installer)} />
      <CopyText title={"Reply to \u201cI saw one cheaper on Marketplace\u201d"} text={cheaperReply(installer)} />
      <button type="button" onClick={onQualityPost} className={`${secondaryBtn} mt-4 w-full`}>
        <Sparkles className="h-4 w-4 text-yellow-400" /> Write a post with the Built to Last angle
      </button>
    </section>
  );
}
