// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — takeoff: the frame and its skin → what to buy
//
//   lumber     every member's cut packed onto the board lengths the store
//              sells (the Custom Builder's packer, saw kerf included):
//              longest cuts first, each on the shortest board that holds it,
//              shorter cuts fill the offcuts. Precut studs are bought as is.
//   sheets     subfloor, roof sheathing and panel siding laid out in full
//              4 × 8 sheets from one corner, the leftover strips and gable
//              cuts nested on sheets by the same packer. A sheet runs across
//              its supports (joists, rafters); panel siding stands upright.
//              A gable panel is cut from a rectangle to the roof line; a
//              column wholly inside a door or window opening skips it.
//   lap siding courses at LAP_EXPOSURE up each wall, cut from 16 ft boards
//   trim       corner boards, casings, fascia and rake boards from 16 ft
//              1×4 and 1×6
//   roofing    shingles, starter, ridge cap, underlayment, drip edge; or
//              metal panels and ridge cap
//   fasteners  nails per joint from IRC Table R602.3(1), the common-nail
//              alternative, in whole boxes
//
// Counts are what the design uses: no waste allowance is added beyond the
// offcuts the layout itself leaves. Doors and windows are listed for MIDCO,
// not priced here.
//
// Server-only: the counting rules (nails per joint, packing) stay out of
// page JavaScript. The browser asks app/actions/structure-materials.ts.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";

import { SAW_KERF } from "@/lib/builder/scene";
import { heelNails } from "@/lib/structures/rules/rafter-ties";
import { packLumber, packSheets, type OpenBoard } from "@/lib/builder/plan";
import type { StockDef } from "@/lib/builder/catalog";
import { getStructureStock, lumberStock } from "@/lib/structures/catalog";
import type { FramingResult } from "@/lib/structures/framing";
import type { Member, MemberRole } from "@/lib/structures/members";
import type { Slab } from "@/lib/structures/render/surfaces";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import type { Vec2 } from "@/lib/structures/geometry";
import { isCoopOpening, isDoor } from "@/lib/structures/framing/openings";
import { NEST_BANK_ID } from "@/lib/structures/framing/coop";
import { LOFT_DECK } from "@/lib/structures/framing/loft";
import { RAMP, RIDGE_STRAP, SHINGLE_MIN_SLOPE, SITE_DOOR } from "@/lib/structures/rules/framing";
import { PLACEHOLDER_NAILING } from "@/lib/structures/rules/fastening";
import { CRITTER_SKIRT, GRAVEL_PAD } from "@/lib/structures/rules/site";
import { CLEAR_PANEL, MESH, RUN_FRAME, RUN_MESH, TRACTOR, meshOf } from "@/lib/structures/rules/coop";
import { critterSkirt, gravelPad } from "@/lib/structures/site";
import { SIDING_LABELS, wallSiding, type Siding } from "@/lib/structures/render/finishes";
import { BASELINE_PRICES } from "@/lib/structures/pricing/home-depot-baseline";
import type { TakeoffGroup, TakeoffLine } from "@/lib/structures/pricing/types";

const SHEET = { long: 96, short: 48 } as const;
const TRIM_BOARD = 192;

/**
 * Exposure of 8" lap siding. TODO(source): a stand-in until the LP SmartSide
 * lap installation guide is transcribed; listed with the takeoff's assumptions.
 */
export const LAP_EXPOSURE = { value: 6.875, status: "placeholder" as const, source: "TODO(source): LP SmartSide 8\" lap siding installation guide" };
/** Batten spacing on board-and-batten panels: as the 3D view draws it, not from a source */
export const BATTEN_SPACING = { value: 12, status: "placeholder" as const, source: "TODO(source): as drawn in the designer; owner to confirm" };
/** Shingles per bundle and nails per shingle for the baseline shingle (Owens Corning Oakridge: 20 pieces a bundle, 4 nails each) */
export const SHINGLE_NAILING = { perBundle: 20, nailsPerShingle: 4, source: "Owens Corning Oakridge bundle (20 pieces) and its standard 4-nail pattern" };

/** What one unit of a pack holds, read from the price list's coverage column */
const PACKS: Record<string, { per: number; unit: string }> = {
  "shingles-architectural": { per: 32.8, unit: "sq ft" },
  "shingles-starter": { per: 120, unit: "lin ft" },
  "shingles-ridge-cap": { per: 25, unit: "lin ft" },
  "underlayment-synthetic": { per: 1000, unit: "sq ft" },
  housewrap: { per: 900, unit: "sq ft" },
  "nail-16d-common": { per: 223, unit: "nails" },
  "nail-10d-common": { per: 299, unit: "nails" },
  "nail-8d-common": { per: 478, unit: "nails" },
  "nail-roofing": { per: 1036, unit: "nails" },
};

export interface TakeoffResult {
  lines: TakeoffLine[];
  /** Stand-ins and choices a buyer should know about */
  assumptions: string[];
  /** Cuts that don't fit any board sold (the frame needs a splice) */
  tooLong: string[];
}

// ── Stock the packer can read ───────────────────────────────────────────

const PRICED = new Set(BASELINE_PRICES.map((p) => p.key));

/** Structure stock with only the lengths the price list sells */
function pricedStock(id: string): StockDef | undefined {
  const stock = getStructureStock(id);
  if (!stock) return EXTRA_STOCKS[id];
  if (stock.kind !== "lumber" || stock.precut) return stock;
  const lengths = stock.stockLengths.filter((l) => PRICED.has(`${id}-${l / 12}`));
  return { ...stock, stockLengths: lengths.length ? lengths : stock.stockLengths };
}

const sheetStock = (id: string, label: string): StockDef => ({ id, kind: "sheet", label, description: label, thickness: 0.5, width: SHEET.short, stockLengths: [SHEET.long], minWidth: 1, look: "plywood" });
const boardStock = (id: string, label: string, width: number): StockDef => ({ id, kind: "lumber", label, description: label, thickness: 0.75, width, stockLengths: [TRIM_BOARD], minWidth: 0.5, look: "lumber" });

const EXTRA_STOCKS: Record<string, StockDef> = {
  "siding-t1-11": sheetStock("siding-t1-11", "T1-11 siding panel"),
  "siding-lp-panel": sheetStock("siding-lp-panel", "LP SmartSide panel"),
  "siding-lp-lap": boardStock("siding-lp-lap", "LP SmartSide 8\" lap", 8),
  "trim-1x4": boardStock("trim-1x4", "1×4 trim", 3.5),
  "trim-1x6": boardStock("trim-1x6", "1×6 trim", 5.5),
  batten: boardStock("batten", "1×3 batten", 2.5),
};

