"use client";

// What the installer pays for lumber and screws. Profit and shopping numbers
// use these; customers never see them.

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { saveMaterialPricing, type MaterialPricingConfig, type ScrewPackage } from "@/app/actions/material-pricing";
import { inputCls } from "@/components/dashboard/ui";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { DEFAULT_MATERIAL_PRICES as STANDARD } from "@/utils/calculateMaterials";
import { Field, Group, MoneyInput, NumberInput, SaveBar, asNumber, plain } from "./kit";
import type { ScreenProps } from "./types";

const BASICS = [
  { key: "lumber_2x4_8ft", title: "2x4, 8 ft", detail: "Each", standard: STANDARD.lumber_2x4_8ft },
  { key: "plywood_sheet", title: "Plywood", detail: "Each 4 × 8 sheet", standard: STANDARD.plywood_sheet },
  { key: "tote", title: "27 gallon tote", detail: "Each", standard: STANDARD.tote },
  { key: "wheels_4pk", title: "Wheels", detail: "Set of 4", standard: STANDARD.wheels_4pk },
] as const;

const SCREWS = [
  { key: "screw_1_5_8in", title: '1⅝" screws', detail: "Rails", count: 158, price: STANDARD.screw_1_5_8in_158ct },
  { key: "screw_3in", title: '3" screws', detail: "Frames", count: 137, price: STANDARD.screw_3in_137ct },
  { key: "screw_1in", title: '1" screws', detail: "Wheels", count: 90, price: STANDARD.screw_1in_90ct },
  { key: "overhead_lag_bolt", title: '5/16" lag bolts', detail: "Overhead storage", count: 50, price: 15 },
  { key: "overhead_structural_screw", title: '3" structural screws', detail: "Overhead storage", count: 100, price: 10 },
] as const;

export default function Materials({ profile, done }: ScreenProps) {
  const { symbol } = useCurrency();
  const saved: MaterialPricingConfig = profile.material_pricing_config ?? {};
  const [was] = useState(() => ({
    basics: Object.fromEntries(BASICS.map((b) => [b.key, typeof saved[b.key] === "number" ? plain(saved[b.key] as number) : ""])) as Record<string, string>,
    screws: Object.fromEntries(
      SCREWS.map((s) => {
        const p = saved[s.key] as ScrewPackage | undefined;
        return [s.key, { count: p?.count ? String(p.count) : "", price: p?.price != null ? plain(p.price) : "", label: p?.label ?? "" }];
      }),
    ) as Record<string, { count: string; price: string; label: string }>,
  }));
  const [v, setV] = useState(was);

  const save = async () => {
    const config: Record<string, unknown> = {};
    for (const b of BASICS) if (asNumber(v.basics[b.key]) !== null) config[b.key] = asNumber(v.basics[b.key]);
    for (const s of SCREWS) {
      const x = v.screws[s.key];
      if (!x.count && !x.price && !x.label.trim()) continue;
      config[s.key] = { count: Number(x.count) || s.count, price: asNumber(x.price) ?? s.price, label: x.label.trim() || undefined };
    }
    const r = await saveMaterialPricing(profile.id, config as MaterialPricingConfig);
    if (!r.success) return r.error || "That didn't save. Please try again.";
    done({ material_pricing_config: Object.keys(config).length ? (r.config ?? null) : null });
  };

  return (
    <>
      <p className="px-1 text-slate-300">What you pay, so your profit and shopping lists are right. Customers never see these.</p>
      <Group title="Materials">
        {BASICS.map((b) => (
          <div key={b.key} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-white">{b.title}</span>
              <span className="block text-sm text-slate-400">{b.detail}</span>
            </span>
            <MoneyInput label={b.title} value={v.basics[b.key]} onChange={(x) => setV({ ...v, basics: { ...v.basics, [b.key]: x } })} placeholder={b.standard.toFixed(2)} className="w-28" />
          </div>
        ))}
      </Group>
      <Group title="Screws and bolts">
        {SCREWS.map((s) => {
          const x = v.screws[s.key];
          const set = (n: Partial<typeof x>) => setV({ ...v, screws: { ...v.screws, [s.key]: { ...x, ...n } } });
          return (
            <details key={s.key} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-white">{s.title}</span>
                  <span className="block text-sm text-slate-400">{s.detail}</span>
                </span>
                <span className="text-right text-sm text-slate-300">
                  {symbol}
                  {(asNumber(x.price) ?? s.price).toFixed(2)} for {Number(x.count) || s.count}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
              </summary>
              <div className="space-y-3 px-4 pb-4 pt-1">
                <div className="flex gap-3">
                  <Field label="How many you get">
                    <NumberInput label={`${s.title} in a package`} value={x.count} onChange={(count) => set({ count })} placeholder={String(s.count)} className="!w-28" />
                  </Field>
                  <Field label="What you pay">
                    <MoneyInput label={`${s.title} price`} value={x.price} onChange={(price) => set({ price })} placeholder={s.price.toFixed(2)} />
                  </Field>
                </div>
                <Field label="Call it">
                  <input value={x.label} onChange={(e) => set({ label: e.target.value })} placeholder="25 lb bucket" className={inputCls} />
                </Field>
              </div>
            </details>
          );
        })}
      </Group>
      <p className="px-1 text-sm text-slate-400">Leave a price blank to use the usual store price shown in gray.</p>
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}
