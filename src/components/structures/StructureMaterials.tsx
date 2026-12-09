"use client";

// The live materials list: what the design takes, priced at Home Depot,
// near the buyer when they give a ZIP.

import { useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Loader2, MapPin } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { useZipPrices } from "@/components/structures/useZipPrices";
import { budgetBuild } from "@/lib/structures/budget";
import { priceTakeoff, type PriceBook, type PricedLine } from "@/lib/structures/pricing/pricing";
import type { StructureSpec } from "@/lib/structures/spec";
import type { TakeoffGroup } from "@/lib/structures/pricing/types";

export const GROUPS: { id: TakeoffGroup; label: string }[] = [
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
        <span className="block text-xs text-slate-400">
          {line.detail}
          {line.item && (
            <>
              {" · "}
              {money(line.item.price)} {line.item.unit === "each" ? "each" : `a ${line.item.unit}`}
              {line.item.from === "local" && <span className="ml-1 rounded bg-emerald-500/20 px-1 text-emerald-200">your ZIP</span>}
              {line.item.offSpec && <span className="ml-1 rounded bg-amber-400/20 px-1 text-amber-200">nearest match</span>}
              {line.item.url && (
                <a href={line.item.url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-yellow-300 underline">
                  item <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </>
          )}
        </span>
      </span>
      <span className="text-right tabular-nums">{line.total !== undefined ? money(line.total) : <span className="text-slate-500">—</span>}</span>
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


/**
 * Standard or budget: the design as drawn, or the same building with the
 * cheaper framing and sheets that still pass every check (lib/structures/budget).
 * Choosing budget is one change, so it undoes in one step; "Standard" puts
 * back the design it was made from.
 */
function BudgetChoice({ d, book }: { d: Designer; book: PriceBook }) {
  const spec = useDeferredValue(d.spec);
  const budget = useMemo(() => budgetBuild(spec, book), [spec, book]);
  // The design the budget build was made from, while the budget build is what's shown
  const [from, setFrom] = useState<{ standard: StructureSpec; budget: StructureSpec } | null>(null);
  const onBudget = from !== null && from.budget === d.spec;
  const fromStandard = useMemo(() => (from ? budgetBuild(from.standard, book) : null), [from, book]);
  const standard = onBudget && fromStandard ? fromStandard : budget;
  if (!onBudget && budget.changes.length === 0) return null;
  const saves = standard.total - standard.budgetTotal;

  const pick = (which: "standard" | "budget") => {
    if (which === "budget" && !onBudget) {
      setFrom({ standard: d.spec, budget: budget.spec });
      d.change(() => budget.spec);
    } else if (which === "standard" && onBudget) {
      const back = from.standard;
      setFrom(null);
      d.change(() => back);
    }
  };
  const card = (which: "standard" | "budget", title: string, total: number, note: string) => {
    const on = (which === "budget") === onBudget;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => pick(which)}
        className={`flex min-h-11 flex-col rounded-xl border px-3 py-2 text-left ${on ? "border-yellow-400 bg-yellow-400/10 ring-1 ring-yellow-400" : "border-slate-700 bg-slate-900 hover:border-slate-500"}`}
      >
        <span className="text-sm font-bold">{title}</span>
        <span className="text-lg font-extrabold tabular-nums">{money(total)}</span>
        <span className="text-xs text-slate-300">{note}</span>
      </button>
    );
  };

  return (
    <div className="mt-4 rounded-xl bg-slate-800/60 p-3">
      <div role="radiogroup" aria-label="Materials" className="grid grid-cols-2 gap-2">
        {card("standard", "Standard", standard.total, "as you designed it")}
        {card("budget", "Budget", standard.budgetTotal, `saves ${money(saves)}`)}
      </div>
      <details className="group mt-2 text-sm text-slate-200">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-yellow-300 [&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          What the budget build changes ({standard.changes.length})
        </summary>
        <p className="mt-1">Same size and look, and it passes every check this design passes.</p>
        <ul className="mt-1 list-disc pl-5">
          {standard.changes.map((c) => (
            <li key={c.id}>
              {c.label}: {c.from} → {c.to}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/**
 * Where the money goes, folded: a row per group with its subtotal and its
 * share of the total. A row opens that group's items; "Show every item"
 * opens them all. Folded by default so the list doesn't take over the page.
 */
function Breakdown({ lines, total }: { lines: PricedLine[]; total: number }) {
  const groups = GROUPS.map((g) => {
    const items = lines.filter((l) => l.group === g.id);
    return { ...g, items, subtotal: items.reduce((s, l) => s + (l.total ?? 0), 0) };
  }).filter((g) => g.items.length > 0);
  const [open, setOpen] = useState<ReadonlySet<TakeoffGroup>>(() => new Set());
  const allOpen = groups.every((g) => open.has(g.id));
  const toggle = (id: TakeoffGroup) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="text-[15px] font-bold text-white">Where the money goes</h3>
        <button
          type="button"
          aria-expanded={allOpen}
          onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.id)))}
          className="-mr-3 min-h-11 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-yellow-300 hover:bg-yellow-400/10"
        >
          {allOpen ? "Hide the items" : `Show every item (${lines.length})`}
        </button>
      </div>
      <ul className="mt-1 grid items-start gap-x-8 md:grid-cols-2">
        {groups.map((g) => {
          const isOpen = open.has(g.id);
          const panel = `materials-${g.id}`;
          return (
            <li key={g.id} className="border-b border-slate-800">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panel}
                onClick={() => toggle(g.id)}
                className="flex min-h-12 w-full items-center gap-2.5 py-1.5 text-left text-sm hover:bg-slate-800"
              >
                <ChevronRight aria-hidden className={`h-4 w-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${isOpen ? "rotate-90" : ""}`} />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-white">{g.label}</span>
                  <span className="ml-2 text-slate-400">
                    {g.items.length} {g.items.length === 1 ? "item" : "items"}
                  </span>
                  {total > 0 && (
                    <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-800">
                      <span className="block h-full rounded-full bg-yellow-400" style={{ width: `${(g.subtotal / total) * 100}%` }} />
                    </span>
                  )}
                </span>
                <span className="w-24 shrink-0 text-right tabular-nums text-white">{g.subtotal > 0 ? money(g.subtotal) : "—"}</span>
              </button>
              {isOpen && (
                <ul id={panel} className="mb-2 divide-y divide-slate-800 pl-[1.625rem]">
                  {g.items.map((l) => (
                    <Line key={`${l.group}:${l.key}`} line={l} />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function StructureMaterials({ d, pricing }: { d: Designer; pricing: PricedMaterials }) {
  const { materials, validation } = d;
  const { zip, setZip, book, status, priced } = pricing;

  const pricedCount = priced.lines.filter((l) => l.total !== undefined).length;
  const source = book.local
    ? `Home Depot listings looked up for ${book.local.zip}` +
      (priced.localCount < pricedCount ? ` (${priced.localCount} of ${pricedCount} items; the rest from the ${book.baseline.zip} store, ${prettyDate(book.baseline.date)})` : "")
    : `Home Depot, ZIP ${book.baseline.zip}, checked ${prettyDate(book.baseline.date)}`;

  return (
    <section id="materials" aria-labelledby="materials-heading" className="mt-6 scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="materials-heading" className="text-lg font-extrabold">
            Materials
          </h2>
          <p className="text-3xl font-extrabold tabular-nums">{money(priced.total)}</p>
          <p className="max-w-[52ch] text-xs text-slate-400">{source}. Before tax and delivery. Looked-up prices are what homedepot.com listed; your store's shelf price can differ.</p>
        </div>
        <label className="flex flex-col text-sm font-medium">
          Your ZIP code
          <span className="mt-1 flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 focus-within:ring-2 focus-within:ring-blue-600">
            <MapPin className="h-4 w-4 text-slate-500" />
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
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking up Home Depot prices for {status.zip}. The first look for a ZIP can take a couple of minutes.
          </span>
        )}
        {status.state === "error" && <span className="text-red-300">{status.message} Showing the {book.baseline.zip} prices.</span>}
        {status.state === "done" && priced.localCount === 0 && <span className="text-slate-300">No listings found for {status.zip}; showing the {book.baseline.zip} prices.</span>}
      </p>

      <BudgetChoice d={d} book={book} />

      {!validation.ok && <p className="mt-1 text-sm text-red-300">The framing has problems to fix (listed above), so this list may change.</p>}

      <Breakdown lines={priced.lines} total={priced.total} />

      <div className="mt-4 space-y-1 text-xs text-slate-400">
        {priced.unpriced.length > 0 && (
          <p>
            Not in the total: {[...new Set(priced.unpriced.map((l) => l.label))].join(", ")}. Doors and windows come from MIDCO; hinges and latches for site-built doors are your pick.
          </p>
        )}
        {materials.tooLong.length > 0 && <p className="text-red-300">Longer than any board sold (needs a splice): {materials.tooLong.join("; ")}</p>}
        {materials.assumptions.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-yellow-300 [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              How these counts were made ({materials.assumptions.length})
            </summary>
            <div className="space-y-1">
              {materials.assumptions.map((a) => (
                <p key={a}>{a}</p>
              ))}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