/** Price key for one board of a stock at a length */
function boardKey(stock: string, length: number): string {
  const s = getStructureStock(stock);
  if (s?.precut) return stock;
  if (stock === "trim-1x4") return "trim-1x4-16";
  if (stock === "trim-1x6") return "trim-1x6-16";
  if (stock === "batten" || stock === "siding-lp-lap") return stock;
  return `${stock}-${length / 12}`;
}

function boardLabel(stock: string, length: number): string {
  const s = pricedStock(stock);
  if (getStructureStock(stock)?.precut) return s?.label ?? stock;
  return `${s?.label ?? stock} × ${length / 12} ft`;
}

// ── Geometry helpers ────────────────────────────────────────────────────

/** Highest point of an outline between u0 and u1 (outline edges are straight) */
function topBetween(outline: Vec2[], u0: number, u1: number): number {
  let top = -Infinity;
  const consider = (v: number) => (top = Math.max(top, v));
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [outline[i], outline[(i + 1) % outline.length]];
    for (const [u, v] of [a, b]) if (u >= u0 - 1e-9 && u <= u1 + 1e-9) consider(v);
    // Where the edge crosses the column's sides
    for (const u of [u0, u1]) {
      if ((a[0] - u) * (b[0] - u) < 0) consider(a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
    }
  }
  return top;
}

