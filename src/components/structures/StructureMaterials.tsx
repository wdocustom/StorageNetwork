"use client";

// The live materials list: what the design takes, priced at Home Depot,
// near the buyer when they give a ZIP.

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ExternalLink, Loader2, MapPin, Pencil, X } from "lucide-react";
import { saveMyMaterialPrices } from "@/app/actions/installer-material-prices";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { useZipPrices } from "@/components/structures/useZipPrices";
import { getStructureBudget } from "@/app/actions/structure-materials";
import type { BudgetResult } from "@/lib/structures/budget";
import { priceTakeoff, withInstallerPrices, type InstallerPrices, type PriceBook, type PricedLine } from "@/lib/structures/pricing/pricing";
import type { StructureSpec } from "@/lib/structures/spec";
import type { ReactNode } from "react";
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

/** Saves an installer's price for an item (null: back to the store price); resolves to an error message or null */
type EditPrice = (key: string, price: number | null) => Promise<string | null>;

function Line({ line, edit }: { line: PricedLine; edit?: EditPrice }) {
  const [editing, setEditing] = useState(false);
  const unitPrice = line.item && (
    <>
      {money(line.item.price)} {line.item.unit === "each" ? "each" : `a ${line.item.unit}`}
    </>
  );
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-1.5 text-sm">
      <span className="min-w-0 break-words">
        <b className="font-semibold">{line.qty.toLocaleString("en-US")}</b> {line.label}
        <span className="block text-xs text-slate-400">
          {line.detail}
          {line.item && (
            <>
              {" · "}
              {edit && editing ? (
                <PriceEditor line={line as PricedLine & { item: NonNullable<PricedLine["item"]> }} edit={edit} done={() => setEditing(false)} />
              ) : edit ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label={`Set your price for ${line.label}`}
                  className="inline-flex items-center gap-1 rounded underline decoration-dotted underline-offset-2 hover:text-white"
                >
                  {unitPrice}
                  <Pencil aria-hidden className="h-3 w-3" />
                </button>
              ) : (
                unitPrice
              )}
              {line.item.from === "local" && <span className="ml-1 rounded bg-emerald-500/20 px-1 text-emerald-200">your ZIP</span>}
              {line.item.from === "installer" && <span className="ml-1 rounded bg-blue-500/20 px-1 text-blue-200">your price</span>}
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

/**
 * An installer's own price for one item, edited in place of the price.
 * Nothing saves while typing: Enter or the check saves, Escape cancels.
 */
function PriceEditor({ line, edit, done }: { line: PricedLine & { item: NonNullable<PricedLine["item"]> }; edit: EditPrice; done: () => void }) {
  const mine = line.item.from === "installer";
  const [text, setText] = useState(mine ? line.item.price.toFixed(2) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = line.item.unit === "each" ? "each" : `a ${line.item.unit}`;
  const save = async (price: number | null) => {
    if (price !== null && !(Number.isFinite(price) && price > 0 && price < 100000)) {
      setError("Enter a price more than $0.");
      return;
    }
    if (price !== null && mine && price === line.item.price) return done();
    setBusy(true);
    setError(null);
    const err = await edit(line.key, price);
    setBusy(false);
    if (err) setError(err);
    else done();
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text) void save(Number(text));
        }}
        className="inline-flex items-center gap-1"
      >
        <span className="flex w-20 items-center rounded border border-slate-600 bg-slate-900 px-1 focus-within:ring-2 focus-within:ring-blue-600">
          <span className="text-slate-500">$</span>
          <input
            autoFocus
            inputMode="decimal"
            enterKeyHint="done"
            aria-label={`Your price for ${line.label}, ${unit}`}
            value={text}
            placeholder={line.item.price.toFixed(2)}
            disabled={busy}
            onChange={(e) => {
              setError(null);
              setText(e.target.value.replace(/[^\d.]/g, ""));
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                done();
              }
            }}
            className="h-7 w-full bg-transparent px-0.5 text-xs tabular-nums text-white outline-none"
          />
        </span>
        <span className="text-slate-400">{unit}</span>
        <button type="submit" disabled={busy || !text} aria-label="Save my price" title="Save (Enter)" className="flex h-7 w-7 items-center justify-center rounded bg-yellow-400 text-slate-900 hover:bg-yellow-300 disabled:opacity-40">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={done} aria-label="Cancel" title="Cancel (Esc)" className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-700 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </form>
      {mine && (
        <button type="button" disabled={busy} onClick={() => void save(null)} className="rounded px-1 text-yellow-300 underline hover:text-yellow-200">
          use store price
        </button>
      )}
      {error && <span className="basis-full text-red-300">{error}</span>}
    </span>
  );
}

