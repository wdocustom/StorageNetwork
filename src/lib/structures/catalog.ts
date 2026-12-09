// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what sheds and coops are built from
//
// A separate stock list from the Custom Builder's (builder/catalog.ts). The
// builder's STOCKS drive its library, its "switch stock" menu and its scene
// validation (16 ft cap, 400 pieces), so framing lumber, treated stock and
// 20 ft boards live here instead. The shape is the builder's StockDef, so the
// same 3D materials and, later, the same packer can read either list.
//
// Sizes are actual dressed sizes (a 2×6 is 1-1/2" × 5-1/2"). Structural
// panels use their performance-category thickness (a "3/4" T&G subfloor
// panel is 23/32"). Store lengths are the common 8–20 ft run; regional
// availability is a takeoff concern (Phase 3).
//
// Client-safe: type-only imports.
// ═══════════════════════════════════════════════════════════════════════════

import type { StockDef } from "@/lib/builder/catalog";

export interface StructureStockDef extends StockDef {
  /** Pressure treated (ground contact / near grade) */
  treated?: boolean;
  /** Bought at its finished length (a precut stud): never cut */
  precut?: boolean;
  /** "2x6" for any 2×6, treated or not: what span tables and the spec call it */
  nominal?: Nominal;
}

export type Nominal = "2x4" | "2x6" | "2x8" | "2x10" | "2x12" | "4x4" | "4x6";

/** Actual face width of each nominal size, inches */
export const NOMINAL_DEPTH: Record<Nominal, number> = {
  "2x4": 3.5,
  "2x6": 5.5,
  "2x8": 7.25,
  "2x10": 9.25,
  "2x12": 11.25,
  "4x4": 3.5,
  "4x6": 5.5,
};

const NOMINAL_THICKNESS: Record<Nominal, number> = {
  "2x4": 1.5,
  "2x6": 1.5,
  "2x8": 1.5,
  "2x10": 1.5,
  "2x12": 1.5,
  "4x4": 3.5,
  "4x6": 3.5,
};

/** Dimension lumber sizes from shallowest to deepest (ridge and auto sizing walk this) */
export const FRAMING_SIZES: Nominal[] = ["2x4", "2x6", "2x8", "2x10", "2x12"];

const LENGTHS = [96, 120, 144, 168, 192, 240];

function lumber(id: string, nominal: Nominal, opts: { treated?: boolean; lengths?: number[] } = {}): StructureStockDef {
  const label = nominal.replace("x", "×");
  return {
    id,
    kind: "lumber",
    label: opts.treated ? `${label} Treated` : label,
    description: opts.treated ? `Pressure-treated ${label}` : `${label} framing lumber`,
    thickness: NOMINAL_THICKNESS[nominal],
    width: NOMINAL_DEPTH[nominal],
    stockLengths: opts.lengths ?? LENGTHS,
    minWidth: 0.5,
    look: "lumber",
    nominal,
    ...(opts.treated ? { treated: true } : {}),
  };
}

function precutStud(id: string, length: number, label: string): StructureStockDef {
  return {
    id,
    kind: "lumber",
    label,
    description: "Precut stud, bought at length",
    thickness: 1.5,
    width: 3.5,
    stockLengths: [length],
    minWidth: 3.5,
    look: "lumber",
    nominal: "2x4",
    precut: true,
  };
}

function panel(id: string, label: string, thickness: number, description: string): StructureStockDef {
  return { id, kind: "sheet", label, description, thickness, width: 48, stockLengths: [96], minWidth: 1, look: "plywood" };
}

export const STRUCTURE_STOCKS: Record<string, StructureStockDef> = Object.fromEntries(
  [
    lumber("2x4", "2x4"),
    lumber("2x6", "2x6"),
    lumber("2x8", "2x8"),
    lumber("2x10", "2x10"),
    lumber("2x12", "2x12"),
    precutStud("stud-92-5/8", 92.625, '2×4 Precut Stud 92-5/8"'),
    precutStud("stud-104-5/8", 104.625, '2×4 Precut Stud 104-5/8"'),
    lumber("pt-2x4", "2x4", { treated: true }),
    lumber("pt-2x6", "2x6", { treated: true }),
    lumber("pt-2x8", "2x8", { treated: true }),
    lumber("pt-2x10", "2x10", { treated: true }),
    lumber("pt-4x4", "4x4", { treated: true, lengths: [96, 120, 144, 192] }),
    lumber("pt-4x6", "4x6", { treated: true, lengths: [96, 120, 144, 192] }),
    panel("ply-15/32", '1/2" Plywood (15/32")', 15 / 32, "Header spacers, sheathing"),
    panel("ply-19/32", '5/8" Plywood (19/32")', 19 / 32, "Subfloor"),
    panel("ply-23/32-tg", '3/4" T&G Plywood (23/32")', 23 / 32, "Tongue-and-groove subfloor"),
    panel("osb-7/16", '7/16" OSB', 7 / 16, "Roof and wall sheathing"),
  ].map((s) => [s.id, s]),
);

export function getStructureStock(id: string): StructureStockDef | undefined {
  return Object.prototype.hasOwnProperty.call(STRUCTURE_STOCKS, id) ? STRUCTURE_STOCKS[id] : undefined;
}

export function requireStock(id: string): StructureStockDef {
  const stock = getStructureStock(id);
  if (!stock) throw new Error(`Unknown structure stock: ${id}`);
  return stock;
}

export function longestLength(stock: StockDef): number {
  return stock.stockLengths[stock.stockLengths.length - 1];
}

/** The stock id for a nominal size, treated or not. */
export function lumberStock(nominal: Nominal, treated = false): string {
  const id = treated ? `pt-${nominal}` : nominal;
  if (!getStructureStock(id)) throw new Error(`No ${treated ? "treated " : ""}${nominal} stock`);
  return id;
}

/** Precut stud of this size that is exactly this long, if one is sold (only 2×4 precuts are on the list). */
export function precutFor(studLength: number, nominal: Nominal): string | null {
  for (const stock of Object.values(STRUCTURE_STOCKS)) {
    if (stock.precut && stock.nominal === nominal && Math.abs(stock.stockLengths[0] - studLength) < 1 / 32) return stock.id;
  }
  return null;
}

/** Next deeper dimension size, or null past 2×12. */
export function deeperSize(nominal: Nominal): Nominal | null {
  const i = FRAMING_SIZES.indexOf(nominal);
  return i >= 0 && i + 1 < FRAMING_SIZES.length ? FRAMING_SIZES[i + 1] : null;
}
