"use client";

// ═══════════════════════════════════════════════════════════════════════════
// The cut plan, for use at the saw. Each board says what to cut in words an
// arm's length can read, the bar below shows where on the board, and tapping
// it marks the board cut.
// ═══════════════════════════════════════════════════════════════════════════

import ModuleDiagram, { getBuildOrderColors } from "@/components/dashboard/ModuleDiagram";
import type { BuildPlan } from "@/app/dashboard/leads/[id]/ticket-extras";
import type { Board } from "@/lib/buildEngine.types";
import { toFraction } from "@/lib/utils";
import { Card } from "@/components/dashboard/ui";
import { Tick } from "./ShoppingList";

/** 86-1/2 stays on one line */
const noBreak = (inches: number) => toFraction(inches).replace("-", "\u2011");
const POST = "#3b82f6";
const PLATE = "#f59e0b";
const stripes = (rgb: string) => `repeating-linear-gradient(45deg, rgba(${rgb},0.35), rgba(${rgb},0.35) 4px, rgba(${rgb},0.12) 4px, rgba(${rgb},0.12) 8px)`;

/** Remembers a cut board only while the cuts on it stay the same */
export function boardKey(group: string, index: number, board: Board): string {
  return `cut-${group}-${index}-${board.cuts.map((c) => Math.round(c.len * 8)).join("_")}`;
}

export function boardKeys(plan: BuildPlan): string[] {
  return [
    ...plan.cuts.flatMap((m, mi) => m.boards.map((b, bi) => boardKey(`m${mi}`, bi, b))),
    ...plan.shelving.flatMap((m, mi) => m.boards.map((b, bi) => boardKey(`s${mi}`, bi, b))),
  ];
}

/** "4 posts at 61-1/2″" for each different piece on the board */
function pieces(board: Board): string[] {
  const groups = new Map<string, { n: number; name: string; len: number }>();
  for (const c of board.cuts) {
    const name = c.name.replace(/ T\d+$/, "").toLowerCase();
    const key = `${name}@${toFraction(c.len)}`;
    const g = groups.get(key);
    if (g) g.n += 1;
    else groups.set(key, { n: 1, name, len: c.len });
  }
  return Array.from(groups.values(), (g) => `${g.n} ${g.name}${g.n > 1 ? "s" : ""} at ${toFraction(g.len)}″`);
}

function BoardRow({ board, n, done, onToggle }: { board: Board; n: number; done: boolean; onToggle: () => void }) {
  const keep = (board.laterLabel ?? "").replace("→ ", "").replace(/Mod /g, "module ").replace(/Shelf/g, "the shelving");
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        onClick={onToggle}
        className="flex w-full items-start gap-3 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
      >
        <Tick on={done} />
        <span className={`min-w-0 flex-1 ${done ? "opacity-45" : ""}`}>
          <span className="block text-sm text-slate-400">
            Board {n}
            {board.priorUsed ? `, an offcut with ${toFraction(96 - board.priorUsed)}″ left` : ""}
          </span>
          <span className={`block text-lg font-extrabold leading-snug text-white ${done ? "line-through" : ""}`}>
            {pieces(board).map((p) => (
              <span key={p} className="block">
                {p}
              </span>
            ))}
          </span>
          <span aria-hidden className="mt-2 flex h-6 overflow-hidden rounded bg-slate-800">
            {!!board.priorUsed && <span style={{ width: `${(board.priorUsed / 96) * 100}%`, background: stripes("100,116,139") }} />}
            {board.cuts.map((c, i) => (
              <span
                key={i}
                className="flex items-center justify-center overflow-hidden border-r-2 border-slate-900 text-xs font-bold text-slate-950"
                style={{ width: `${(c.len / 96) * 100}%`, backgroundColor: c.type === "rail" ? PLATE : POST }}
              >
                {c.len >= 14 && `${toFraction(c.len)}″`}
              </span>
            ))}
            {!!board.laterUsed && <span style={{ width: `${(board.laterUsed / 96) * 100}%`, background: stripes("16,185,129") }} />}
          </span>
          <span className="mt-1.5 block text-sm text-slate-400">
            {board.laterUsed ? `Keep the offcut: ${toFraction(board.laterUsed)}″ goes to ${keep}. ` : ""}
            {toFraction(board.rem)}″ scrap
          </span>
        </span>
      </button>
    </li>
  );
}