/** The design's materials, priced: one lookup shared by the list and the running total in the bar */
export function usePricedMaterials(d: Designer, initialPrices?: InstallerPrices) {
  const { materials } = d;
  // An installer's own prices (undefined: not an installer, nothing to edit)
  const [installerPrices, setInstallerPrices] = useState(initialPrices);
  const editPrice: EditPrice | undefined = useMemo(
    () =>
      initialPrices === undefined
        ? undefined
        : async (key, price) => {
            const res = await saveMyMaterialPrices({ [key]: price });
            if (!res.ok) return res.error;
            setInstallerPrices(res.prices);
            return null;
          },
    [initialPrices],
  );
  // Items the installer prices themselves aren't looked up
  const keys = useMemo(() => materials.lines.filter((l) => l.priceable && !installerPrices?.[l.key]).map((l) => l.key), [materials, installerPrices]);
  const zipPrices = useZipPrices(keys);
  const book = useMemo(() => withInstallerPrices(zipPrices.book, installerPrices), [zipPrices.book, installerPrices]);
  const priced = useMemo(() => priceTakeoff(materials.lines, book), [materials, book]);
  return { ...zipPrices, book, priced, editPrice };
}

export type PricedMaterials = ReturnType<typeof usePricedMaterials>;

export const formatMoney = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });


/** Prices on screen, by key (dollars): what the server prices the budget build with */
const pricesOf = (book: PriceBook) => Object.fromEntries(Object.entries(book.items).map(([k, i]) => [k, i.price]));

