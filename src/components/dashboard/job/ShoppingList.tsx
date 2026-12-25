"use client";

// The shopping list, for use in the store: big rows, tap to tick off, and
// what's already on the shelf at home kept out of the way below.

import Link from "next/link";
import { Check } from "lucide-react";
import type { BuildPlan } from "@/app/dashboard/leads/[id]/ticket-extras";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { AFFILIATE_DISCLOSURE } from "@/lib/plan-product-links";
import { money } from "@/lib/job-stage";
import { Card, secondaryBtn } from "@/components/dashboard/ui";

// Where installers order the hardware that has to be exactly right
const ORDER: Record<string, string> = {
  "Caster Kit (4pk)": "https://amzn.to/4rPMxf6",
  '1⅝" #8 Screws': "https://amzn.to/46xZ664",
  '3" Screws': "https://amzn.to/3OEWiho",
  '1" Screws': "https://www.menards.com/main/hardware/fasteners-connectors/bolts/lag-screws/grip-fast-reg-premium-1-4-x-1-star-drive-tan-washer-head-structural-screw-95-count/30783-12/p-1553840877420-c-8742.htm",
};

type ChairUnit = QuoteUnit & { quantity?: number };

export const shopKey = (name: string) => `shop-${name}`;

export function chairsIn(units: QuoteUnit[]): { total: number; painted: number } {
  const chairs = (units as ChairUnit[]).filter((u) => u.chairId);
  const count = (list: ChairUnit[]) => list.reduce((n, u) => n + (u.quantity ?? 1), 0);
  return { total: count(chairs), painted: count(chairs.filter((u) => u.chairFinish === "white" || u.chairFinish === "black")) };
}

export default function ShoppingList({
  plan,
  units,
  checks,
  toggle,
  currency,
}: {
  plan: BuildPlan;
  units: QuoteUnit[];
  checks: Record<string, boolean>;
  toggle: (key: string) => void;
  currency?: string | null;
}) {
  const buy = plan.shopping.filter((i) => !i.covered);
  const have = plan.shopping.filter((i) => i.covered);
  const chairs = chairsIn(units);

  return (
    <>
      {buy.length > 0 && (
        <section className="overflow-hidden rounded-2xl bg-slate-900">
          <ul className="divide-y divide-slate-800">
            {buy.map((item) => {
              const key = shopKey(item.name);
              const done = !!checks[key];
              const order = ORDER[item.name];
              return (
                <li key={key} className="flex items-center pr-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={done}
                    onClick={() => toggle(key)}
                    className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
                  >
                    <Tick on={done} />
                    <span className={`w-14 shrink-0 text-lg font-extrabold tabular-nums ${done ? "text-slate-500" : "text-yellow-400"}`}>{item.qty}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-bold ${done ? "text-slate-500 line-through" : "text-white"}`}>{item.name}</span>
                      {item.detail && !done && <span className="block text-sm text-slate-400">{item.detail}</span>}
                    </span>
                  </button>
                  {order && !done && (
                    <a href={order} target="_blank" rel="noopener noreferrer" className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-bold text-yellow-400 hover:bg-slate-800">
                      Order
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="flex justify-between border-t border-slate-800 px-4 py-3.5 text-slate-300">
            Estimated cost
            <strong className="text-white">{money(plan.materialCost, currency)}</strong>
          </p>
        </section>
      )}

      {plan.shopping.length > 0 && buy.length === 0 && (
        <Card>
          <p className="text-slate-200">Your stock covers everything on this job.</p>
        </Card>
      )}

      {have.length > 0 && (
        <Card title="Already in your stock">
          <ul className="space-y-1.5">
            {have.map((i) => (
              <li key={i.name} className="flex justify-between gap-4 text-sm">
                <span className="text-slate-200">{i.name}</span>
                <span className="text-right text-slate-400">{i.detail}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {plan.overhead.map((o, i) => (
        <Card key={i} title={`Ceiling storage: ${o.overheadLabel}`}>
          <p className="mb-3 text-sm text-slate-400">
            {o.slotsWide} wide by {o.slotsDeep} deep, {o.toteCount} {o.toteType} totes, {Math.round(o.systemWidthIn)}&Prime; by {Math.round(o.systemDepthIn)}&Prime;
          </p>
          <ul className="divide-y divide-slate-800">
            {o.materials.map((m) => (
              <li key={m.name} className="flex justify-between gap-4 py-2 text-slate-200">
                {m.name}
                <strong className="shrink-0 text-white">
                  {m.qty} {m.unit}
                </strong>
              </li>
            ))}
          </ul>
        </Card>
      ))}

      {chairs.total > 0 && (
        <Card title={`Adirondack chair${chairs.total > 1 ? `s, ${chairs.total} to build` : ""}`}>
          <ul className="mb-4 divide-y divide-slate-800 text-slate-200">
            {[
              ["2×6 × 8′ lumber", chairs.total * 5],
              ["2×8 × 8′ lumber", chairs.total],
              ["Exterior paint, white or black to match the order", chairs.painted],
              ["Exterior clear sealant", chairs.total - chairs.painted],
            ]
              .filter(([, n]) => Number(n) > 0)
              .map(([name, n]) => (
                <li key={name} className="flex justify-between gap-4 py-2">
                  {name}
                  <strong className="text-white">{n}</strong>
                </li>
              ))}
            <li className="py-2">2½″ outdoor pocket hole screws, 2″ and 3″ exterior deck screws, 2″ lag screws</li>
            <li className="py-2">Titebond III outdoor wood glue</li>
          </ul>
          <Link href="/dashboard/guides#chair-plans" className={secondaryBtn}>
            Chair build plans
          </Link>
        </Card>
      )}

      {buy.some((i) => ORDER[i.name]) && <p className="px-1 text-sm text-slate-500">{AFFILIATE_DISCLOSURE}</p>}
    </>
  );
}

export function Tick({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${on ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-600"}`}>
      {on && <Check className="h-5 w-5" strokeWidth={3} />}
    </span>
  );
}
