// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the budget build
//
// The same building, looking the same, for less: the cheaper framing and
// sheet choices the engine already checks, kept only where they pass every
// check the design passes now and lean on no rule we haven't sourced.
//
// Each round tries every change on what's left and keeps the one that
// saves the most, so changes that interact (wider joist spacing needs a
// thicker subfloor) are weighed together. A change that leaves more lines
// unpriced doesn't count as saving anything.
//
// The look stays the buyer's: siding, roofing and colors aren't touched.
// Wall studs at 24″ wait for a check of the siding's own span rating.
//
// Server-only: the counting rules (nails per joint, packing) stay out of
// page JavaScript. The browser asks app/actions/structure-materials.ts.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";

import { frameStructure } from "@/lib/structures/framing";
import { priceTakeoff, type PriceBook } from "@/lib/structures/pricing/pricing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import { validateStructure } from "@/lib/structures/validate";

export interface BudgetChange {
  id: string;
  /** What changes, in words */
  label: string;
  from: string;
  to: string;
}

export interface BudgetResult {
  /** The budget build (the design itself when nothing cheaper passes) */
  spec: StructureSpec;
  changes: BudgetChange[];
  /** Priced totals, same price book, dollars */
  total: number;
  budgetTotal: number;
}

interface Candidate {
  id: string;
  label: string;
  /** null: doesn't apply to this design */
  apply: (s: StructureSpec) => { spec: StructureSpec; from: string; to: string } | null;
}

const nominal = (n: string) => n.replace("x", "×");
const SHEET: Record<string, string> = { "ply-3/4-tg": "3/4″ tongue-and-groove plywood", "ply-5/8": "5/8″ plywood", "osb-7/16": "7/16″ OSB", "ply-1/2": "1/2″ plywood" };

function change(s: StructureSpec, fn: (d: StructureSpec) => void): StructureSpec {
  const d = structuredClone(s);
  fn(d);
  return d;
}

const CANDIDATES: Candidate[] = [
  {
    id: "rafter-size",
    label: "Rafters",
    apply: (s) => (s.roof.framing === "rafters" && s.roof.rafter !== "auto" ? { spec: change(s, (d) => void (d.roof.rafter = "auto")), from: nominal(s.roof.rafter), to: "sized for the span" } : null),
  },
  {
    id: "joist-size",
    label: "Floor joists",
    apply: (s) => (s.floor.joist !== "auto" ? { spec: change(s, (d) => void (d.floor.joist = "auto")), from: nominal(s.floor.joist), to: "sized for the span" } : null),
  },
  {
    id: "rafter-spacing",
    label: "Rafter spacing",
    apply: (s) => (s.roof.framing === "rafters" && s.roof.spacing < 24 ? { spec: change(s, (d) => void (d.roof.spacing = 24)), from: `${s.roof.spacing}″`, to: "24″" } : null),
  },
  {
    id: "joist-spacing",
    label: "Joist spacing",
    apply: (s) => (s.floor.spacing < 24 ? { spec: change(s, (d) => void (d.floor.spacing = 24)), from: `${s.floor.spacing}″`, to: "24″" } : null),
  },
  {
    id: "subfloor",
    label: "Subfloor",
    apply: (s) => (s.floor.subfloor === "ply-3/4-tg" ? { spec: change(s, (d) => void (d.floor.subfloor = "ply-5/8")), from: SHEET["ply-3/4-tg"], to: SHEET["ply-5/8"] } : null),
  },
  {
    id: "sheathing",
    label: "Roof sheathing",
    apply: (s) => (s.roof.sheathing === "ply-1/2" ? { spec: change(s, (d) => void (d.roof.sheathing = "osb-7/16")), from: SHEET["ply-1/2"], to: SHEET["osb-7/16"] } : null),
  },
  {
    id: "housewrap",
    label: "House wrap",
    apply: (s) => (s.walls.housewrap ? { spec: change(s, (d) => void (d.walls.housewrap = false)), from: "yes", to: "none" } : null),
  },
];

interface Evaluation {
  total: number;
  unpriced: number;
  /** Every issue, sourcing included, by code and ref */
  issues: Set<string>;
}

function evaluate(spec: StructureSpec, book: PriceBook): Evaluation {
  const framing = frameStructure(spec);
  const validation = validateStructure(spec, framing);
  const priced = priceTakeoff(takeoff(spec, framing, buildSurfaces(spec, framing)).lines, book);
  const issues = new Set([...validation.errors, ...validation.warnings].map((i) => `${i.code}|${i.ref ?? ""}|${i.code === "unsourced-rule" ? i.message : ""}`));
  return { total: priced.total, unpriced: priced.unpriced.length, issues };
}

/** Whether `next` raises nothing `base` doesn't: no new error, warning or unsourced rule */
const noWorse = (base: Evaluation, next: Evaluation) => [...next.issues].every((k) => base.issues.has(k));

export function budgetBuild(spec: StructureSpec, book: PriceBook): BudgetResult {
  const base = evaluate(spec, book);
  let current = spec;
  let currentEval = base;
  const changes: BudgetChange[] = [];
  const done = new Set<string>();

  for (;;) {
    let best: { c: Candidate; spec: StructureSpec; ev: Evaluation; from: string; to: string } | null = null;
    for (const c of CANDIDATES) {
      if (done.has(c.id)) continue;
      const tried = c.apply(current);
      if (!tried) continue;
      const ev = evaluate(tried.spec, book);
      if (!noWorse(base, ev) || ev.unpriced > currentEval.unpriced) continue;
      if (ev.total >= currentEval.total - 0.005) continue;
      if (!best || ev.total < best.ev.total) best = { c, spec: tried.spec, ev, from: tried.from, to: tried.to };
    }
    if (!best) break;
    done.add(best.c.id);
    current = best.spec;
    currentEval = best.ev;
    changes.push({ id: best.c.id, label: best.c.label, from: best.from, to: best.to });
  }

  // Say what the engine sized, once every change is in
  if (changes.some((c) => c.id === "rafter-size" || c.id === "joist-size")) {
    const f = frameStructure(current);
    for (const c of changes) {
      if (c.id === "rafter-size" && f.roof) c.to = `${nominal(f.roof.rafter)}, sized for the span`;
      if (c.id === "joist-size") c.to = `${nominal(f.floor.joist)}, sized for the span`;
    }
  }
  return { spec: current, changes, total: base.total, budgetTotal: currentEval.total };
}
