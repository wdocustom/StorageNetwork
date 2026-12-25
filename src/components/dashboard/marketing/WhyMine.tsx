"use client";

// For "I saw one cheaper": a reply to send, and the honest comparison behind it.

import { COMPARISON, cheaperReply, comparisonText, type Installer } from "@/lib/marketing-playbook";
import { Card, secondaryBtn } from "@/components/dashboard/ui";
import { CopyText } from "./ui";

export default function WhyMine({ installer, onWrite }: { installer: Installer; onWrite: () => void }) {
  return (
    <>
      <Card title={"When they say \u201cI saw one cheaper\u201d"}>
        <p className="text-slate-300">Don&apos;t drop your price. Show them the difference.</p>
        <CopyText title="Send this" text={cheaperReply(installer)} />
      </Card>
      <Card title="Yours next to a kit">
        <dl className="divide-y divide-slate-800">
          {COMPARISON.map((c) => (
            <div key={c.mine} className="py-2.5">
              <dt className="font-bold text-white">{c.mine}</dt>
              <dd className="text-sm text-slate-400">Kit: {c.kit.charAt(0).toLowerCase() + c.kit.slice(1)}</dd>
            </div>
          ))}
        </dl>
        <CopyText title="The same list, to post or send" text={comparisonText(installer)} />
        <button type="button" onClick={onWrite} className={`${secondaryBtn} mt-3`}>
          Write a post about it
        </button>
      </Card>
    </>
  );
}
