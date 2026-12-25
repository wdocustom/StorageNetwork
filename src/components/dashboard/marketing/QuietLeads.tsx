"use client";

// Messages for people who asked about a rack and went quiet: what's really
// going on, whether there's an offer, then a few versions to send.

import { useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import BottomDrawer from "@/components/build/BottomDrawer";
import type { Installer } from "@/lib/marketing-playbook";
import { OFFERS, REASONS, splitMessages, type Offer, type Reason } from "@/lib/post-writer";
import { logActivityClient } from "@/lib/activity-client";
import { Busy, Card, CopyButton, ErrorNote, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { Choices, PickRow } from "./ui";
import { useWriter } from "./useWriter";

const DiscountCodesCard = dynamic(() => import("@/components/dashboard/DiscountCodesCard"));

export default function QuietLeads({ installer, userId }: { installer: Installer & { business: string | null }; userId: string }) {
  const [reason, setReason] = useState<Reason>("circle-back");
  const [offer, setOffer] = useState<Offer>("none");
  const [codes, setCodes] = useState(false);
  const { script, busy, error, write, clear } = useWriter();

  const go = () =>
    write({
      mode: "followup",
      platform: "facebook-group",
      followUpHook: reason,
      followUpOffer: offer,
      city: installer.city,
      state: installer.state,
      bookingLink: installer.link,
      businessName: installer.business,
    });

  if (script) {
    const { messages, tips } = splitMessages(script);
    return (
      <div className="space-y-3">
        <p className="text-slate-300">Pick the one that sounds like you, and change anything that isn&apos;t true before you send it.</p>
        {messages.map((m) => (
          <Card key={m.title} title={m.title}>
            <p className="whitespace-pre-line break-words rounded-xl bg-slate-950 p-3.5 leading-relaxed text-white">{m.text}</p>
            <CopyButton text={m.text} label="Copy" className={`${secondaryBtn} mt-2.5`} onCopied={() => logActivityClient({ action: "social_generate", pagePath: "/dashboard/marketing", detail: { mode: "followup" } })} />
          </Card>
        ))}
        <Card title="When you send them">
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>Once they reply, send your booking link so they can design it and see the price.</li>
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <CopyButton text={installer.link} label="Copy your booking link" className={`${secondaryBtn} mt-3`} onCopied={() => logActivityClient({ action: "copy_link", pagePath: "/dashboard/marketing" })} />
        </Card>
        <ErrorNote>{error}</ErrorNote>
        <button type="button" onClick={go} disabled={busy} className={secondaryBtn}>
          <Busy on={busy}>Write new ones</Busy>
        </button>
        <button type="button" onClick={clear} className={`${quietBtn} w-full`}>
          Change the reason or offer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-slate-300">For people who messaged you about a rack and never booked. Quotes you&apos;ve already sent have their own messages on the Marketing page.</p>
      <section aria-labelledby="reason" className="overflow-hidden rounded-2xl bg-slate-900">
        <div className="px-4 pb-1 pt-4">
          <h2 id="reason" className="text-lg font-extrabold text-white">
            Why are you writing now?
          </h2>
          <p className="text-slate-300">Pick one that&apos;s true. People can tell.</p>
        </div>
        <div role="radiogroup" aria-labelledby="reason" className="divide-y divide-slate-800">
          {REASONS.map(([id, title, detail]) => (
            <PickRow key={id} on={reason === id} title={title} detail={detail} onClick={() => setReason(id)} />
          ))}
        </div>
      </section>
      <Card title="Want to offer something?">
        <Choices label="Offer" value={offer} options={OFFERS} onChange={setOffer} />
        {(offer === "10-off" || offer === "20-off") && (
          <div className="mt-3 rounded-xl bg-slate-950 p-3.5">
            <p className="text-slate-300">They&apos;ll need a discount code to use at checkout. Make one before you send this.</p>
            <button type="button" onClick={() => setCodes(true)} className={quietBtn}>
              Your discount codes
            </button>
          </div>
        )}
      </Card>
      <div className="sticky bottom-0 -mx-4 space-y-2 bg-slate-950 px-4 py-3">
        <ErrorNote>{error}</ErrorNote>
        <button type="button" onClick={go} disabled={busy} className={primaryBtn}>
          {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {busy ? "Writing them now" : "Write my messages"}
        </button>
      </div>
      <BottomDrawer isOpen={codes} onClose={() => setCodes(false)} title="Discount codes">
        <DiscountCodesCard userId={userId} embedded />
      </BottomDrawer>
    </div>
  );
}