/** Width of an outline at height v (its widest crossing) */
function widthAt(outline: Vec2[], v: number): number {
  const xs: number[] = [];
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [outline[i], outline[(i + 1) % outline.length]];
    if ((a[1] - v) * (b[1] - v) <= 0 && a[1] !== b[1]) xs.push(a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  return xs.length >= 2 ? Math.max(...xs) - Math.min(...xs) : 0;
}

const bounds = (pts: Vec2[]) => ({
  u0: Math.min(...pts.map((p) => p[0])),
  u1: Math.max(...pts.map((p) => p[0])),
  v0: Math.min(...pts.map((p) => p[1])),
  v1: Math.max(...pts.map((p) => p[1])),
});

interface Piece {
  /** Along the sheet's 8 ft side */
  length: number;
  /** Along its 4 ft side */
  width: number;
}

/** Cover an a × b rectangle (a along the sheets' long side) with full sheets from one corner, plus the cut pieces at the far edges */
export function tileRect(a: number, b: number): Piece[] {
  const pieces: Piece[] = [];
  for (let x = 0; x < a - 1e-6; x += SHEET.long) {
    for (let y = 0; y < b - 1e-6; y += SHEET.short) pieces.push({ length: Math.min(SHEET.long, a - x), width: Math.min(SHEET.short, b - y) });
  }
  return pieces;
}

/** Upright panels across a wall outline, a 4 ft column at a time, cut to the outline's top in each column */
export function panelColumns(outline: Vec2[], holes: Vec2[][] = []): Piece[] {
  const box = bounds(outline);
  const pieces: Piece[] = [];
  for (let u = box.u0; u < box.u1 - 1e-6; u += SHEET.short) {
    const u1 = Math.min(u + SHEET.short, box.u1);
    const top = topBetween(outline, u, u1);
    // Openings that take the whole column split it into the runs above and below
    let runs: [number, number][] = [[box.v0, top]];
    for (const hole of holes) {
      const h = bounds(hole);
      if (h.u0 > u + 1e-6 || h.u1 < u1 - 1e-6) continue;
      runs = runs.flatMap(([a, b]): [number, number][] => {
        if (h.v1 <= a || h.v0 >= b) return [[a, b]];
        return ([[a, h.v0], [h.v1, b]] as [number, number][]).filter(([p, q]) => q - p > 1e-6);
      });
    }
    for (const [a, b] of runs) {
      for (let v = a; v < b - 1e-6; v += SHEET.long) pieces.push({ length: Math.min(SHEET.long, b - v), width: u1 - u });
    }
  }
  return pieces;
}

/**
 * Sheets to buy for a layout. A side cut to fit is taken 1/8" short: the
 * gap APA asks for at panel edges and ends, and the room for the saw kerf,
 * so two halves still come from one sheet.
 */
function sheetsFor(stock: string, pieces: Piece[]): number {
  if (!pieces.length) return 0;
  const fit = (size: number, full: number) => (size < full - 1e-6 ? Math.max(size - SAW_KERF, 0.5) : size);
  const { sheets } = packSheets(
    pieces.map((p, i) => ({ letter: String(i), stock, length: fit(p.length, SHEET.long), width: fit(p.width, SHEET.short), qty: 1 })),
    pricedStock,
  );
  return sheets.length;
}

/** Split a run longer than one board into board-length pieces (joints land wherever the next board starts) */
const splitRun = (length: number, board = TRIM_BOARD): number[] => {
  const out: number[] = [];
  let left = length;
  while (left > board + 1e-6) {
    out.push(board);
    left -= board;
  }
  if (left > 1e-6) out.push(left);
  return out;
};

// ── Fastening: nails per member, IRC Table R602.3(1) ────────────────────

type Nails = Partial<Record<"16d" | "10d" | "8d", number>>;

/** Nails a member takes where it is fastened, by the table item that governs it (common-nail alternative) */
function memberNails(m: Member, framing: FramingResult): Nails {
  const ocNails = (spacing: number) => Math.ceil(m.length / spacing) + 1;
  switch (m.role as MemberRole) {
    // Item 17: plate to stud, 2-16d common end nail at each end
    case "stud":
    case "corner-stud":
    case "king-stud":
    case "gable-stud":
    case "ridge-post":
    case "top-cripple":
    case "bottom-cripple":
      return { "16d": 4 };
    // Item 8: stud to stud, 16d common at 24" o.c. (jack to king)
    case "jack-stud":
      return { "16d": Math.max(2, ocNails(24)) };
    // Item 15: bottom plate to floor, 16d common at 16" o.c.
    case "bottom-plate":
      return { "16d": ocNails(16) };
    // Item 13: top plate to top plate, 16d common at 16" o.c.; item 18: 2-16d common at each lap
    case "cap-plate":
      return { "16d": ocNails(16) + 2 };
    // Item 10: built-up header, 16d common at 16" o.c. each edge; item 12: 3-16d common at each end
    case "header":
      return { "16d": 2 * ocNails(16) + 6 };
    // Items 6 and 7: rafter to plate, 3-10d common toe nail; to ridge, 3-10d common toe nail
    case "rafter":
      return { "10d": 6 };
    // Item 6: roof truss to plate, 3-10d common toe nail at each end (the bottom chord bears on the plates)
    case "truss-chord":
      return m.id.endsWith("/bottom-chord") ? { "10d": 6 } : {};
    // Loft ledger: LOFT_LEDGER (placeholder) at each gable stud it crosses
    case "loft-ledger": {
      const wall = m.id.endsWith("/front") ? "wall:front" : "wall:back";
      const [x0, x1] = [m.position[0] - m.length / 2, m.position[0] + m.length / 2];
      const studs = framing.members.filter((g) => g.assembly === wall && (g.role === "gable-stud" || g.role === "ridge-post") && Math.abs(g.position[0] - (x0 + x1) / 2) < (x1 - x0) / 2);
      return { "16d": studs.length * PLACEHOLDER_NAILING.loftLedger.nailsPerStud };
    }
    // Site-built door frame: SITE_DOOR (placeholder) at each end of each stile and the brace
    case "door-stile":
    case "door-brace":
      return { [PLACEHOLDER_NAILING.siteDoor.nail]: 2 * PLACEHOLDER_NAILING.siteDoor.nailsPerJoint };
    // Truss gussets: GAMBREL_TRUSS (placeholder), each chord the gusset joins
    case "gusset":
      return { [PLACEHOLDER_NAILING.gambrelGusset.nail]: 2 * PLACEHOLDER_NAILING.gambrelGusset.nailsPerChord };
    // Item 5: collar tie, 3-10d common each rafter
    case "collar-tie":
      return { "10d": 6 };
    // Heel joint: Table R802.5.2(1), each end (a loft joist is its pair's rafter tie)
    case "rafter-tie":
    case "loft-joist":
    {
      const heel = framing.roof?.heelJoint ? heelNails(framing.roof.heelJoint) : null;
      return heel ? { "16d": 2 * heel.common16d } : {};
    }
    // Item 27: band or rim to joist, 3-16d common end nail each end; item 22: joist to sill, 3-8d common toe nail at each skid
    case "floor-joist":
      return { "16d": 6, "8d": 3 * framing.floor.skidCount };
    // Item 1: blocking between rafters, 2-16d common end nail each end (ladder blocks)
    case "ladder-block":
      return { "16d": 4 };
    // Item 30: blocking to joist, 2-8d common each end
    case "blocking":
      return { "8d": 4 };
    // A flat sill: end nailed like a plate, 2-16d common each end
    case "sill":
      return { "16d": 4 };
    default:
      return {};
  }
}

/**
 * Nails for one sheet piece: 6" along its edges, `field` along each
 * intermediate support. Supports run square to the piece's `length`, so
 * they cross it every `supportSpacing`; the ones at its ends are edges.
 */
function sheetNails(p: Piece, supportSpacing: number, field: number): number {
  const edges = Math.ceil((2 * (p.length + p.width)) / 6);
  const inner = Math.max(0, Math.ceil(p.length / supportSpacing - 1e-6) - 1);
  return edges + inner * Math.ceil(p.width / field);
}

// ── The takeoff ─────────────────────────────────────────────────────────

const GROUP_OF = (m: Member): TakeoffGroup =>
  m.assembly === "foundation" || m.assembly === "floor" || m.assembly === "roof" || m.assembly === "loft" || m.assembly === "ramp" || m.assembly === "coop" || m.assembly === "run"
    ? m.assembly
    : m.assembly.startsWith("door:")
      ? "doors"
      : "walls";

const ROLE_NAMES: Partial<Record<MemberRole, string>> = {
  skid: "skids",
  rim: "rims",
  band: "bands",
  "floor-joist": "joists",
  blocking: "blocking",
  "bottom-plate": "plates",
  "top-plate": "plates",
  "cap-plate": "plates",
  stud: "studs",
  "corner-stud": "studs",
  "king-stud": "studs",
  "jack-stud": "studs",
  header: "headers",
  "header-spacer": "header spacers",
  "top-cripple": "cripples",
  "bottom-cripple": "cripples",
  sill: "sills",
  "gable-stud": "gable studs",
  "ridge-post": "ridge posts",
  ridge: "ridge",
  rafter: "rafters",
  "fly-rafter": "fly rafters",
  "ladder-block": "ladder blocks",
  "rafter-tie": "rafter ties",
  "collar-tie": "collar ties",
  "truss-chord": "truss chords",
  gusset: "truss gussets",
  "loft-joist": "loft joists",
  "loft-ledger": "loft ledgers",
  "ramp-wedge": "ramp wedges",
  "ramp-ledger": "ramp ledger",
  "ramp-top": "ramp top",
  "door-rail": "door rails",
  "door-stile": "door stiles",
  "door-brace": "door braces",
  leg: "legs",
  "leg-brace": "knee braces",
  "nest-panel": "nest boxes",
  "nest-lid": "nest lid",
  "nest-lip": "nest lip",
  "nest-support": "nest supports",
  roost: "roost bars",
  "roost-cleat": "roost cleats",
  "droppings-board": "droppings board",
  "droppings-cleat": "droppings board supports",
  "coop-door": "pop and clean-out doors",
  "pop-ramp": "pop-door ramp",
  "pop-ramp-cleat": "ramp cleats",
  "run-post": "run posts",
  "run-rail": "run rails",
  "run-joist": "run roof joists",
  "run-door": "run door",
  "tractor-runner": "tractor runner",
};

function rolesText(members: Member[]): string {
  const names = [...new Set(members.map((m) => ROLE_NAMES[m.role] ?? m.role))];
  return `for ${names.join(", ")}`;
}

export function takeoff(spec: StructureSpec, framing: FramingResult, slabs: Slab[]): TakeoffResult {
  const lines: TakeoffLine[] = [];
  const assumptions: string[] = [];
  const tooLong: string[] = [];
  const add = (line: Omit<TakeoffLine, "priceable"> & { priceable?: boolean }) => {
    if (line.qty <= 0) return;
    const existing = lines.find((l) => l.key === line.key && l.group === line.group);
    if (existing) existing.qty += line.qty;
    else lines.push({ priceable: true, ...line });
  };

  // ── Framing lumber, by assembly ──────────────────────────────────────
  const byGroup = new Map<TakeoffGroup, Member[]>();
  for (const m of framing.members) {
    const g = GROUP_OF(m);
    byGroup.set(g, [...(byGroup.get(g) ?? []), m]);
  }
  for (const [group, members] of byGroup) {
    // Ramp wedges are counted below: two rip from one board
    const lumber = members.filter((m) => pricedStock(m.stock)?.kind === "lumber" && m.role !== "ramp-wedge");
    const panels = members.filter((m) => pricedStock(m.stock)?.kind === "sheet");
    const packed = packLumber(
      lumber.map((m) => ({ letter: m.id, stock: m.stock, length: m.length, width: pricedStock(m.stock)!.width, qty: 1 })),
      pricedStock,
    );
    for (const t of packed.tooLong) tooLong.push(`${t.letter}: ${t.length.toFixed(2)}"`);
    const boardsBy = new Map<string, OpenBoard[]>();
    for (const b of packed.boards) boardsBy.set(`${b.stock.id}|${b.length}`, [...(boardsBy.get(`${b.stock.id}|${b.length}`) ?? []), b]);
    for (const [k, boards] of boardsBy) {
      const [stock, len] = k.split("|");
      const length = Number(len);
      const cutIds = new Set(boards.flatMap((b) => b.lanes.flatMap((l) => l.cuts.map((c) => c.letter))));
      add({ key: boardKey(stock, length), group, label: boardLabel(stock, length), qty: boards.length, unit: "board", detail: rolesText(lumber.filter((m) => cutIds.has(m.id))) });
    }
    const byPanel = new Map<string, Member[]>();
    for (const m of panels) byPanel.set(m.stock, [...(byPanel.get(m.stock) ?? []), m]);
    for (const [stock, ms] of byPanel) {
      const n = sheetsFor(stock, ms.map((m) => ({ length: m.length, width: m.width })));
      add({ key: stock, group, label: pricedStock(stock)?.label ?? stock, qty: n, unit: "sheet", detail: rolesText(ms) });
    }
  }

  // ── Subfloor ─────────────────────────────────────────────────────────
  const subfloorStock = spec.floor.subfloor === "ply-3/4-tg" ? "ply-23/32-tg" : spec.floor.subfloor === "ply-5/8" ? "ply-19/32" : null;
  const subfloorPieces: Piece[] = [];
  if (subfloorStock) {
    // Sheets run across the joists
    const across = framing.floor.joistsAlong === "x" ? spec.depth : spec.width;
    const along = framing.floor.joistsAlong === "x" ? spec.width : spec.depth;
    subfloorPieces.push(...tileRect(across, along));
    add({ key: subfloorStock, group: "floor", label: pricedStock(subfloorStock)!.label, qty: sheetsFor(subfloorStock, subfloorPieces), unit: "sheet", detail: `${Math.round((spec.width * spec.depth) / 144)} sq ft of floor, sheets across the joists` });
  }

  // ── Roof sheathing and covering ──────────────────────────────────────
  const roofSheathing = slabs.filter((s) => s.id.startsWith("sheathing:"));
  const roofPieces: Piece[] = [];
  let roofArea = 0;
  /** Each plane's length down the slope, by plane id */
  const slopeOf = new Map<string, number>();
  for (const s of roofSheathing) {
    const b = bounds(s.outline);
    const slope = b.u1 - b.u0;
    const along = b.v1 - b.v0;
    slopeOf.set(s.id.slice("sheathing:".length), slope);
    roofArea += slope * along;
    // Long side along the ridge, across the rafters
    roofPieces.push(...tileRect(along, slope));
  }
  const sheathStock = spec.roof.sheathing === "osb-7/16" ? "osb-7/16" : "ply-15/32";
  if (roofPieces.length) add({ key: sheathStock, group: "roof", label: pricedStock(sheathStock)!.label, qty: sheetsFor(sheathStock, roofPieces), unit: "sheet", detail: `roof sheathing, ${Math.round(roofArea / 144)} sq ft` });

  const roofSqFt = roofArea / 144;
  // Edges from the roof planes: eaves where a plane ends in a tail, one ridge where two planes meet at the top, rakes up both ends of every plane
  const planes = framing.roof?.planes ?? [];
  const edgeRun = (edge: "eave" | "ridge") => planes.reduce((n, p) => n + (p.z1 - p.z0) * ((p.low.edge === edge ? 1 : 0) + (p.high.edge === edge ? 1 : 0)), 0);
  const eaves = edgeRun("eave");
  const ridge = edgeRun("ridge") / 2;
  const rakes = 2 * [...slopeOf.values()].reduce((n, l) => n + l, 0);
  if (roofSheathing.length && spec.roof.covering === "asphalt") {
    const bundles = Math.ceil(roofSqFt / PACKS["shingles-architectural"].per);
    add({ key: "shingles-architectural", group: "roof", label: "Architectural shingles", qty: bundles, unit: "bundle", detail: `${Math.round(roofSqFt)} sq ft of roof at ${PACKS["shingles-architectural"].per} sq ft a bundle` });
    add({ key: "shingles-starter", group: "roof", label: "Starter strip", qty: Math.ceil((eaves + rakes) / 12 / PACKS["shingles-starter"].per), unit: "bundle", detail: `${Math.round((eaves + rakes) / 12)} ft of eaves and rakes` });
    if (ridge > 0) add({ key: "shingles-ridge-cap", group: "roof", label: "Hip and ridge cap", qty: Math.ceil(ridge / 12 / PACKS["shingles-ridge-cap"].per), unit: "bundle", detail: `${Math.round(ridge / 12)} ft of ridge` });
    // Two layers on planes below SHINGLE_MIN_SLOPE's double-underlayment slope (IRC R905.1.1)
    const lowArea = planes.reduce((a, p) => a + (p.pitch < SHINGLE_MIN_SLOPE.value.doubleUnderlaymentBelow - 1e-9 ? (slopeOf.get(p.id) ?? 0) * (p.z1 - p.z0) : 0), 0) / 144;
    const underSqFt = roofSqFt + lowArea;
    add({ key: "underlayment-synthetic", group: "roof", label: "Synthetic underlayment", qty: Math.ceil(underSqFt / PACKS["underlayment-synthetic"].per), unit: "roll", detail: `${Math.round(underSqFt)} sq ft${lowArea > 0 ? " (two layers on the low slope)" : ""}, laps not included` });
    add({ key: "drip-edge-10", group: "roof", label: "Drip edge, 10 ft", qty: Math.ceil((eaves + rakes) / 120), unit: "piece", detail: `${Math.round((eaves + rakes) / 12)} ft of eaves and rakes, laps not included` });
    const nails = Math.ceil(roofSqFt / PACKS["shingles-architectural"].per) * SHINGLE_NAILING.perBundle * SHINGLE_NAILING.nailsPerShingle;
    add({ key: "nail-roofing", group: "fasteners", label: "Roofing nails, 1-1/4\"", qty: Math.ceil(nails / PACKS["nail-roofing"].per), unit: "box", detail: `${nails.toLocaleString("en-US")} nails for the shingles, 4 a shingle` });
    assumptions.push("Shingle bundles, underlayment and drip edge are counted from the roof's area and edges with no waste or lap allowance; add what your roofer usually does.");
  }
  if (roofSheathing.length && spec.roof.covering === "metal") {
    // ~3 ft panels running down each plane, cut from the shortest length sold that reaches
    const lengths = [96, 120, 144, 192].filter((l) => PRICED.has(`metal-panel-${l / 12}`));
    roofSheathing.forEach((sheet) => {
      const slope = slopeOf.get(sheet.id.slice("sheathing:".length)) ?? 0;
      const b = bounds(sheet.outline);
      const length = lengths.find((l) => l >= slope - 1e-6);
      const count = Math.ceil((b.v1 - b.v0) / 36);
      if (length) add({ key: `metal-panel-${length / 12}`, group: "roof", label: `Metal roof panel × ${length / 12} ft`, qty: count, unit: "panel", detail: `3 ft wide, down each roof plane` });
      else tooLong.push(`metal roof panel: ${(slope / 12).toFixed(1)} ft slope is longer than any panel listed`);
    });
    if (ridge > 0) add({ key: "metal-ridge-cap", group: "roof", label: "Metal ridge cap, 10 ft", qty: Math.ceil(ridge / 120), unit: "piece", detail: `${Math.round(ridge / 12)} ft of ridge, laps not included` });
    if (planes.some((p) => p.low.edge === "knee")) assumptions.push("A metal gambrel roof needs transition flashing at the knees; it isn't counted.");
    add({ key: "metal-roof-screws", group: "fasteners", label: "Metal roof screws", qty: 0, unit: "box", detail: "follow the panel maker's screw pattern" });
    assumptions.push("Metal roof screws aren't counted: the number depends on the panel maker's pattern and your purlins.");
  }

  // ── Siding ───────────────────────────────────────────────────────────
  const siding = slabs.filter((s) => s.id.startsWith("siding:"));
  const studSpacing = spec.walls.spacing;
  let wallArea = 0;
  let sidingNails = 0;
  // Panels by stock: T1-11, or LP panel (also under board and batten)
  const sidingPieces: Record<"siding-t1-11" | "siding-lp-panel", Piece[]> = { "siding-t1-11": [], "siding-lp-panel": [] };
  const areaBy: Record<Siding, number> = { "t1-11": 0, "lp-lap": 0, "board-batten": 0 };
  const lapRuns: number[] = [];
  const battens: number[] = [];
  const panelStock = (t: Siding) => (t === "t1-11" ? "siding-t1-11" : "siding-lp-panel");
  for (const s of siding) {
    const type = wallSiding(spec, s.id.slice("siding:".length) as WallId);
    const b = bounds(s.outline);
    const holes = s.holes ?? [];
    // Area of the outline less its openings
    const area = (pts: Vec2[]) => Math.abs(pts.reduce((sum, p, i) => sum + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0)) / 2;
    const net = area(s.outline) - holes.reduce((sum, h) => sum + area(h), 0);
    wallArea += net;
    areaBy[type] += net;
    if (type === "lp-lap") {
      for (let v = b.v0; v < b.v1 - 1e-6; v += LAP_EXPOSURE.value) {
        const mid = Math.min(v + LAP_EXPOSURE.value / 2, b.v1);
        let run = widthAt(s.outline, mid);
        for (const h of holes) {
          const hb = bounds(h);
          if (mid > hb.v0 && mid < hb.v1) run -= hb.u1 - hb.u0;
        }
        if (run <= 1e-6) continue;
        lapRuns.push(...splitRun(run));
        // Item: blind nailed once at each stud the course crosses
        sidingNails += Math.ceil(run / studSpacing) + 1;
      }
    } else {
      const pieces = panelColumns(s.outline, holes);
      sidingPieces[panelStock(type)].push(...pieces);
      // Panel siding: 6" at panel edges, 12" at intermediate studs
      sidingNails += pieces.reduce((n, p) => n + sheetNails({ length: p.width, width: p.length }, studSpacing, 12), 0);
      if (type === "board-batten") {
        for (let u = b.u0 + BATTEN_SPACING.value; u < b.u1 - 1e-6; u += BATTEN_SPACING.value) {
          const top = topBetween(s.outline, u, u);
          battens.push(...splitRun(top - b.v0));
        }
      }
    }
  }
  const sqft = (n: number) => `${Math.round(n / 144)} sq ft`;
  /** Which walls a siding is on, when not all of them */
  const onWalls = (types: Siding[]) => {
    const walls = siding.map((s) => s.id.slice("siding:".length) as WallId).filter((w) => types.includes(wallSiding(spec, w)));
    const list = walls.length > 1 ? `${walls.slice(0, -1).join(", ")} and ${walls[walls.length - 1]}` : walls[0];
    return walls.length === siding.length ? "" : ` (${list} ${walls.length === 1 ? "wall" : "walls"})`;
  };
  if (lapRuns.length) {
    add({ key: "siding-lp-lap", group: "siding", label: "LP SmartSide 8\" lap, 16 ft", qty: boardsFor("siding-lp-lap", lapRuns), unit: "board", detail: `${sqft(areaBy["lp-lap"])} of wall${onWalls(["lp-lap"])}` });
    assumptions.push(`Lap siding courses are counted at ${LAP_EXPOSURE.value}" exposure, a stand-in until the maker's installation guide is checked.`);
  }
  if (sidingPieces["siding-t1-11"].length) {
    add({ key: "siding-t1-11", group: "siding", label: "T1-11 siding panel 4×8", qty: sheetsFor("siding-t1-11", sidingPieces["siding-t1-11"]), unit: "sheet", detail: `${sqft(areaBy["t1-11"])} of wall${onWalls(["t1-11"])}, panels upright` });
  }
  if (sidingPieces["siding-lp-panel"].length) {
    add({ key: "siding-lp-panel", group: "siding", label: "LP SmartSide panel 4×8", qty: sheetsFor("siding-lp-panel", sidingPieces["siding-lp-panel"]), unit: "sheet", detail: `${sqft(areaBy["board-batten"])} of wall${onWalls(["board-batten"])}, panels upright` });
  }
  if (battens.length) {
    add({ key: "batten", group: "siding", label: "1×3 batten, 16 ft", qty: boardsFor("batten", battens), unit: "board", detail: `a batten every ${BATTEN_SPACING.value}"${onWalls(["board-batten"])}` });
    assumptions.push(`Battens are counted at ${BATTEN_SPACING.value}" apart, as the designer draws them.`);
  }
  if (new Set(siding.map((s) => wallSiding(spec, s.id.slice("siding:".length) as WallId))).size > 1) {
    assumptions.push(`Accent walls: ${siding.map((s) => `${s.id.slice("siding:".length)} ${SIDING_LABELS[wallSiding(spec, s.id.slice("siding:".length) as WallId)]}`).join(", ")}. Where two sidings meet at a corner, the corner board covers the joint.`);
  }
  if (spec.walls.housewrap) {
    add({ key: "housewrap", group: "siding", label: "House wrap 9×100 ft", qty: Math.ceil(wallArea / 144 / PACKS.housewrap.per), unit: "roll", detail: `${Math.round(wallArea / 144)} sq ft of wall` });
  }
  // The price list gives this box by weight only, so it isn't turned into boxes
  add({ key: "nail-siding", group: "fasteners", label: "Galvanized siding nails", qty: sidingNails, unit: "nail", detail: "the price list doesn't say how many are in a box", priceable: false });

  // ── Trim ─────────────────────────────────────────────────────────────
  const trim1x4: number[] = [];
  const trim1x6: number[] = [];
  const corners: number[] = [];
  for (const s of slabs) {
    if (s.material === "corner") {
      const b = bounds(s.outline);
      corners.push(...splitRun(b.v1 - b.v0));
      continue;
    }
    if (s.material !== "trim") continue;
    const b = bounds(s.outline);
    if (s.id.startsWith("fascia:")) trim1x6.push(...splitRun(b.u1 - b.u0));
    else if (s.id.startsWith("rake:")) {
      // One board per roof plane, along its top edge
      const [tr, tl] = [s.outline[2], s.outline[3]];
      trim1x6.push(...splitRun(Math.hypot(tr[0] - tl[0], tr[1] - tl[1])));
    } else trim1x4.push(...splitRun(Math.max(b.u1 - b.u0, b.v1 - b.v0)));
  }
  const wideCorners = spec.finishes.cornerBoard === "1x6";
  if (wideCorners) trim1x6.push(...corners);
  else trim1x4.push(...corners);
  add({ key: "trim-1x4-16", group: "trim", label: "1×4 trim, 16 ft", qty: boardsFor("trim-1x4", trim1x4), unit: "board", detail: wideCorners ? "casings" : "corner boards and casings" });
  add({ key: "trim-1x6-16", group: "trim", label: "1×6 trim, 16 ft", qty: boardsFor("trim-1x6", trim1x6), unit: "board", detail: wideCorners ? "corner boards, fascia and rake boards" : "fascia and rake boards" });

  // ── Loft deck ────────────────────────────────────────────────────────
  const loftPieces: Piece[] = [];
  for (const deck of framing.loft?.decks ?? []) {
    // Sheets across the joists, long side along the width
    loftPieces.push(...tileRect(deck.x1 - deck.x0, deck.z1 - deck.z0));
  }
  if (loftPieces.length) {
    const area = (framing.loft?.decks ?? []).reduce((a, d) => a + (d.x1 - d.x0) * (d.z1 - d.z0), 0);
    add({ key: LOFT_DECK.stock, group: "loft", label: pricedStock(LOFT_DECK.stock)!.label, qty: sheetsFor(LOFT_DECK.stock, loftPieces), unit: "sheet", detail: `loft deck, ${Math.round(area / 144)} sq ft` });
  }

  // ── Site-built doors ─────────────────────────────────────────────────
  // Each door skinned in its wall's panel (a lap wall's door in LP panel)
  const skinStockOf = (d: (typeof framing.doors)[number]) => panelStock(wallSiding(spec, spec.openings.find((o) => o.id === d.id)?.wall ?? "front"));
  const skins: Piece[] = framing.doors.flatMap((d) => d.leaves.map((l) => ({ length: l.y1 - l.y0, width: l.s1 - l.s0 })));
  for (const stock of ["siding-t1-11", "siding-lp-panel"] as const) {
    const these = framing.doors.filter((d) => skinStockOf(d) === stock).flatMap((d) => d.leaves.map((l) => ({ length: l.y1 - l.y0, width: l.s1 - l.s0 })));
    if (these.length) add({ key: stock, group: "doors", label: pricedStock(stock)!.label, qty: sheetsFor(stock, these), unit: "sheet", detail: "the skin of the site-built doors" });
  }
  if (skins.length) {
    // Skins nailed like panel siding to the frame: 6" at the edges, 12" in the field over the brace
    add({ key: "nail-siding", group: "fasteners", label: "Galvanized siding nails", qty: skins.reduce((n, p) => n + sheetNails({ length: p.width, width: p.length }, 24, 12), 0), unit: "nail", detail: "the price list doesn't say how many are in a box", priceable: false });
    const leaves = skins.length;
    add({ key: "door-hinge", group: "doors", label: "Strap hinge", qty: leaves * SITE_DOOR.value.hingesPerLeaf, unit: "hinge", detail: `${SITE_DOOR.value.hingesPerLeaf} a leaf; not on the price list`, priceable: false });
    add({ key: "door-latch", group: "doors", label: "Door latch or hasp", qty: framing.doors.length, unit: "each", detail: "one a door; not on the price list", priceable: false });
  }

  // ── Doors and windows (MIDCO) ────────────────────────────────────────
  for (const o of spec.openings) {
    if (o.type === "door-barn-sitebuilt" || isCoopOpening(o.type)) continue;
    const name = o.type === "door-double" ? "French door pair" : isDoor(o.type) ? "Prehung door" : "Window";
    add({ key: `midco:${o.id}`, group: "doors", label: `${name} ${o.width}" × ${o.height}"`, qty: 1, unit: "unit", detail: `MIDCO, ${o.wall} wall`, priceable: false });
  }

  // ── Coop hardware ────────────────────────────────────────────────────
  const mesh = meshOf(spec.coop);
  const meshLabel = mesh === "1/2-hardware-cloth" ? '1/2" hardware cloth, 19 gauge' : MESH.value[mesh].label;
  if (spec.kind === "coop" && framing.coop) {
    // 1/2" hardware cloth over each vent, lapped 1" onto the framing all round
    const vents = spec.openings.filter((o) => o.type === "vent");
    const cloth = vents.reduce((a, o) => a + ((o.width + 2) * (o.height + 2)) / 144, 0);
    if (cloth > 0) add({ key: "hardware-cloth", group: "coop", label: meshLabel, qty: Math.ceil(cloth), unit: "sq ft", detail: `over ${vents.length} ${vents.length === 1 ? "vent" : "vents"}, lapped 1" all round; not on the price list`, priceable: false });
    if (vents.length) add({ key: "staples-cloth", group: "coop", label: "Galvanized staples or washer-head screws", qty: 1, unit: "box", detail: `to fasten the ${mesh === "chicken-wire" ? "wire" : "hardware cloth"}; not on the price list`, priceable: false });
    const nest = framing.coop.nests;
    if (nest?.access === "exterior-lid") add({ key: "nest-lid-hinge", group: "coop", label: "Lid hinge", qty: 2, unit: "hinge", detail: `the nest bank lid (${NEST_BANK_ID}); not on the price list`, priceable: false });
    const latched = spec.openings.filter((o) => o.type === "cleanout").length + (nest?.access === "exterior-lid" ? 1 : 0);
    const cleanouts = spec.openings.filter((o) => o.type === "cleanout").length;
    if (cleanouts) add({ key: "coop-door-hinge", group: "coop", label: "Door hinge", qty: 2 * cleanouts, unit: "hinge", detail: "two a clean-out door; not on the price list", priceable: false });
    if (latched) add({ key: "latch-two-step", group: "coop", label: "Two-step latch", qty: latched, unit: "each", detail: "on every clean-out door and the nest lid (predator-proofing); not on the price list", priceable: false });
    const pops = spec.openings.filter((o) => o.type === "pop-door").length;
    const opener = spec.coop?.popDoorOpener ?? "manual";
    if (pops && opener === "manual") add({ key: "pop-door-track", group: "coop", label: "Pop-door slide track or hinges", qty: pops, unit: "set", detail: "your pick: a vertical slide or a hinged door; not on the price list", priceable: false });
    if (pops && opener === "cord") {
      add({ key: "pop-door-track", group: "coop", label: "Pop-door slide track", qty: pops, unit: "set", detail: "a vertical slide, lifted by the cord; not on the price list", priceable: false });
      add({ key: "pop-door-cord", group: "coop", label: "Cord, two pulleys and a cleat", qty: pops, unit: "set", detail: `runs from the pop door to where you stand${spec.coop?.run ? ", outside the run" : ""}, so it opens without going in; not on the price list`, priceable: false });
    }
    if (pops && opener === "automatic") {
      add({ key: "pop-door-auto", group: "coop", label: "Automatic pop-door opener", qty: pops, unit: "each", detail: "on a timer or light sensor, with its own door or a slide track; follow its maker's fitting; not on the price list", priceable: false });
      assumptions.push("The automatic pop-door opener needs power: batteries, a small solar panel, or an outdoor outlet within reach. Wiring isn't counted.");
    }
  }

  // ── The run ──────────────────────────────────────────────────────────
  const run = spec.kind === "coop" ? framing.run : null;
  if (run && spec.coop?.run) {
    const r = spec.coop.run;
    const ft = (n: number) => Math.round((n / 12) * 10) / 10;
    add({ key: "run-cloth", group: "run", label: meshLabel, qty: Math.ceil(run.clothSqFt), unit: "sq ft", detail: `the run's sides${r.roof === "cloth" ? " and top" : ""}, lapped ${RUN_MESH.value.lap}" onto the framing; buy it by the roll in the width the mid rail is set for (${RUN_FRAME.value.rollWidth}"); not on the price list`, priceable: false });
    if (run.apronSqFt > 0) add({ key: "run-apron", group: "run", label: '1/2" hardware cloth, 19 gauge (apron)', qty: Math.ceil(run.apronSqFt), unit: "sq ft", detail: r.apron === "buried" ? `buried ${RUN_MESH.value.apron}" deep along the open sides` : `laid ${RUN_MESH.value.apron}" out along the ground on the open sides and pinned`, priceable: false });
    add({ key: "run-staples", group: "run", label: "Galvanized staples or washer-head screws", qty: 1, unit: "box", detail: `to fasten the ${mesh === "chicken-wire" ? "wire" : "cloth"} to the run's frame; not on the price list`, priceable: false });
    if (run.door) {
      add({ key: "run-door-hinge", group: "run", label: "Door hinge", qty: 2, unit: "hinge", detail: "the run door; not on the price list", priceable: false });
      add({ key: "run-door-latch", group: "run", label: "Two-step latch", qty: 1, unit: "each", detail: "the run door (predator-proofing); not on the price list", priceable: false });
    }
    if (r.roof === "solid") {
      // ~3 ft panels running down the slope, from the shortest length sold that reaches
      const slope = Math.hypot(run.length, run.drop) + 2;
      const lengths = [96, 120, 144, 192].filter((l) => PRICED.has(`metal-panel-${l / 12}`));
      const length = lengths.find((l) => l >= slope - 1e-6);
      if (length) add({ key: `metal-panel-${length / 12}`, group: "run", label: `Metal roof panel × ${length / 12} ft`, qty: Math.ceil(run.width / 36), unit: "panel", detail: `3 ft wide, down the run's roof (${ft(run.width)} ft across)` });
      else tooLong.push(`metal roof panel: the run's ${ft(slope)} ft roof is longer than any panel listed`);
      assumptions.push("The run's metal roof screws aren't counted: the number depends on the panel maker's pattern.");
    }
    if (r.roof === "clear") {
      const slope = Math.hypot(run.length, run.drop) + 2;
      // Courses down the slope, lapped where they meet, each from the shortest length that reaches
      const { lengths, endLap, coverWidth } = CLEAR_PANEL.value;
      const longest = lengths[lengths.length - 1];
      const courses = Math.max(1, Math.ceil((slope - endLap) / (longest - endLap) - 1e-6));
      const each = (slope + (courses - 1) * endLap) / courses;
      const length = lengths.find((l) => l >= each - 1e-6)!;
      const across = Math.ceil(run.width / coverWidth);
      add({ key: `clear-panel-${length / 12}`, group: "run", label: `Clear corrugated roof panel × ${length / 12} ft`, qty: across * courses, unit: "panel", detail: `${coverWidth}" covering width, ${across} across the run's roof (${ft(run.width)} ft)${courses > 1 ? ` in ${courses} courses lapped ${endLap}"` : ""}; not on the price list`, priceable: false });
      add({ key: "clear-panel-screws", group: "run", label: "Screws with sealing washers, for the clear panels", qty: 1, unit: "box", detail: "follow the panel maker's pattern; not on the price list", priceable: false });
    }
    if (run.tractor) {
      const t = TRACTOR.value;
      add({ key: "tractor-wheel", group: "run", label: `Wheel, ${t.wheelDiameter}" flat-free`, qty: run.tractor.wheels.length, unit: "each", detail: "one on each runner at the coop end, on a bolt through the runner; not on the price list", priceable: false });
      add({ key: "tractor-wheel-bolt", group: "run", label: "Axle bolt, washers and lock nut", qty: run.tractor.wheels.length, unit: "set", detail: `through the ${t.runner.replace("x", "×")} runner, sized to the wheel's hub; not on the price list`, priceable: false });
      add({ key: "tractor-carriage-bolt", group: "run", label: "Carriage bolts, 1/2\", with washers and nuts", qty: run.tractor.bolted * 2, unit: "each", detail: `the runners to the ${run.tractor.bolted} legs and run posts against them, two at each; long enough to pass through both 4×4s; not on the price list`, priceable: false });
      assumptions.push("A tractor has no apron or posts in the ground: it sits on its runners and moves to fresh grass. Shut the flock in the coop at night; the run alone won't stop a digger.");
    } else {
      assumptions.push(`The run's ${run.posts} posts are set ${run.embed}" into the ground; gravel or concrete for the holes isn't counted, and where the ground freezes, set them below your frost line.`);
    }
  }

  // ── Fasteners ────────────────────────────────────────────────────────
  // ── Site work: the gravel pad and the critter skirt ──────────────────
  const pad = gravelPad(spec);
  if (pad) {
    const ft = (n: number) => `${Math.round((n / 12) * 10) / 10}′`;
    add({ key: "gravel-crushed", group: "site", label: '3/4" crushed stone', qty: Math.ceil(pad.cubicYards * 10) / 10, unit: "cu yd", detail: `a ${ft(pad.x)} × ${ft(pad.z)} pad, ${pad.depth}" deep once compacted (${GRAVEL_PAD.value.past}" past the building all round); order a little extra for compacting; not on the price list`, priceable: false });
    add({ key: "landscape-fabric", group: "site", label: "Landscape fabric", qty: Math.ceil(pad.fabricSqFt), unit: "sq ft", detail: "under the stone; not on the price list", priceable: false });
    const frame = lumberStock(GRAVEL_PAD.value.frame, true);
    const stock = pricedStock(frame)!;
    const longest = Math.max(...stock.stockLengths);
    // A side longer than the longest timber sold is cut into equal pieces that butt end to end
    const cuts = pad.frameCuts.flatMap((c) => {
      const n = Math.ceil(c / longest - 1e-9);
      return Array.from({ length: n }, () => c / n);
    });
    const { boards } = packLumber(cuts.map((length, i) => ({ letter: `pad-${i}`, stock: frame, length, width: stock.width, qty: 1 })), pricedStock);
    for (const b of boards) add({ key: boardKey(frame, b.length), group: "site", label: boardLabel(frame, b.length), qty: 1, unit: "board", detail: "the frame that holds the gravel in, laid flat" });
  }
  const skirt = critterSkirt(spec);
  if (skirt) {
    const { apron, lap } = CRITTER_SKIRT.value;
    add({ key: "hardware-cloth-skirt", group: "site", label: '1/2" hardware cloth, 19 gauge', qty: Math.ceil(skirt.sqFt), unit: "sq ft", detail: `critter skirt: ${Math.round(skirt.perimeter / 12)} ft around, ${Math.round(skirt.width)}" wide (${lap}" up the floor frame, ${skirt.drop}" down to grade, ${apron}" out along the ground), plus the corners${spec.coop?.style === "portable" ? "; lay it after delivery and lift it before a move" : ""}; not on the price list`, priceable: false });
    add({ key: "landscape-staples", group: "site", label: "Landscape staples", qty: 1, unit: "box", detail: "to pin the skirt's apron flat; not on the price list", priceable: false });
    add({ key: "staples-cloth", group: "site", label: "Galvanized staples or washer-head screws", qty: 1, unit: "box", detail: "to fasten the skirt to the floor frame; not on the price list", priceable: false });
  }

  const nails: Required<Nails> = { "16d": 0, "10d": 0, "8d": 0 };
  for (const m of framing.members) {
    const n = memberNails(m, framing);
    for (const k of Object.keys(n) as (keyof Nails)[]) nails[k] += n[k] ?? 0;
  }
  if (framing.roof) nails["10d"] += framing.roof.ridgeStraps * 2 * RIDGE_STRAP.value.nailsPerRafter;
  // Item 31/32: structural panels, 8d common at 6" edges and 12" (floor, walls) or 6" (roof) at intermediate supports
  nails["8d"] += subfloorPieces.reduce((n, p) => n + sheetNails(p, spec.floor.spacing, 12), 0);
  nails["8d"] += roofPieces.reduce((n, p) => n + sheetNails(p, spec.roof.spacing, 6), 0);
  const box = (key: "nail-16d-common" | "nail-10d-common" | "nail-8d-common", label: string, count: number, what: string) =>
    add({ key, group: "fasteners", label, qty: Math.ceil(count / PACKS[key].per), unit: "box", detail: `${count.toLocaleString("en-US")} nails ${what}` });
  box("nail-16d-common", "16d common nails, 5 lb", nails["16d"], "for framing");
  box("nail-10d-common", "10d common nails, 5 lb", nails["10d"], "for rafters, ties and straps");
  box("nail-8d-common", "8d common nails, 5 lb", nails["8d"], framing.roof?.style === "gambrel" ? "for sheathing, subfloor, toe nails and truss gussets" : "for sheathing, subfloor and toe nails");
  if (framing.ramp) {
    const r = framing.ramp;
    // Wedges: two from each board, ripped along its diagonal, on the shortest board that holds one
    const stock = pricedStock(r.wedgeStock)!;
    const length = stock.stockLengths.find((l: number) => l >= r.wedgeLength - 1e-6 && PRICED.has(boardKey(r.wedgeStock, l)));
    if (length) add({ key: boardKey(r.wedgeStock, length), group: "ramp", label: boardLabel(r.wedgeStock, length), qty: Math.ceil(r.wedges.length / 2), unit: "board", detail: `${r.wedges.length} ramp wedges, two ripped from each board` });
    else tooLong.push(`ramp wedge: ${r.wedgeLength.toFixed(2)}"`);
    const f = PLACEHOLDER_NAILING.ramp;
    const tops = framing.members.filter((m) => m.role === "ramp-top");
    const rampNails = Math.ceil(((r.s1 - r.s0) / 12) * f.ledgerNailsPerFoot) + r.wedges.length * f.wedgeNails + tops.reduce((n, m) => n + sheetNails({ length: m.length, width: m.width }, RAMP.value.wedgeSpacing, f.topNailSpacing), 0);
    add({ key: "nail-ramp", group: "fasteners", label: "Hot-dip galvanized 16d nails", qty: rampNails, unit: "nail", detail: "for the treated ramp; the price list has no galvanized box", priceable: false });
  }
  if (framing.roof?.ridgeStraps) add({ key: "ridge-strap", group: "fasteners", label: "Strap tie, 1-1/4\" × 20 ga", qty: framing.roof.ridgeStraps, unit: "strap", detail: "over the ridge at each rafter pair without a collar tie" });
  if (spec.walls.stud === "2x6") {
    assumptions.push(
      "2×6 walls: studs are cut from 2×6 boards (the price list has no 2×6 precut). Headers are two plies with a 1/2\" spacer as IRC Table R602.7(1) sizes them, set flush with the outside, so the inside 2\" stays open. Doors and windows need jamb extensions for the deeper wall; they aren't counted.",
    );
  }
  assumptions.push("Nail counts follow IRC Table R602.3(1) using its common-nail choices, in whole 5 lb boxes with no spare.");

  return { lines, assumptions, tooLong };
}

function boardsFor(stock: string, cuts: number[]): number {
  if (!cuts.length) return 0;
  const s = pricedStock(stock)!;
  const { boards } = packLumber(
    cuts.map((length, i) => ({ letter: String(i), stock, length: Math.min(length, TRIM_BOARD), width: s.width, qty: 1 })),
    pricedStock,
  );
  return boards.length;
}