/** The budget build for `spec`, from the server; the last answer stays while the next is worked out */
function useServerBudget(spec: StructureSpec, book: PriceBook): { result: BudgetResult; forSpec: StructureSpec } | null {
  const [result, setResult] = useState<{ result: BudgetResult; forSpec: StructureSpec } | null>(null);
  const prices = useMemo(() => pricesOf(book), [book]);
  useEffect(() => {
    let live = true;
    // Slower to settle than the list: it re-runs the takeoff for every candidate change
    const timer = setTimeout(async () => {
      try {
        const res = await getStructureBudget(spec, prices);
        if (live && res.ok) setResult({ result: res.budget, forSpec: spec });
      } catch {
        // Offline: keep the last answer
      }
    }, 600);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [spec, prices]);
  return result;
}

/**
 * Standard or budget: the design as drawn, or the same building with the
 * cheaper framing and sheets that still pass every check (lib/structures/budget).
 * Choosing budget is one change, so it undoes in one step; "Standard" puts
 * back the design it was made from.
 */
function BudgetChoice({ d, book }: { d: Designer; book: PriceBook }) {
  // The design the budget build was made from, while the budget build is what's shown
  const [from, setFrom] = useState<{ standard: StructureSpec; budget: StructureSpec } | null>(null);
  const onBudget = from !== null && from.budget === d.spec;
  // Worked out on the server (app/actions/structure-materials), at the prices on screen
  const target = onBudget && from ? from.standard : d.spec;
  const answer = useServerBudget(target, book);
  if (!answer) return null;
  const standard = answer.result;
  // An answer for an earlier version of the design: shown, but not applied over the newer edits
  const fresh = answer.forSpec === target;
  if (!onBudget && standard.changes.length === 0) return null;
  const saves = standard.total - standard.budgetTotal;

  const pick = (which: "standard" | "budget") => {
    if (which === "budget" && !onBudget) {
      if (!fresh) return;
      const budget = standard.spec;
      setFrom({ standard: d.spec, budget });
      d.change(() => budget);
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
        // Still working out the budget build for the latest edit
        disabled={which === "budget" && !onBudget && !fresh}
        className={`flex min-h-11 flex-col rounded-xl border px-3 py-2 text-left disabled:opacity-60 ${on ? "border-yellow-400 bg-yellow-400/10 ring-1 ring-yellow-400" : "border-slate-700 bg-slate-900 hover:border-slate-500"}`}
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

/** The length in a line's label, in feet ("2×4 × 8 ft", "1×4 trim, 16 ft"), for boards and panels */
const feetIn = (l: PricedLine) => (l.unit === "board" || l.unit === "panel" ? Number(/(\d+(?:\.\d+)?) ft\b/.exec(l.label)?.[1] ?? 0) : 0);

/**
 * What the money buys, for planning the trip: the cost per square foot of
 * floor, how many boards and sheets, and the longest piece (a truck, a
 * trailer, or delivery).
 */
function Facts({ lines, total, area }: { lines: PricedLine[]; total: number; area: number }) {
  const count = (unit: string) => lines.filter((l) => l.unit === unit).reduce((n, l) => n + l.qty, 0);
  const boards = count("board");
  const sheets = count("sheet");
  const longest = Math.max(0, ...lines.filter((l) => l.qty > 0).map(feetIn));
  const facts = [
    area > 0 && total > 0 ? { value: money(total / area), label: "a square foot of floor" } : null,
    boards > 0 ? { value: boards.toLocaleString("en-US"), label: boards === 1 ? "board" : "boards" } : null,
    sheets > 0 ? { value: sheets.toLocaleString("en-US"), label: sheets === 1 ? "sheet" : "sheets" } : null,
    longest > 0 ? { value: `${longest} ft`, label: "longest piece to haul" } : null,
  ].filter((f): f is { value: string; label: string } => f !== null);
  if (facts.length === 0) return null;
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {facts.map((f) => (
        <div key={f.label} className="rounded-xl border border-slate-800 px-3 py-2">
          <dt className="sr-only">{f.label}</dt>
          <dd className="text-lg font-extrabold tabular-nums text-white">{f.value}</dd>
          <dd className="text-xs text-slate-400">{f.label}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Every item, folded into one list so it doesn't take over the page; grouped the way the build goes */
function ShoppingList({ lines, edit, children }: { lines: PricedLine[]; edit?: EditPrice; children?: ReactNode }) {
  const groups = GROUPS.map((g) => ({ ...g, items: lines.filter((l) => l.group === g.id) })).filter((g) => g.items.length > 0);
  return (
    <details className="group mt-4 rounded-xl border border-slate-800">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 text-[15px] font-bold text-white hover:bg-slate-800/60 [&::-webkit-details-marker]:hidden">
        <span>Shopping list</span>
        <span className="flex items-center gap-1 text-sm font-semibold text-yellow-300">
          {lines.length} items
          <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </span>
      </summary>
      <div className="border-t border-slate-800 px-3 pb-3">
        <div className="grid items-start gap-x-8 md:grid-cols-2">
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`materials-${g.id}`} className="mt-3">
              <h3 id={`materials-${g.id}`} className="text-[13px] font-semibold text-slate-400">
                {g.label}
              </h3>
              <ul className="divide-y divide-slate-800">
                {g.items.map((l) => (
                  <Line key={`${l.group}:${l.key}`} line={l} edit={l.priceable ? edit : undefined} />
                ))}
              </ul>
            </section>
          ))}
        </div>
        {children}
      </div>
    </details>
  );
}

export default function StructureMaterials({ d, pricing, fixCount }: { d: Designer; pricing: PricedMaterials; fixCount: number }) {
  const { materials } = d;
  const { zip, setZip, book, status, priced } = pricing;

  const pricedCount = priced.lines.filter((l) => l.total !== undefined).length;
  const storeCount = pricedCount - priced.installerCount;
  const mine = priced.installerCount > 0 ? `Your prices for ${priced.installerCount} of ${pricedCount} items; the rest from ` : "";
  const store = book.local
    ? `Home Depot listings looked up for ${book.local.zip}` +
      (priced.localCount < storeCount ? ` (${priced.localCount} of ${storeCount} items; the rest from the ${book.baseline.zip} store, ${prettyDate(book.baseline.date)})` : "")
    : `Home Depot, ZIP ${book.baseline.zip}, checked ${prettyDate(book.baseline.date)}`;
  const source = mine + store;

  return (
    <section id="materials" aria-labelledby="materials-heading" className="mt-6 scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="materials-heading" className="text-lg font-extrabold">
            Materials
          </h2>
          <p className={`text-3xl font-extrabold tabular-nums ${d.materialsStale ? "opacity-60" : ""}`}>{d.materialsReady ? money(priced.total) : "…"}</p>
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
            <Loader2 className="h-4 w-4 animate-spin" /> Loading prices for {status.zip}.
          </span>
        )}
        {status.state === "error" && <span className="text-red-300">{status.message} Showing our standard Home Depot prices.</span>}
        {status.state === "done" && priced.localCount === 0 && storeCount > 0 && <span className="text-slate-300">No local prices for {status.zip} yet; showing our standard Home Depot prices.</span>}
      </p>

      {d.materialsError && <p className="mt-1 text-sm text-red-300">{d.materialsError}</p>}

      <BudgetChoice d={d} book={book} />

      {fixCount > 0 && <p className="mt-2 text-sm text-red-300">The design has {fixCount === 1 ? "a problem" : `${fixCount} problems`} to fix (see Checks), so this list may change.</p>}

      <Facts lines={priced.lines} total={priced.total} area={(d.spec.width * d.spec.depth) / 144} />

      <ShoppingList lines={priced.lines} edit={pricing.editPrice}>
        {pricing.editPrice && <p className="mt-3 text-xs text-slate-400">Pay a different price? Tap an item&apos;s price to set your own, then press Enter. It&apos;s used in all your designs; customers see totals, never your item prices.</p>}
        <div className="mt-3 space-y-1 text-xs text-slate-400">
          {priced.unpriced.length > 0 && (
            <p>
              Not in the total: {[...new Set(priced.unpriced.map((l) => l.label))].join(", ")}. Doors and windows come from MIDCO; hinges and latches for site-built doors are your pick.
            </p>
          )}
          {materials.assumptions.length > 0 && (
            <details className="group/how">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-yellow-300 [&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open/how:rotate-180 motion-reduce:transition-none" />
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
      </ShoppingList>
      {materials.tooLong.length > 0 && <p className="mt-2 text-xs text-red-300">Longer than any board sold (needs a splice): {materials.tooLong.join("; ")}</p>}
    </section>
  );
}
