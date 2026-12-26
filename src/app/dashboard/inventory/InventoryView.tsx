"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Inventory: what to buy for the booked jobs, then what's on the shelf.
//
// The list follows the counts below it as they change. Counts save by
// themselves, a moment after the last tap.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { setMyInventory } from "@/app/actions/inventory";
import { Tick } from "@/components/dashboard/job/ShoppingList";
import { Card, CopyButton, ErrorNote, inputCls, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { formatInches, parseLength } from "@/lib/builder/units";
import type { StockData } from "@/lib/server/inventory";
import { groupLeftovers, shoppingFor, ungroupLeftovers, type Leftover } from "@/lib/stock";
import { BOX_SIZES, EMPTY_INVENTORY, STOCK_LENGTH, type MaterialInventory } from "@/utils/inventoryManager";

type Count = Exclude<keyof MaterialInventory, "lumber_offcuts">;
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const LEFTOVERS_SHOWN = 6;

const LUMBER: Item[] = [
  { key: "lumber_2x4_full", name: "2×4 boards", detail: "Uncut, 8 feet long" },
  { key: "plywood_sheets_full", name: "Plywood sheets", detail: "Uncut, 4 by 8 feet" },
];
const STRIPS: Item[] = [
  { key: "plywood_strips", name: "Rail strips", detail: "Plywood, 1⅞ inches wide" },
  { key: "plywood_strips_mini", name: "Mini rail strips", detail: "Plywood, 1 inch wide" },
];
const RAILS: Item = { key: "rails_2x4_pieces", name: "2×4 rails", detail: "Ripped and ready to install" };
const HARDWARE: Item[] = [
  { key: "caster_kits", name: "Caster kits", detail: "4 wheels in each" },
  { key: "screws_3", name: "3″ screws", detail: `Frames. A box has ${BOX_SIZES.screws_3}`, box: BOX_SIZES.screws_3 },
  { key: "screws_1_5_8", name: "1⅝″ screws", detail: `Rails. A box has ${BOX_SIZES.screws_1_5_8}`, box: BOX_SIZES.screws_1_5_8 },
  { key: "screws_1", name: "1″ screws", detail: `Wheels. A box has ${BOX_SIZES.screws_1}`, box: BOX_SIZES.screws_1 },
];

interface Item {
  key: Count;
  name: string;
  detail: string;
  /** Screws go up and down a box at a time */
  box?: number;
}

const day = (key: string | null) => (key ? new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : "No date yet");
const qty = (q: number | string) => String(q).replace(/^(\d+) Box$/, (_, n) => `${n} ${n === "1" ? "box" : "boxes"}`);

export default function InventoryView({ data }: { data: StockData }) {
  const [stock, setStock] = useState(data.inventory);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const [clearing, setClearing] = useState(false);

  // One save at a time, each with everything changed since the last
  const unsaved = useRef<Partial<MaterialInventory>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(false);

  async function save() {
    if (saving.current) return;
    const patch = unsaved.current;
    if (Object.keys(patch).length === 0) return;
    unsaved.current = {};
    saving.current = true;
    const r = await setMyInventory(patch).catch(() => ({ success: false, error: "That didn't save. Check your connection and try again." }));
    saving.current = false;
    if (!r.success) {
      // Keep it for the next try, under anything changed since
      unsaved.current = { ...patch, ...unsaved.current };
      setStatus("");
      return setError(r.error ?? "That didn't save. Please try again.");
    }
    setError(null);
    if (Object.keys(unsaved.current).length > 0) return save();
    setStatus("saved");
  }

  function change(patch: Partial<MaterialInventory>) {
    setStock((s) => ({ ...s, ...patch }));
    unsaved.current = { ...unsaved.current, ...patch };
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  }

  // Leaving right after a tap still saves it
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      void saveNow.current();
    },
    []
  );

  const picked = data.jobs.filter((j) => !skipped.includes(j.id));
  const list = useMemo(() => shoppingFor(picked, stock), [picked, stock]);
  const buy = list.items.filter((i) => !i.covered);
  const have = list.items.filter((i) => i.covered);
  const empty = Object.entries(stock).every(([, v]) => (Array.isArray(v) ? v.length === 0 : v === 0));

  const row = (item: Item) => <CountRow key={item.key} item={item} value={stock[item.key]} onChange={(n) => change({ [item.key]: n })} />;

  return (
    <>
      <Card title="To buy for your booked jobs">
        {!data.jobsOk ? (
          <ErrorNote>Couldn&apos;t load your jobs. Refresh the page to try again.</ErrorNote>
        ) : data.jobs.length === 0 ? (
          <p className="text-slate-300">Nothing yet. Once a deposit is paid, everything you need for the job shows here, minus what&apos;s on your shelf.</p>
        ) : (
          <>
            {picked.length === 0 ? (
              <p className="text-slate-300">Pick at least one job below.</p>
            ) : buy.length > 0 ? (
              <ul className="divide-y divide-slate-800">
                {buy.map((i) => (
                  <li key={i.name} className="flex min-h-12 items-center gap-3 py-1.5">
                    <span className="w-20 shrink-0 text-lg font-extrabold tabular-nums text-yellow-400">{qty(i.qty)}</span>
                    <span className="min-w-0 flex-1 font-bold text-white">{i.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-bold text-emerald-400">Your shelf covers {picked.length === 1 ? "this job" : "all of them"}.</p>
            )}
            {buy.length > 0 && have.length > 0 && <p className="mt-2 text-sm text-slate-300">You already have enough: {have.map((i) => i.name).join(", ")}.</p>}
            {buy.length > 0 && (
              <div className="mt-3">
                <CopyButton text={buy.map((i) => `${qty(i.qty)}  ${i.name}`).join("\n")} label="Copy the list" className={secondaryBtn} />
              </div>
            )}

            <h3 className="mb-1 mt-5 font-bold text-white">Jobs on this list</h3>
            <ul className="-mx-4 divide-y divide-slate-800">
              {data.jobs.map((j) => {
                const on = !skipped.includes(j.id);
                return (
                  <li key={j.id} className="flex items-center pr-2">
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => setSkipped(on ? [...skipped, j.id] : skipped.filter((x) => x !== j.id))} className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left hover:bg-slate-800/60 ${focus}`}>
                      <Tick on={on} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-white">{j.name}</span>
                        <span className="block text-sm text-slate-400">{day(j.date)}</span>
                      </span>
                    </button>
                    <Link href={`/dashboard/leads/${j.id}`} aria-label={`Open ${j.name}'s job`} className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-yellow-400 hover:bg-slate-800 ${focus}`}>
                      Open
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm text-slate-400">Paint, chair lumber, ceiling hardware and items you typed in yourself aren&apos;t on this list. Check the job for those.</p>
          </>
        )}
      </Card>

      <div className="flex min-h-11 items-end justify-between gap-3 px-1 pt-4">
        <h2 className="text-xl font-extrabold text-white">On your shelf</h2>
        <p role="status" className="text-sm font-semibold text-slate-400">
          {status === "saving" ? "Saving" : status === "saved" ? "Saved" : ""}
        </p>
      </div>
      {error && (
        <div className="space-y-2">
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className={secondaryBtn} onClick={() => { setStatus("saving"); void save(); }}>
            Try again
          </button>
        </div>
      )}
      <p className="px-1 text-slate-300">
        {empty ? "Count what you have and it comes off every shopping list." : "Finishing a job takes its materials off and adds what's left over. Fix any count that's off."}
      </p>

      <Shelf title="Lumber">{LUMBER.map(row)}</Shelf>
      <Leftovers offcuts={stock.lumber_offcuts} onChange={(lumber_offcuts) => change({ lumber_offcuts })} />
      <Shelf title="Cut rails">
        {STRIPS.map(row)}
        {(data.use2x4Rails || stock.rails_2x4_pieces > 0) && row(RAILS)}
      </Shelf>
      <Shelf title="Hardware">{HARDWARE.map(row)}</Shelf>

      {!empty &&
        (clearing ? (
          <Card>
            <p className="mb-3 text-slate-200">Set every count to zero? You&apos;d have to count again to get them back.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={secondaryBtn} onClick={() => setClearing(false)}>
                Keep them
              </button>
              <button
                type="button"
                className={`${secondaryBtn} !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}
                onClick={() => {
                  change(EMPTY_INVENTORY);
                  setClearing(false);
                }}
              >
                Set to zero
              </button>
            </div>
          </Card>
        ) : (
          <button type="button" className={`${quietBtn} w-full !text-slate-400 hover:!text-white`} onClick={() => setClearing(true)}>
            Start over from zero
          </button>
        ))}
    </>
  );
}

function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl bg-slate-900 px-4 pb-1 pt-3.5">
      <h3 className="text-lg font-extrabold text-white">{title}</h3>
      <ul className="divide-y divide-slate-800">{children}</ul>
    </section>
  );
}

function CountRow({ item, value, onChange }: { item: Item; value: number; onChange: (n: number) => void }) {
  return (
    <li className="flex min-h-16 items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{item.name}</span>
        <span className="block text-sm text-slate-400">{item.detail}</span>
      </span>
      <Stepper label={item.name} value={value} step={item.box} onChange={onChange} />
    </li>
  );
}

function Stepper({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (n: number) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const btn = `flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-30 ${focus}`;
  const by = step > 1 ? `a box of ${step}` : "one";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label={`Take away ${by}, ${label}`} disabled={value === 0} onClick={() => onChange(Math.max(0, value - step))} className={btn}>
        <Minus className="h-5 w-5" aria-hidden />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={typing ?? String(value)}
        onFocus={(e) => {
          setTyping(String(value));
          e.target.select();
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (!/^\d{0,5}$/.test(v)) return;
          setTyping(v);
          if (v !== "") onChange(Number(v));
        }}
        onBlur={() => setTyping(null)}
        className={`h-11 w-14 rounded-xl bg-slate-950 text-center text-lg font-extrabold tabular-nums ring-1 ring-inset ring-slate-800 focus:outline-none focus:ring-2 focus:ring-yellow-400 ${value === 0 ? "text-slate-500" : "text-white"}`}
      />
      <button type="button" aria-label={`Add ${by}, ${label}`} onClick={() => onChange(value + step)} className={btn}>
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    </span>
  );
}

function Leftovers({ offcuts, onChange }: { offcuts: MaterialInventory["lumber_offcuts"]; onChange: (o: MaterialInventory["lumber_offcuts"]) => void }) {
  // Lengths taken down to 0 stay on screen, so a slip can be put back
  const [rows, setRows] = useState<Leftover[]>(() => groupLeftovers(offcuts));
  const [all, setAll] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const pieces = offcuts.length;
  // Cleared from outside: show it
  useEffect(() => {
    if (pieces === 0) setRows((r) => (r.some((g) => g.count > 0) ? [] : r));
  }, [pieces]);

  function set(next: Leftover[]) {
    setRows(next);
    onChange(ungroupLeftovers(next));
  }
  function add() {
    const n = parseLength(text);
    if (n === null || n <= 0) return setProblem("Type a length in inches, like 32 or 31 3/8.");
    if (n >= STOCK_LENGTH) return setProblem("That's a full board. Count it under Lumber.");
    const length = Math.round(n * 16) / 16;
    const found = rows.some((g) => g.length === length);
    set(found ? rows.map((g) => (g.length === length ? { ...g, count: g.count + 1 } : g)) : [...rows, { length, count: 1 }].sort((a, b) => b.length - a.length));
    setAll(true);
    setText("");
    setProblem(null);
  }

  const shown = all ? rows : rows.slice(0, LEFTOVERS_SHOWN);
  return (
    <Card title="Leftover 2×4 pieces" action={pieces > 0 ? <span className="text-sm text-slate-400">{pieces.toLocaleString("en-US")} {pieces === 1 ? "piece" : "pieces"}</span> : undefined}>
      {rows.length === 0 && <p className="text-slate-300">Add the lengths you&apos;ve kept and the next job uses them before it asks for new boards.</p>}
      <ul className="divide-y divide-slate-800">
        {shown.map((g) => (
          <li key={g.length} className="flex min-h-16 items-center gap-3 py-2">
            <span className="flex-1 font-bold tabular-nums text-white">{formatInches(g.length).replace('"', "″")}</span>
            <Stepper label={`Pieces ${formatInches(g.length)} long`} value={g.count} onChange={(count) => set(rows.map((x) => (x.length === g.length ? { ...x, count } : x)))} />
          </li>
        ))}
      </ul>
      {rows.length > LEFTOVERS_SHOWN && (
        <button type="button" className={quietBtn} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${rows.length - LEFTOVERS_SHOWN} shorter ${rows.length - LEFTOVERS_SHOWN === 1 ? "length" : "lengths"}`}
        </button>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Length in inches" aria-label="Length to add, in inches" className={inputCls} />
        <button type="submit" disabled={!text.trim()} className={`${secondaryBtn} !w-24 shrink-0`}>
          Add
        </button>
      </form>
      <div className="mt-3 empty:hidden">
        <ErrorNote>{problem}</ErrorNote>
      </div>
    </Card>
  );
}
