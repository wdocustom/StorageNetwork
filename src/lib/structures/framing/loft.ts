// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — storage loft over one or both gable ends
//
// Gable and saltbox roofs only. Within `depth` of a gable wall (measured
// from its outside face), each rafter pair's rafter tie becomes a loft
// joist: the same place beside the rafter, on both eave walls' plates, but
// sized as a floor joist at the design basis's floor loads, from the
// dry-service table (the clear span between the eave walls at the roof's
// spacing). It still ties the
// heels, so it's nailed like the tie it replaces. Where a joist is deeper
// than the rafter's plumb cut, its ends are cut to the rafters' top line.
//
// The deck, 23/32" T&G plywood, runs from the innermost joist's far face to
// the gable wall's inside face, and across only where the rafters'
// underside clears it. Along the gable wall its edge sits on a 2×4 ledger
// nailed to the gable studs (LOFT_LEDGER, a placeholder rule).
// ═══════════════════════════════════════════════════════════════════════════

import { NOMINAL_DEPTH, type Nominal } from "@/lib/structures/catalog";
import type { Vec2, Vec3 } from "@/lib/structures/geometry";
import { boxMember, planarMember, type Member } from "@/lib/structures/members";
import { LOFT_LEDGER } from "@/lib/structures/rules/framing";
import { DESIGN_BASIS, maxSpan } from "@/lib/structures/rules/spans";
import type { StructureSpec } from "@/lib/structures/spec";
import type { FramingIssue } from "@/lib/structures/framing/types";

const PLY = 1.5;
const HALF = PLY / 2;
const EPS = 1e-6;
const JOIST_SIZES: Nominal[] = ["2x6", "2x8", "2x10"];
/** 23/32" T&G plywood */
export const LOFT_DECK = { stock: "ply-23/32-tg", thickness: 23 / 32 } as const;
const pad = (n: number) => String(n).padStart(2, "0");

export interface LoftDeck {
  end: "front" | "back";
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Underside of the deck (top of the joists) */
  y: number;
}

export interface LoftInfo {
  joist: Nominal;
  spacing: number;
  /** Clear span between the eave walls, and the floor table's limit */
  span: number;
  limit: number | null;
  /** Joist centers (rafter marks) */
  joistZ: number[];
  decks: LoftDeck[];
}

/** The rafter marks whose tie becomes a loft joist */
export function inLoft(spec: StructureSpec, z: number): boolean {
  const loft = spec.loft;
  if (!loft) return false;
  const D = spec.depth;
  const front = loft.side !== "back" && z >= D / 2 - loft.depth - EPS;
  const back = loft.side !== "front" && z <= -D / 2 + loft.depth + EPS;
  return front || back;
}

/**
 * @param interior rafter marks between the gable ends (each has a tie)
 * @param tieZ0 where the tie beside the rafter at z starts (its low-z face)
 * @param roofBottom underside of the rafters at x
 * @param roofTop top of the rafters at x
 */