export default function CutPlan({ plan, checks, toggle }: { plan: BuildPlan; checks: Record<string, boolean>; toggle: (key: string) => void }) {
  const order = getBuildOrderColors(plan.cuts);
  // Listed in the order they get built, which is how they're numbered
  const modules = plan.cuts.map((mod, i) => ({ mod, i, ...order[i] })).sort((a, b) => a.buildOrder - b.buildOrder);

  const boards = (list: Board[], group: string) => (
    <ul className="divide-y divide-slate-800">
      {list.map((b, bi) => {
        const key = boardKey(group, bi, b);
        return <BoardRow key={key} board={b} n={bi + 1} done={!!checks[key]} onToggle={() => toggle(key)} />;
      })}
    </ul>
  );

  return (
    <>
      {plan.cuts.length > 1 && (
        <div>
          <ModuleDiagram units={plan.racks} scrollIdPrefix="jt-cut-module" />
          <p className="px-1 pt-2 text-sm text-slate-400">Tap a module to jump to its cuts.</p>
        </div>
      )}

      <ul className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm text-slate-300">
        {[
          ["Posts", POST],
          ["Plates and rails", PLATE],
          ["Keep for later", stripes("16,185,129")],
        ].map(([label, bg]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-sm" style={{ background: bg }} />
            {label}
          </li>
        ))}
      </ul>

      {plan.railPieces > 0 && (
        <Card title="2×4 rails">
          <p className="text-slate-200">
            Rip {plan.railBoards} {plan.railBoards === 1 ? "board" : "boards"} in half lengthwise for {plan.railPieces} rails and braces.
          </p>
        </Card>
      )}

      {modules.map(({ mod, i, color, buildOrder }) => (
        <section key={i} id={`jt-cut-module-${i}`} className="scroll-mt-4 rounded-2xl bg-slate-900 p-4">
          <h3 className="flex items-center gap-2 text-lg font-extrabold text-white">
            <span aria-hidden className="h-4 w-4 rounded" style={{ backgroundColor: color }} />
            Module {buildOrder}
          </h3>
          <p className="mt-0.5 text-slate-300">
            {mod.cols} wide by {mod.rows} high
            {mod.heightTier ? `, ${mod.heightTier === 1 ? "bottom section" : mod.heightTier === mod.heightTierTotal ? "top section" : "middle section"}` : ""}
            {plan.miniUnits.includes(mod.unitIndex) && ". Mini rack: cut from 2×3s"}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-950 p-3 text-sm">
            <div>
              <dt className="text-slate-400">Space between posts</dt>
              <dd className="text-base font-bold text-white">{noBreak((mod.moduleWidth - (mod.cols + 1) * 1.5) / mod.cols)}″</dd>
              <dd className="text-slate-400">
                {mod.cols + 1} posts across {noBreak(mod.moduleWidth)}″
              </dd>
            </div>
            {mod.stripCount > 0 && (
              <div>
                <dt className="text-slate-400">¾″ plywood strips, {plan.miniUnits.includes(mod.unitIndex) ? "1\u20111/4" : "1\u20117/8"}″ wide</dt>
                <dd className="text-base font-bold text-white">{mod.stripCount}</dd>
                <dd className="text-slate-400">
                  {mod.railStrips} tote rails, {mod.backSupports} back supports
                </dd>
              </div>
            )}
          </dl>
          <div className="mt-1">{boards(mod.boards, `m${i}`)}</div>
        </section>
      ))}

      {plan.shelving.map((s, si) => (
        <section key={si} className="rounded-2xl bg-slate-900 p-4">
          <h3 className="text-lg font-extrabold text-white">Open shelving: {s.shelvingLabel}</h3>
          <p className="mt-0.5 text-slate-300">
            {s.widthIn}″ wide, {s.frameH}″ high, {s.depth}″ deep. {s.shelves} {s.shelves === 1 ? "shelf" : "shelves"} plus the top.
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-950 p-3 text-sm">
            <div>
              <dt className="text-slate-400">Frame</dt>
              <dd className="font-bold text-white">4 posts at {toFraction(s.frameH)}″</dd>
              <dd className="text-slate-400">
                Rails at {s.widthIn}″, braces at {s.depth}″
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Plywood</dt>
              <dd className="font-bold text-white">
                {s.plywoodSurfaces} {s.plywoodSurfaces === 1 ? "surface" : "surfaces"}
              </dd>
              <dd className="text-slate-400">{s.plywoodSqFtPerSurface.toFixed(1)} sq ft each</dd>
            </div>
          </dl>
          <div className="mt-1">{boards(s.boards, `s${si}`)}</div>
        </section>
      ))}
    </>
  );
}
