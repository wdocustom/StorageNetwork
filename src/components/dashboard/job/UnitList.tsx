"use client";

// What the customer ordered, in words: size, totes, extras, paint.

import { useState } from "react";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { isInventoryRackUnit } from "@/utils/rackInventory";
import { quietBtn } from "@/components/dashboard/ui";

const SHOW = 4;
type Unit = QuoteUnit & { quantity?: number };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "HDX totes included, wheels, top" */
export const sentence = (parts: string[]) => parts.map((p, i) => (i === 0 ? p : p[0].toLowerCase() + p.slice(1))).join(", ");

export function unitDetails(u: Unit): string[] {
  const out: string[] = [];
  const rack = isInventoryRackUnit(u);
  if (rack) {
    out.push(u.hasTotes ? `${u.toteType || "HDX"} totes included` : `No totes, sized for ${u.toteType || "HDX"}`);
    if (u.unitType === "mini") out.push("Mini rack");
    if (u.orientation === "sideways") out.push("Totes sideways");
    if (u.use2x4Rails) out.push("2×4 rails");
    if (u.onTop) out.push("Stacks on the rack before it");
    if (u.hasWheels) out.push("Wheels");
    if (u.hasTop) out.push("Top");
  }
  const addons = u.addons ?? [];
  const count = (type: string) => addons.filter((a) => a.type === type).length;
  const doors = addons.filter((a) => a.type === "plywood_door").reduce((n, a) => n + (a.target === "doors_on" ? u.cols || 1 : 1), 0);
  if (doors) out.push(plural(doors, "door"));
  if (count("side_panel")) out.push(plural(count("side_panel"), "side panel"));
  if (count("rail_removed")) out.push(`${plural(count("rail_removed"), "rail")} left out`);
  if (count("shelf")) out.push(plural(count("shelf"), "shelf", "shelves"));
  if (u.paintFrameColor) out.push(`Frame painted ${u.paintFrameColor}`);
  if (u.paintDoorColor) out.push(`Doors painted ${u.paintDoorColor}`);
  if (u.paintSidePanelColor) out.push(`Panels painted ${u.paintSidePanelColor}`);
  if (u.chairFinish) out.push(`${u.chairFinish[0].toUpperCase()}${u.chairFinish.slice(1)} finish`);
  if (u.indoorDelivery) out.push("Carry inside");
  return out;
}

export default function UnitList({ units, fmt }: { units: QuoteUnit[]; fmt: (n: number) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? units : units.slice(0, SHOW);
  return (
    <>
      <ul className="divide-y divide-slate-800">
        {(shown as Unit[]).map((u, i) => (
          <li key={i} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="font-bold text-white">
                {u.desc || `${u.cols} wide by ${u.rows} high`}
                {(u.quantity ?? 1) > 1 && !/[x×]\s?\d+\)?$/.test(u.desc || "") ? ` (${u.quantity})` : ""}
              </p>
              <p className="text-sm text-slate-400">{sentence(unitDetails(u))}</p>
            </div>
            {u.price != null && <span className="shrink-0 font-bold text-slate-300">{fmt(u.price)}</span>}
          </li>
        ))}
      </ul>
      {units.length > SHOW && !all && (
        <button type="button" onClick={() => setAll(true)} className={quietBtn}>
          Show all {units.length}
        </button>
      )}
    </>
  );
}
