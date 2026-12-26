"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { saveDelivery } from "@/app/actions/settings";
import { checkDelivery } from "@/lib/settings-rules";
import { quietBtn } from "@/components/dashboard/ui";
import { Group, MoneyInput, NumberInput, SaveBar, SwitchRow, asNumber, plain } from "./kit";
import type { ScreenProps } from "./types";

export default function Delivery({ profile, done }: ScreenProps) {
  const [was] = useState(() => ({
    enabled: profile.delivery_fee_config?.enabled ?? false,
    tiers: (profile.delivery_fee_config?.tiers ?? []).map((t) => ({ miles: String(t.max_miles), fee: plain(t.fee), enabled: t.enabled !== false })),
    indoor: profile.indoor_delivery_fee_config?.enabled ?? true,
    indoorFee: plain(profile.indoor_delivery_fee_config?.fee ?? 19),
  }));
  const [v, setV] = useState(was);
  const setTier = (i: number, t: Partial<(typeof v.tiers)[number]>) => setV({ ...v, tiers: v.tiers.map((x, j) => (j === i ? { ...x, ...t } : x)) });
  const addTier = (tiers = v.tiers) => {
    const last = Number(tiers.at(-1)?.miles || 0);
    return [...tiers, { miles: String(last + 25), fee: "", enabled: true }];
  };

  const farthest = Math.max(0, ...v.tiers.filter((t) => t.enabled).map((t) => Number(t.miles) || 0));

  const save = async () => {
    const input = {
      enabled: v.enabled,
      tiers: v.tiers.map((t) => ({ max_miles: asNumber(t.miles) ?? NaN, fee: asNumber(t.fee) ?? NaN, enabled: t.enabled })),
      indoor: { enabled: v.indoor, fee: asNumber(v.indoorFee) ?? 0 },
    };
    if (v.tiers.some((t) => !t.miles || !t.fee)) return "Fill in the miles and the fee for each distance. Use 0 for free delivery.";
    const problem = checkDelivery(input);
    if (problem) return problem;
    const r = await saveDelivery(input);
    if (!r.ok) return r.error;
    done({
      delivery_fee_config: { enabled: input.enabled, tiers: input.tiers.map((t) => ({ ...t, label: "" })) },
      indoor_delivery_fee_config: input.indoor,
    });
  };

  return (
    <>
      <Group>
        <SwitchRow title="Charge by distance" detail="Added to a booking by how far the job is from you" on={v.enabled} onChange={(on) => setV({ ...v, enabled: on, tiers: on && !v.tiers.length ? addTier() : v.tiers })} />
        {v.enabled && (
          <div className="p-4">
            <ul className="space-y-2">
              {v.tiers.map((t, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="text-slate-300">Up to</span>
                  <NumberInput label="Miles" value={t.miles} onChange={(miles) => setTier(i, { miles })} className="!w-14 !px-1" />
                  <span className="text-slate-300">miles</span>
                  <span className="ml-auto flex items-center">
                    <MoneyInput label={`Fee up to ${t.miles} miles`} value={t.fee} onChange={(fee) => setTier(i, { fee })} placeholder="0" className="w-24" />
                    <button type="button" aria-label="Remove this distance" onClick={() => setV({ ...v, tiers: v.tiers.filter((_, j) => j !== i) })} className="-mr-3 flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </span>
                  {!t.enabled && (
                    <button type="button" onClick={() => setTier(i, { enabled: true })} className={quietBtn}>
                      This one is off. Turn it on
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setV({ ...v, tiers: addTier() })} className={`${quietBtn} mt-2`}>
              Add a farther distance
            </button>
            {farthest > 0 && <p className="mt-1 text-sm text-slate-400">Past {farthest} miles there&apos;s no fee, so make your last distance reach as far as you go.</p>}
          </div>
        )}
      </Group>
      <Group>
        <SwitchRow title="Indoor delivery" detail="Customers can pay to have it carried inside and set in place" on={v.indoor} onChange={(indoor) => setV({ ...v, indoor })} />
        {v.indoor && (
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-slate-300">What you charge for it</span>
            <MoneyInput label="Indoor delivery fee" value={v.indoorFee} onChange={(indoorFee) => setV({ ...v, indoorFee })} className="w-24" />
          </div>
        )}
      </Group>
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}
