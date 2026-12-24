"use client";

// On a booking that's short on totes or gear: customers whose pickup is close
// to its drop-off, and one tap to ask if they're ready early.

import { useState } from "react";
import { ChevronRight, Loader2, Mail, MessageSquare } from "lucide-react";
import type { ToteBusinessBooking } from "@/app/actions/tote-business";
import { isPacked } from "@/lib/tote-agenda";
import { gearText, type EarlyPickup, type GearShort } from "@/lib/tote-gear";
import { reachBtn, shortDay, smsHref, weekDay } from "./area-ui";

export default function EarlyPickups({
  found: { pickups, left },
  dropoff,
  auto,
  today,
  businessName,
  siteUrl,
  onAsk,
  onOpen,
}: {
  found: { pickups: EarlyPickup<ToteBusinessBooking>[]; left: GearShort[] };
  dropoff: string;
  auto: boolean;
  today: string;
  businessName: string;
  siteUrl: string;
  onAsk: (b: ToteBusinessBooking) => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const one = pickups.length === 1;
  return (
    <section aria-labelledby="early" className="rounded-2xl bg-slate-900 p-4">
      <h2 id="early" className="font-extrabold">
        {one ? "This pickup is close" : "These pickups are close"}
      </h2>
      <p className="mt-0.5 text-sm text-slate-300">
        {left.length ? `Back before ${weekDay(dropoff)}, you'd still need ${gearText(left)}.` : `Back before this drop-off on ${weekDay(dropoff)}, you have enough.`}
      </p>
      <ul className="mt-3 divide-y divide-slate-800">
        {pickups.map(({ booking: b, frees, sameDay }) => {
          const first = b.customer_name.split(" ")[0];
          const has = b.status === "delivered";
          const text = `Hi ${first}, it's ${businessName}. If you're done with your totes, we can pick them up early. Ready? Let us know here: ${siteUrl}/booking/${b.access_token}`;
          return (
            <li key={b.id} className="py-3 first:pt-0 last:pb-0">
              <button type="button" onClick={() => onOpen(b.id)} className="flex w-full items-center gap-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{b.customer_name}</span>
                  <span className="block text-sm text-slate-400">
                    {frees}, due back {sameDay ? "the same day" : weekDay(b.pickup_date!)}
                    {b.pickup_window ? `, ${b.pickup_window}` : ""}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
              </button>
              {isPacked(b) ? (
                <p className="mt-1.5 text-sm font-semibold text-emerald-300">{first} is packed and ready. Pick up here first.</p>
              ) : !has ? (
                <p className="mt-1.5 text-sm text-slate-400">You can ask once {first} has their totes.</p>
              ) : (
                <>
                  <div className="mt-2 flex gap-2">
                    {!b.early_pickup_asked_at && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={async () => {
                          setBusy(b.id);
                          await onAsk(b);
                          setBusy(null);
                        }}
                        className={`${reachBtn} disabled:opacity-60`}
                      >
                        {busy === b.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Mail className="h-4 w-4 text-yellow-400" aria-hidden />} Email {first}
                      </button>
                    )}
                    {b.customer_phone && (
                      <a href={`${smsHref(b.customer_phone)}?&body=${encodeURIComponent(text)}`} className={reachBtn}>
                        <MessageSquare className="h-4 w-4 text-yellow-400" aria-hidden /> Text {first}
                      </a>
                    )}
                  </div>
                  {b.early_pickup_asked_at ? (
                    <p className="mt-1.5 text-sm text-slate-400">Emailed {shortDay(b.early_pickup_asked_at.slice(0, 10))}. No answer yet.</p>
                  ) : (
                    auto && dropoff > today && <p className="mt-1.5 text-sm text-slate-400">Or leave it: we email {first} within 3 days of this drop-off.</p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
