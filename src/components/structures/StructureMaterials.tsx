"use client";

// The live materials list: what the design takes, priced at Home Depot,
// near the buyer when they give a ZIP.

import { useMemo } from "react";
import { ExternalLink, Loader2, MapPin } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { useZipPrices } from "@/components/structures/useZipPrices";
import { priceTakeoff, type PricedLine } from "@/lib/structures/pricing/pricing";
import type { TakeoffGroup } from "@/lib/structures/pricing/types";

const GROUPS: { id: TakeoffGroup; label: string }[] = [
  { id: "site", label: "Site work" },
  { id: "foundation", label: "Foundation" },
  { id: "floor", label: "Floor" },
  { id: "walls", label: "Walls" },
  { id: "roof", label: "Roof" },
  { id: "loft", label: "Loft" },
  { id: "siding", label: "Siding" },
  { id: "trim", label: "Trim" },
  { id: "doors", label: "Doors and windows" },
  { id: "ramp", label: "Ramp" },
  { id: "coop", label: "Coop fittings" },
  { id: "run", label: "Run" },
  { id: "fasteners", label: "Fasteners" },
];

const money = (n: number) => formatMoney(n);
const prettyDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Line({ line }: { line: PricedLine }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-1.5 text-sm">
      <span className="min-w-0 break-words">
        <b className="font-semibold">{line.qty.toLocaleString("en-US")}</b> {line.label}
        <span className="block text-xs text-stone-500">
          {line.detail}
          {line.item && (
            <>
              {" · "}
              {money(line.item.price)} {line.item.unit === "each" ? "each" : `a ${line.item.unit}`}
              {line.item.from === "local" && <span className="ml-1 rounded bg-emerald-100 px-1 text-emerald-800">your ZIP</span>}
              {line.item.offSpec && <span className="ml-1 rounded bg-amber-100 px-1 text-amber-800">nearest match</span>}
              {line.item.url && (
                <a href={line.item.url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-blue-700 underline">
                  item <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </>
          )}
        </span>
      </span>
      <span className="text-right tabular-nums">{line.total !== undefined ? money(line.total) : <span className="text-stone-400">—</span>}</span>
    </li>
  );
}

/** The design's materials, priced: one lookup shared by the list and the running total in the bar */
export function usePricedMaterials(d: Designer) {
  const { materials } = d;
  const keys = useMemo(() => materials.lines.filter((l) => l.priceable).map((l) => l.key), [materials]);
  const zipPrices = useZipPrices(keys);
  const priced = useMemo(() => priceTakeoff(materials.lines, zipPrices.book), [materials, zipPrices.book]);
  return { ...zipPrices, priced };
}

export type PricedMaterials = ReturnType<typeof usePricedMaterials>;

export const formatMoney = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export default function StructureMaterials({ d, pricing }: { d: Designer; pricing: PricedMaterials }) {
  const { materials, validation } = d;
  const { zip, setZip, book, status, priced } = pricing;

  const pricedCount = priced.lines.filter((l) => l.total !== undefined).length;
  const source = book.local
    ? `Home Depot listings looked up for ${book.local.zip}` +
      (priced.localCount < pricedCount ? ` (${priced.localCount} of ${pricedCount} items; the rest from the ${book.baseline.zip} store, ${prettyDate(book.baseline.date)})` : "")
    : `Home Depot, ZIP ${book.baseline.zip}, checked ${prettyDate(book.baseline.date)}`;

  return (
    <section id="materials" aria-labelledby="materials-heading" className="mt-6 scroll-mt-20 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="materials-heading" className="text-lg font-extrabold">
            Materials
          </h2>
          <p className="text-3xl font-extrabold tabular-nums">{money(priced.total)}</p>
          <p className="max-w-[52ch] text-xs text-stone-500">{source}. Before tax and delivery. Looked-up prices are what homedepot.com listed; your store's shelf price can differ.</p>
        </div>
        <label className="flex flex-col text-sm font-medium">
          Your ZIP code
          <span className="mt-1 flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 focus-within:ring-2 focus-within:ring-blue-600">
            <MapPin className="h-4 w-4 text-stone-400" />
            <input
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              placeholder="e.g. 30301"
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
              className="h-11 w-28 bg-transparent outline-none"
            />
          </span>
        </label>
      </div>

      <p className="mt-2 min-h-[1.25rem] text-sm" aria-live="polite">
        {status.state === "loading" && (
          <span className="inline-flex items-center gap-1.5 text-stone-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking up Home Depot prices for {status.zip}. The first look for a ZIP can take a couple of minutes.
          </span>
        )}
        {status.state === "error" && <span className="text-red-700">{status.message} Showing the {book.baseline.zip} prices.</span>}
        {status.state === "done" && priced.localCount === 0 && <span className="text-stone-600">No listings found for {status.zip}; showing the {book.baseline.zip} prices.</span>}
      </p>

      {!validation.ok && <p className="mt-1 text-sm text-red-700">The framing has problems to fix (listed above), so this list may change.</p>}

      <div className="mt-3 grid gap-x-8 md:grid-cols-2">
        {GROUPS.map((g) => {
          const lines = priced.lines.filter((l) => l.group === g.id);
          if (!lines.length) return null;
          const subtotal = lines.reduce((s, l) => s + (l.total ?? 0), 0);
          return (
            <div key={g.id} className="mt-3 break-inside-avoid">
              <h3 className="flex justify-between border-b border-stone-200 pb-1 text-sm font-bold uppercase tracking-wide text-stone-600">
                {g.label} <span className="tabular-nums">{subtotal > 0 ? money(subtotal) : ""}</span>
              </h3>
              <ul className="divide-y divide-stone-100">
                {lines.map((l) => (
                  <Line key={`${l.group}:${l.key}`} line={l} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div className="mt-4 space-y-1 text-xs text-stone-500">
        {priced.unpriced.length > 0 && <p>Not in the total: {priced.unpriced.map((l) => l.label).join(", ")}. Doors and windows come from MIDCO; hinges and latches for site-built doors are your pick.</p>}
        {materials.tooLong.length > 0 && <p className="text-red-700">Longer than any board sold (needs a splice): {materials.tooLong.join("; ")}</p>}
        {materials.assumptions.map((a) => (
          <p key={a}>{a}</p>
        ))}
      </div>
    </section>
  );
}