export function frameLoft(
  spec: StructureSpec,
  plateTop: number,
  interior: number[],
  tieZ0: (z: number) => number,
  roofBottom: (x: number) => number,
  roofTop: (x: number) => number,
): { members: Member[]; issues: FramingIssue[]; info: LoftInfo | null } {
  const members: Member[] = [];
  const issues: FramingIssue[] = [];
  if (!spec.loft) return { members, issues, info: null };
  const W = spec.width;
  const D = spec.depth;
  const t = NOMINAL_DEPTH[spec.walls.stud];
  const spacing = spec.roof.spacing;
  const span = W - 2 * t;
  const sized = JOIST_SIZES.map((n) => ({ n, limit: maxSpan([DESIGN_BASIS.loftTable], n, spacing) }));
  const pick = sized.find((s) => s.limit !== null && span <= s.limit + EPS) ?? sized[sized.length - 1];
  if (pick.limit === null || span > pick.limit + EPS) {
    issues.push({ level: "error", code: "loft-span", ref: "loft", message: `Loft joists at ${spacing}" on center can't span ${span.toFixed(1)}" from the floor table (up to ${pick.n}); this loft needs an engineered design.` });
  }
  const joist = pick.n;
  const jd = NOMINAL_DEPTH[joist];
  const deckBottom = plateTop + jd;
  const deckTop = deckBottom + LOFT_DECK.thickness;

  // Where the joist's top meets the rafters' top line near an eave wall, its end is cut down to it
  const crossing = (from: number, to: number) => {
    // roofTop rises from `from` toward the middle: bisect for roofTop = deckBottom
    let a = from;
    let b = to;
    for (let k = 0; k < 60; k++) {
      const m = (a + b) / 2;
      if (roofTop(m) < deckBottom) a = m;
      else b = m;
    }
    return b;
  };
  const leftEnd: Vec2[] = roofTop(-W / 2) < deckBottom - EPS ? [[crossing(-W / 2, 0), deckBottom], [-W / 2, roofTop(-W / 2)]] : [[-W / 2, deckBottom]];
  const rightEnd: Vec2[] = roofTop(W / 2) < deckBottom - EPS ? [[W / 2, roofTop(W / 2)], [crossing(W / 2, 0), deckBottom]] : [[W / 2, deckBottom]];
  const profile: Vec2[] = [[-W / 2, plateTop], [W / 2, plateTop], ...rightEnd, ...leftEnd];

  const joistZ = interior.filter((z) => inLoft(spec, z));
  joistZ.forEach((z, i) => {
    const z0 = tieZ0(z);
    members.push(
      planarMember(
        { id: `loft/joist/${pad(i + 1)}`, stock: joist, role: "loft-joist", assembly: "loft", label: "Loft joist" },
        { origin: [0, 0, 0] as Vec3, u: [1, 0, 0] as Vec3, v: [0, 1, 0] as Vec3 },
        [profile],
        [z0, z0 + PLY],
      ),
    );
  });

  // ── Deck and ledgers ──────────────────────────────────────────────────
  // Across: where the rafters' underside clears the deck's top, inside the eave walls
  let x0 = -W / 2 + t;
  let x1 = W / 2 - t;
  while (x0 < x1 && roofBottom(x0) < deckTop - EPS) x0 = Math.min(x1, x0 + 1 / 16);
  while (x1 > x0 && roofBottom(x1) < deckTop - EPS) x1 = Math.max(x0, x1 - 1 / 16);
  const decks: LoftDeck[] = [];
  for (const end of ["front", "back"] as const) {
    if (spec.loft.side !== "both" && spec.loft.side !== end) continue;
    const zs = joistZ.filter((z) => (end === "front" ? z > 0 : z < 0));
    if (!zs.length || x1 - x0 < 12) {
      issues.push({ level: "error", code: "loft-fit", ref: "loft", message: `The ${end} loft has no room: make it deeper or the roof steeper.` });
      continue;
    }
    // From the innermost joist's far face to the gable wall's inside face
    const inner = end === "front" ? Math.min(...zs) : Math.max(...zs);
    const zIn = end === "front" ? tieZ0(inner) : tieZ0(inner) + PLY;
    const zWall = end === "front" ? D / 2 - t : -D / 2 + t;
    decks.push({ end, x0, x1, z0: Math.min(zIn, zWall), z1: Math.max(zIn, zWall), y: deckBottom });
    const ld = NOMINAL_DEPTH[LOFT_LEDGER.value.nominal];
    const lz0 = end === "front" ? zWall - PLY : zWall;
    members.push(
      boxMember(
        { id: `loft/ledger/${end}`, stock: LOFT_LEDGER.value.nominal, role: "loft-ledger", assembly: "loft", label: "Loft ledger" },
        [x0, deckBottom - ld, lz0],
        [x1, deckBottom, lz0 + PLY],
        "x",
        "y",
      ),
    );
  }

  return { members, issues, info: { joist, spacing, span, limit: pick.limit, joistZ, decks } };
}
